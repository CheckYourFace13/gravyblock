/**
 * Step by step follow-through on a multi-part hand-off (a growth plan whose live checks name their step): what is verifiably live on the site, since when, and
 * what Google did on those pages afterwards. Read only toward the site and Google. A live change is never reported as a search result, and a movement in
 * Google is never reported as caused by the change.
 */
import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { addDays } from "@/lib/case-studies/model";
import { getFreshAccessToken, getGoogleConnection } from "@/lib/integrations/google-oauth";
import { gscQuery } from "@/lib/seo/existing-pages";
import { endDayFor } from "./analysis";
import { isIndexedState, loadCoverage } from "./index-coverage";
import type { Check } from "./recommendation-model";
import { checkPlan, loadQueue } from "./recommendations";

export type StepState = {
  step: string;
  passed: number;
  total: number;
  /** first day every check of the step passed */
  liveSince: string | null;
  failing: string[];
  indexed: string;
  google: string;
};
export type Progress = { ref: string; at: string; steps: StepState[]; firstPass: Record<string, string> };

const rowsOf = <T>(r: unknown) => r as unknown as T[];
const pathOf = (u: string) => {
  try {
    return new URL(u).pathname || "/";
  } catch {
    return u;
  }
};

/** Groups the checks by step and keeps the first day each check was seen passing. A step that later fails loses its live date. */
export function foldProgress(ref: string, checks: Array<Check & { step?: string }>, previous: Progress | null, day: string): Progress {
  const firstPass: Record<string, string> = {};
  const steps = new Map<string, StepState>();
  for (const c of checks) {
    const step = c.step ?? "other checks";
    const s = steps.get(step) ?? { step, passed: 0, total: 0, liveSince: null, failing: [], indexed: "", google: "" };
    s.total++;
    if (c.pass) {
      s.passed++;
      const key = `${c.url} | ${c.check}`;
      firstPass[key] = previous?.firstPass[key] ?? day;
    } else s.failing.push(`${pathOf(c.url)}: ${c.check} (${c.after})`);
    steps.set(step, s);
  }
  for (const s of steps.values()) {
    if (s.passed === s.total) s.liveSince = previous?.steps.find((p) => p.step === s.step)?.liveSince ?? day;
  }
  return { ref, at: day, steps: [...steps.values()], firstPass };
}

export function progressLines(p: Progress): string[] {
  const L = [`FOLLOW-THROUGH ON [${p.ref}] (read-only checks of the live site, ${p.at}; status only, not a new request)`];
  for (const s of p.steps) {
    L.push(`- ${s.step}: ${s.liveSince ? `VERIFIED LIVE since ${s.liveSince}` : `not yet verified (${s.passed} of ${s.total} checks pass)`}.${s.indexed ? ` ${s.indexed}` : ""}${s.google ? ` ${s.google}` : ""}`);
    for (const f of s.failing.slice(0, 3)) L.push(`    still open: ${f}`);
    if (s.failing.length > 3) L.push(`    and ${s.failing.length - 3} more`);
  }
  L.push("- A private measurement endpoint cannot be verified from outside; it counts only when the developer reports it.");
  return L;
}

export async function loadProgress(businessId: string): Promise<Progress[]> {
  const db = getDb();
  if (!db) return [];
  return rowsOf<{ payload: Progress }>(await db.execute(sql`select distinct on (payload->>'ref') payload from jobs where business_id = ${businessId}::uuid and type = 'handoff_progress' order by payload->>'ref', created_at desc`)).map((r) => r.payload);
}

export async function progressSection(businessId: string): Promise<string> {
  return (await loadProgress(businessId)).map((p) => progressLines(p).join("\n")).join("\n\n");
}

/** Daily: re-checks every stepped hand-off of the business and stores the result for the day. */
export async function trackHandoffProgress(businessId: string, now = new Date()): Promise<Progress[]> {
  const db = getDb();
  if (!db) return [];
  const day = now.toISOString().slice(0, 10);
  const plans = (await loadQueue(businessId)).filter((r) => r.kind === "growth_plan" && r.status !== "dismissed" && r.improvement.liveChecks?.some((c) => c.step) && (!r.verifiedAt || now.getTime() - r.verifiedAt.getTime() < 90 * 86_400_000));
  if (!plans.length) return [];
  const previous = await loadProgress(businessId);
  const coverage = await loadCoverage(businessId);
  const conn = await getGoogleConnection(businessId).catch(() => null);
  const token = conn?.searchConsoleProperty ? await getFreshAccessToken(businessId).catch(() => null) : null;
  const out: Progress[] = [];
  for (const rec of plans) {
    const list = rec.improvement.liveChecks!;
    const ev = await checkPlan(list);
    const p = foldProgress(rec.ref, ev.checks, previous.find((x) => x.ref === rec.ref) ?? null, day);
    for (const s of p.steps) {
      const urls = [...new Set(list.filter((c) => (c.step ?? "other checks") === s.step && !c.minInbound).map((c) => c.url))];
      const known = urls.filter((u) => coverage[u]);
      if (known.length) s.indexed = `Google index: ${known.filter((u) => isIndexedState(coverage[u]!.state)).length} of ${known.length} inspected pages of this step indexed.`;
      if (!s.liveSince || !urls.length) continue;
      const end = endDayFor(day);
      const days = Math.floor((Date.parse(end) - Date.parse(s.liveSince)) / 86_400_000) + 1;
      if (days < 7) { s.google = "Google performance: too early (under 7 days of data since the change)."; continue; }
      const span = Math.min(days, 28);
      if (!token) { s.google = "Google performance: unavailable."; continue; }
      const sum = async (start: string, stop: string) => {
        let clicks = 0;
        let impressions = 0;
        for (const u of urls.slice(0, 8)) {
          const rows = await gscQuery(token, conn!.searchConsoleProperty!, { start, end: stop }, [], { pageEquals: u });
          if (rows === null) return null;
          for (const x of rows) { clicks += Math.round(x.clicks ?? 0); impressions += Math.round(x.impressions ?? 0); }
        }
        return { clicks, impressions };
      };
      const after = await sum(addDays(end, -(span - 1)), end);
      const before = await sum(addDays(s.liveSince, -span), addDays(s.liveSince, -1));
      s.google = before && after ? `Google on these pages, ${span} days: ${before.clicks} to ${after.clicks} clicks, ${before.impressions} to ${after.impressions} impressions (before and after; not proof of cause).` : "Google performance: unavailable.";
    }
    await db.execute(sql`delete from jobs where business_id = ${businessId}::uuid and type = 'handoff_progress' and payload->>'ref' = ${p.ref} and payload->>'at' = ${day}`);
    await db.execute(sql`insert into jobs (business_id, type, status, payload) values (${businessId}::uuid, 'handoff_progress', 'completed', ${JSON.stringify(p)}::jsonb)`);
    out.push(p);
  }
  return out;
}
