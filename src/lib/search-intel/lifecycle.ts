/**
 * Where each request really stands: sent, acknowledged, assigned, started, deployed, verified live, and what it did in search. A step is shown only when
 * something actually said so: a status reply from the receiving system, a commit in a public site repository that names the request, or GravyBlock's own
 * read-only check of the live site. A delivered email is none of these. Replies and commits never complete a request; only the live check does.
 */
import { createHmac } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { listHouseAccounts } from "@/lib/house";
import { currentHandoffs, loadHandoffMarks, REPORTING_NOTE } from "./handoff";
import { loadQueue, logRecommendationEvent, type RecRecord } from "./recommendations";
import type { Improvement } from "./types";

const rowsOf = <T>(r: unknown) => r as unknown as T[];
const pathOf = (u: string) => {
  try {
    return new URL(u).pathname || "/";
  } catch {
    return u;
  }
};

/* ───────────── what counts as done ───────────── */

type LiveCheck = NonNullable<Improvement["liveChecks"]>[number];

function checkText(c: LiveCheck): string[] {
  const p = pathOf(c.url);
  const out: string[] = [];
  if (c.keyBody) out.push(`${c.url} returns exactly the key and nothing else`);
  if (c.allows?.length) out.push(`robots.txt allows ${c.allows.join(", ")}`);
  if (c.selfCanonical) out.push(`${p} declares itself as canonical`);
  if (c.eachLinkedFrom) out.push(`each of ${c.eachLinkedFrom.paths.join(", ")} is linked from ${[p, ...c.eachLinkedFrom.hubs.map(pathOf)].join(" or ")}`);
  if (c.linksTo?.length) out.push(`${p} links to ${c.linksTo.join(", ")}`);
  if (c.minWords) out.push(`${p} has at least ${c.minWords} words in its main content${c.orRedirect ? " (or redirects)" : ""}`);
  if (c.headingHas) out.push(`${p} has an H2 or H3 containing "${c.headingHas}"`);
  if (c.tableColumns?.length) out.push(`${p} has one table whose header row or first column has cells starting ${c.tableColumns.join(" / ")}`);
  if (c.titleWas) out.push(`${p} has a title different from "${c.titleWas}"`);
  if (c.minInbound) out.push(`each of these is linked from at least ${c.minInbound.min} sitemap pages: ${c.minInbound.paths.join(", ")}`);
  return out;
}

/** The exact test GravyBlock applies to the live site, so a developer is never judged by a rule they were not told. */
export function passRule(imp: Pick<Improvement, "kind" | "title" | "demandMode" | "liveChecks">): string[] {
  if (imp.liveChecks?.length) {
    const by = new Map<string, string[]>();
    for (const c of imp.liveChecks) (by.get(c.step ?? "") ?? by.set(c.step ?? "", []).get(c.step ?? "")!).push(...checkText(c));
    return [...by.entries()].map(([step, list]) => `${step ? `${step}: ` : ""}${list.join("; ")}`);
  }
  if (imp.kind === "index_gap") return ["Google URL Inspection reports every listed page as indexed"];
  if (imp.demandMode === "existing_covers" || (imp.kind === "new_demand" && /^Get \S+ found for /.test(imp.title))) return ["the page's title, description, sections or length visibly change on the live site"];
  if (imp.kind === "new_demand" || imp.kind === "seasonal") return ["a new or changed indexable page plainly serves these searches"];
  if (imp.kind === "low_ctr" || imp.kind === "mobile_ctr" || imp.kind === "systemic_ctr") return ["the page's title or description changes on the live site"];
  if (imp.kind === "cannibalization") return ["the competing page is re-targeted (its title changes)"];
  if (["near_page_one", "topic_ranking", "page_two", "declining", "competitor_gap", "template_loss"].includes(imp.kind)) return ["the page's title, description, sections or length visibly change on the live site"];
  return ["no automatic check: report the live URL"];
}

/* ───────────── status replies ───────────── */

export const REPLY_DOMAIN = "reply.gravyblock.com";
export const REPORT_STATES = ["acknowledged", "assigned", "started", "deployed", "blocked"] as const;
export type ReportState = (typeof REPORT_STATES)[number];

const token = (env: Record<string, string | undefined>) => {
  const secret = env.RESEND_WEBHOOK_SECRET || env.RESEND_API_KEY;
  return secret ? createHmac("sha256", secret).update("grokbot-status").digest("hex").slice(0, 24) : null;
};

export function statusAddress(env: Record<string, string | undefined> = process.env): string | null {
  const t = token(env);
  return t ? `status+${t}@${REPLY_DOMAIN}` : null;
}

export function isStatusAddress(to: string[] | string | undefined, env: Record<string, string | undefined> = process.env): boolean {
  const want = statusAddress(env);
  return Boolean(want) && (Array.isArray(to) ? to : to ? [to] : []).some((a) => a.toLowerCase().includes(want!));
}

export { REPORTING_NOTE };

/** Lines that begin with a request ID and a status word. Quoted text (">") and prose that merely mentions an ID are ignored. */
export function parseStatusReport(text: string): Array<{ ref: string; state: ReportState; url: string | null; line: string }> {
  const out: Array<{ ref: string; state: ReportState; url: string | null; line: string }> = [];
  for (const raw of text.replace(/\r/g, "").split("\n")) {
    const m = raw.match(/^\s*(?:[-*]\s*)?\[?(SR-[0-9A-F]{6})\]?\s*[:\-]?\s*(acknowledged|assigned|started|deployed|blocked)\b(.*)$/i);
    if (!m) continue;
    out.push({ ref: m[1]!.toUpperCase(), state: m[2]!.toLowerCase() as ReportState, url: m[3]!.match(/https?:\/\/[^\s<>"')]+/)?.[0] ?? null, line: raw.trim().slice(0, 300) });
  }
  return out;
}

/** Finds the requested record a reference belongs to; a reference that was never requested, or is ambiguous, is not recorded against anything. */
async function requestedRecords(): Promise<Map<string, Array<{ id: string; businessId: string }>>> {
  const out = new Map<string, Array<{ id: string; businessId: string }>>();
  for (const h of await listHouseAccounts()) {
    const q = await loadQueue(h.id);
    const handed = currentHandoffs(q, await loadHandoffMarks(h.id));
    for (const r of q.filter((x) => handed.has(x.id))) (out.get(r.ref) ?? out.set(r.ref, []).get(r.ref)!).push({ id: r.id, businessId: h.id });
  }
  return out;
}

export async function recordStatusReply(input: { from: string; subject?: string; text: string; emailId?: string | null; expectedFrom: string }): Promise<{ recorded: number; unread: boolean }> {
  const db = getDb();
  if (!db) return { recorded: 0, unread: false };
  if (input.emailId) {
    const [seen] = rowsOf<{ n: number }>(await db.execute(sql`select count(*)::int n from jobs where type = 'dev_reply' and payload->>'emailId' = ${input.emailId}`));
    if (Number(seen?.n ?? 0)) return { recorded: 0, unread: false };
  }
  const sender = (input.from.match(/<([^>]+)>/)?.[1] ?? input.from).trim().toLowerCase();
  const trusted = sender === input.expectedFrom.toLowerCase();
  const lines = trusted ? parseStatusReport(input.text) : [];
  const known = lines.length ? await requestedRecords() : new Map();
  let recorded = 0;
  for (const l of lines) {
    const hit = known.get(l.ref);
    if (hit?.length !== 1) continue;
    await logRecommendationEvent(hit[0]!.id, hit[0]!.businessId, "dev_report", { note: `reported by the receiving system: ${l.line}`, meta: { state: l.state, url: l.url, emailId: input.emailId ?? null } });
    recorded++;
  }
  // anything that could not be read as a status is kept and shown to the owner, so a human reply is never lost
  const unread = recorded === 0;
  await db.execute(sql`insert into jobs (type, status, payload) values ('dev_reply', ${unread ? "unread" : "recorded"}, ${JSON.stringify({ emailId: input.emailId ?? null, from: sender.slice(0, 200), trusted, subject: input.subject?.slice(0, 200) ?? null, recorded, excerpt: input.text.replace(/\s+/g, " ").slice(0, 400), at: new Date().toISOString() })}::jsonb)`);
  return { recorded, unread };
}

export async function unreadReplySection(now = new Date()): Promise<string> {
  const db = getDb();
  if (!db) return "";
  const since = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  const rows = rowsOf<{ payload: { from: string; subject: string | null; excerpt: string; trusted: boolean } }>(await db.execute(sql`select payload from jobs where type = 'dev_reply' and status = 'unread' and payload->>'at' > ${since} order by created_at desc limit 5`));
  return rows.length ? ["REPLIES TO DEVELOPER EMAILS THAT RECORDED NO STATUS (last 7 days)", ...rows.map((r) => `  ${r.payload.trusted ? "" : "[unrecognised sender] "}${r.payload.from}: ${r.payload.subject ?? ""} | ${r.payload.excerpt.slice(0, 200)}`)].join("\n") : "";
}

/* ───────────── implementation visible in public repositories ───────────── */

/** Public repositories only: no credential is used. Sites not listed are private or have no remote, so their development is not observable. */
export const PUBLIC_REPOS: Record<string, string> = {
  "Send Fable": "CheckYourFace13/SendFable",
  "Boating Chicago": "CheckYourFace13/BoatingChicago",
  "League Pour": "CheckYourFace13/LeaguePour",
  "Venue Sprocket": "CheckYourFace13/LeaguePour",
  "Mic Stage": "CheckYourFace13/micstage",
  SeeStew: "CheckYourFace13/SeeStew",
};

export function commitsNaming(commits: Array<{ sha: string; html_url: string; commit: { message: string } }>, refs: string[]): Array<{ ref: string; sha: string; url: string }> {
  return commits.flatMap((c) => refs.filter((r) => c.commit.message.toUpperCase().includes(r)).map((ref) => ({ ref, sha: c.sha, url: c.html_url })));
}

export async function observeCommits(businessId: string, siteName: string, fetcher: typeof fetch = fetch): Promise<number> {
  const repo = PUBLIC_REPOS[siteName];
  const db = getDb();
  if (!repo || !db) return 0;
  const q = await loadQueue(businessId);
  const marks = await loadHandoffMarks(businessId);
  const open = q.filter((r) => ["new", "opened", "in_progress", "completed"].includes(r.status) && marks.some((m) => m.recommendationId === r.id));
  if (!open.length) return 0;
  const since = new Date(Math.min(...marks.filter((m) => open.some((r) => r.id === m.recommendationId)).map((m) => m.at.getTime()))).toISOString();
  const res = await fetcher(`https://api.github.com/repos/${repo}/commits?since=${since}&per_page=100`, { headers: { "User-Agent": "site-follow-through", Accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(12_000) });
  if (!res.ok) return 0;
  let n = 0;
  for (const hit of commitsNaming((await res.json()) as Parameters<typeof commitsNaming>[0], open.map((r) => r.ref))) {
    const rec = open.find((r) => r.ref === hit.ref)!;
    const [seen] = rowsOf<{ n: number }>(await db.execute(sql`select count(*)::int n from search_recommendation_events where recommendation_id = ${rec.id}::uuid and type = 'dev_commit' and meta->>'sha' = ${hit.sha}`));
    if (Number(seen?.n ?? 0)) continue;
    await logRecommendationEvent(rec.id, businessId, "dev_commit", { note: `a commit in the site's public repository names this request: ${hit.url}`, meta: { sha: hit.sha, url: hit.url } });
    n++;
  }
  return n;
}

/* ───────────── the stages of one request ───────────── */

export type DevSignal = { type: "dev_report" | "dev_commit"; at: string; meta: { state?: ReportState; url?: string | null; sha?: string } | null };
export type Stages = { sent: string | null; acknowledged: string | null; assigned: string | null; started: string | null; deployed: string | null; verified: string | null; blocked: string | null; search: string; conversion: string };

export function stagesOf(r: Pick<RecRecord, "status" | "verifiedAt" | "outcome">, sentAt: string | null, signals: DevSignal[]): Stages {
  const day = (s: string) => s.slice(0, 10);
  const first = (state: ReportState) => signals.filter((s) => s.type === "dev_report" && s.meta?.state === state).sort((a, b) => a.at.localeCompare(b.at))[0];
  const say = (state: ReportState) => {
    const s = first(state);
    return s ? `${day(s.at)} (reported${s.meta?.url ? `, ${s.meta.url}` : ""})` : null;
  };
  const commit = signals.filter((s) => s.type === "dev_commit").sort((a, b) => a.at.localeCompare(b.at))[0];
  const o = r.outcome;
  return {
    sent: sentAt ? day(sentAt) : null,
    acknowledged: say("acknowledged"),
    assigned: say("assigned"),
    started: say("started") ?? (commit ? `${day(commit.at)} (commit ${commit.meta?.sha?.slice(0, 7)} names it)` : null),
    deployed: say("deployed"),
    verified: r.status === "verified" ? (r.verifiedAt?.toISOString().slice(0, 10) ?? "yes") : null,
    blocked: say("blocked"),
    search: r.status !== "verified" ? "not applicable until live" : !o || o.verdict === "too_early" ? "too early (needs 28 days)" : `${o.verdict.replace(/_/g, " ")}: ${o.before?.clicks ?? "n/a"} to ${o.after?.clicks ?? "n/a"} Google clicks (not proof of cause)`,
    conversion: "not measured: this site does not report conversions to GravyBlock",
  };
}

/** What has been observed after the request, in words; empty when nothing but the email exists. */
export function observedAfterSending(s: Stages): string {
  return [s.acknowledged && `acknowledged ${s.acknowledged}`, s.assigned && `assigned ${s.assigned}`, s.started && `started ${s.started}`, s.deployed && `deployed ${s.deployed}`, s.blocked && `blocked ${s.blocked}`].filter(Boolean).join(", ");
}

export async function loadSignals(businessId: string): Promise<Map<string, DevSignal[]>> {
  const db = getDb();
  const out = new Map<string, DevSignal[]>();
  if (!db) return out;
  for (const e of rowsOf<{ id: string; type: DevSignal["type"]; at: string; meta: DevSignal["meta"] }>(await db.execute(sql`select recommendation_id id, type, at, meta from search_recommendation_events where business_id = ${businessId} and type in ('dev_report', 'dev_commit')`))) {
    (out.get(e.id) ?? out.set(e.id, []).get(e.id)!).push({ type: e.type, at: new Date(e.at).toISOString(), meta: e.meta });
  }
  return out;
}
