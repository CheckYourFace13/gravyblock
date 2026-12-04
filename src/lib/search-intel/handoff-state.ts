/**
 * What happened after a request went out. An accepted email is never completion: each requested item carries the result of the latest read-only check of the
 * live site, the instruction text exactly as it was sent is kept with the request, and priority work that is still not live is named at the top of the weekly audit.
 */
import { REPORTING_NOTE } from "./handoff";
import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import type { Progress } from "./progress";
import type { RecRecord } from "./recommendations";

/** how is null when this kind of item cannot be judged from the live pages */
export type LiveState = { at: string; how: string | null; passed: number; total: number };

const rowsOf = <T>(r: unknown) => r as unknown as T[];

export async function saveLiveStates(businessId: string, states: Record<string, LiveState>): Promise<void> {
  const db = getDb();
  if (!db) return;
  await db.execute(sql`delete from jobs where business_id = ${businessId}::uuid and type = 'handoff_state'`);
  await db.execute(sql`insert into jobs (business_id, type, status, payload) values (${businessId}::uuid, 'handoff_state', 'completed', ${JSON.stringify({ states })}::jsonb)`);
}

export async function loadLiveStates(businessId: string): Promise<Map<string, LiveState>> {
  const db = getDb();
  if (!db) return new Map();
  const [x] = rowsOf<{ payload: { states: Record<string, LiveState> } }>(await db.execute(sql`select payload from jobs where business_id = ${businessId}::uuid and type = 'handoff_state' order by created_at desc limit 1`));
  return new Map(Object.entries(x?.payload.states ?? {}));
}

export function liveNote(s: LiveState | undefined): string {
  if (!s) return "live check pending";
  if (s.how === null) return `checked ${s.at}: no automatic live check can judge this item, so report completion with the live URL`;
  return `checked ${s.at}: not verified live yet, ${s.how.replace(/\.$/, "")}`;
}

/** Each numbered improvement of every development instruction in an email, exactly as written there. */
export function instructionBlocks(text: string): Array<{ ref: string; instruction: string }> {
  const out: Array<{ ref: string; instruction: string }> = [];
  let cur: { ref: string; lines: string[] } | null = null;
  let inside = false;
  const close = () => {
    if (cur) out.push({ ref: cur.ref, instruction: cur.lines.join("\n").trimEnd() });
    cur = null;
  };
  for (const line of text.replace(/\r/g, "").split("\n")) {
    if (line.startsWith("IMPROVEMENTS (")) { close(); inside = true; continue; }
    if (!inside) continue;
    const start = line.match(/^\d+\. \[(SR-[0-9A-F]{6})\]/);
    if (start) { close(); cur = { ref: start[1]!, lines: [line] }; continue; }
    // an improvement is its heading plus indented lines; the first unindented text ends the list
    if (line && !/^\s/.test(line)) { close(); inside = false; continue; }
    cur?.lines.push(line);
  }
  close();
  return out;
}

/** Stores the sent wording on the request events logged around that send. Existing wording is never replaced. */
export async function attachInstructions(text: string, sentAt: Date): Promise<number> {
  const db = getDb();
  if (!db) return 0;
  let n = 0;
  const from = new Date(sentAt.getTime() - 3_600_000).toISOString();
  const to = new Date(sentAt.getTime() + 3_600_000).toISOString();
  for (const b of instructionBlocks(text)) {
    const done = rowsOf<{ id: string }>(await db.execute(sql`update search_recommendation_events e set meta = coalesce(e.meta, '{}'::jsonb) || ${JSON.stringify({ instruction: b.instruction })}::jsonb
      from search_recommendations r where e.recommendation_id = r.id and r.improvement->>'ref' = ${b.ref} and e.type = 'sent_to_grokbot' and (e.meta->>'instruction') is null and e.at between ${from}::timestamptz and ${to}::timestamptz returning r.id`));
    n += done.length;
  }
  return n;
}

export type PrioritySite = { site: string; queue: Array<Pick<RecRecord, "id" | "ref" | "status" | "improvement" | "priority" | "title">>; handed: Map<string, string>; progress: Progress[]; live: Map<string, LiveState>; /** playbook score by record id */ score?: Map<string, number> };

export const FIRST_SITE = "Send Fable";

/** Every open request across the portfolio in the order to work it: SendFable first, then expected impact from the stored search evidence. */
export function workOrder(sites: PrioritySite[]) {
  return sites
    .flatMap((s) => s.queue.filter((r) => s.handed.has(r.id) && r.status !== "verified" && r.status !== "dismissed").map((r) => ({ site: s.site, ref: r.ref, title: r.title, priority: s.score?.get(r.id) ?? r.priority, asked: s.handed.get(r.id)! })))
    .sort((a, b) => Number(b.site === FIRST_SITE) - Number(a.site === FIRST_SITE) || b.priority - a.priority);
}

/** Requested multi-step plans and IndexNow keys that are still not live, named once at the top of the weekly audit. */
export function outstandingPriority(sites: PrioritySite[]): string[] {
  const plans: string[] = [];
  const keys: string[] = [];
  for (const s of sites) {
    for (const r of s.queue) {
      const asked = s.handed.get(r.id);
      if (!asked || r.status === "verified" || r.status === "dismissed") continue;
      const checks = r.improvement.liveChecks ?? [];
      if (checks.some((c) => c.step)) {
        const p = s.progress.find((x) => x.ref === r.ref);
        const open = p?.steps.filter((x) => !x.liveSince) ?? [];
        plans.push(`- ${s.site} [${r.ref}] (requested ${asked.slice(0, 10)}): ${p ? `${p.steps.length - open.length} of ${p.steps.length} improvements verified live as of ${p.at}.${open.length ? ` Outstanding: ${open.map((x) => x.step).join("; ")}.` : ""}` : `${liveNote(s.live.get(r.id))}.`}`);
      }
      const key = checks.find((c) => c.keyBody);
      if (key) keys.push(`- ${s.site} [${r.ref}] IndexNow key (requested ${asked.slice(0, 10)}): not verified live. It must be served at ${key.url}; submissions start automatically once it is.`);
    }
  }
  const order = workOrder(sites);
  if (!order.length) return [];
  return [
    "OUTSTANDING PRIORITY DEVELOPER WORK (already requested under these IDs: not new tasks. Receiving an email is not completion; an item closes only when the live site passes the check)",
    ...plans,
    ...keys,
    "",
    `WORK ORDER: ${order.length} requests are open. Take them in this order (SendFable first, then expected impact from search evidence); ranked by the playbook score; each site section states the evidence and pass test.`,
    ...order.slice(0, 10).map((r, n) => `${n + 1}. ${r.site} [${r.ref}] ${r.title.length > 110 ? `${r.title.slice(0, 107)}...` : r.title}`),
    "",
    REPORTING_NOTE,
  ];
}
