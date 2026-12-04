/**
 * Search measurement checkpoints after a one-time audit: a baseline per house site, re-measured 7, 28 and 90 days later from Search Console history and
 * stored index inspections. It records what changed; it never claims the audit or any change caused it.
 */
import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { addDays } from "@/lib/case-studies/model";
import { listHouseAccounts } from "@/lib/house";
import { endDayFor } from "./analysis";
import { loadCoverage, isIndexedState } from "./index-coverage";

export const CHECKPOINTS = [7, 28, 90] as const;
export type SearchPoint = { day: string; clicks28: number | null; impressions28: number | null; position28: number | null; indexed: number | null; inspected: number | null; verifiedFixes: number };

const rowsOf = <T>(r: unknown) => r as unknown as T[];

export async function measureSite(businessId: string, now = new Date()): Promise<SearchPoint> {
  const db = getDb()!;
  const end = endDayFor(now.toISOString().slice(0, 10));
  const [w] = rowsOf<{ c: number | null; i: number | null; p: number | null; n: number }>(await db.execute(sql`select sum(clicks)::int c, sum(impressions)::int i, (sum(position * impressions) / nullif(sum(impressions), 0))::float p, count(*)::int n from search_daily where business_id = ${businessId}::uuid and day >= ${addDays(end, -27)} and day <= ${end}`));
  const cov = Object.values(await loadCoverage(businessId));
  const [v] = rowsOf<{ n: number }>(await db.execute(sql`select count(*)::int n from search_recommendations where business_id = ${businessId}::uuid and status = 'verified'`));
  const has = Number(w?.n ?? 0) > 0;
  return { day: now.toISOString().slice(0, 10), clicks28: has ? Number(w!.c ?? 0) : null, impressions28: has ? Number(w!.i ?? 0) : null, position28: has && w!.p !== null ? Number(Number(w!.p).toFixed(1)) : null, indexed: cov.length ? cov.filter((s) => isIndexedState(s.state)).length : null, inspected: cov.length || null, verifiedFixes: Number(v?.n ?? 0) };
}

export async function recordBaseline(label: string, now = new Date()): Promise<Record<string, SearchPoint>> {
  const db = getDb()!;
  const sites: Record<string, SearchPoint> = {};
  for (const h of await listHouseAccounts()) sites[h.name] = await measureSite(h.id, now);
  await db.execute(sql`insert into jobs (type, status, payload) values ('search_baseline', 'completed', ${JSON.stringify({ label, at: now.toISOString(), sites })}::jsonb)`);
  return sites;
}

export const dueCheckpoints = (baselineAt: Date, now: Date, done: number[]): number[] => CHECKPOINTS.filter((d) => !done.includes(d) && now.getTime() - baselineAt.getTime() >= d * 86_400_000);

export async function runFollowups(now = new Date()): Promise<number> {
  const db = getDb();
  if (!db) return 0;
  const [base] = rowsOf<{ payload: { label: string; at: string } }>(await db.execute(sql`select payload from jobs where type = 'search_baseline' order by created_at desc limit 1`));
  if (!base) return 0;
  const done = rowsOf<{ d: string }>(await db.execute(sql`select payload->>'days' d from jobs where type = 'search_followup' and payload->>'label' = ${base.payload.label}`)).map((r) => Number(r.d));
  const due = dueCheckpoints(new Date(base.payload.at), now, done);
  for (const days of due) {
    const sites: Record<string, SearchPoint> = {};
    for (const h of await listHouseAccounts()) sites[h.name] = await measureSite(h.id, now);
    await db.execute(sql`insert into jobs (type, status, payload) values ('search_followup', 'completed', ${JSON.stringify({ label: base.payload.label, days, at: now.toISOString(), sites })}::jsonb)`);
  }
  return due.length;
}

const n = (v: number | null) => (v === null ? "unavailable" : String(v));

/** The latest checkpoint against its baseline, for the weekly owner report; empty until the first checkpoint exists. */
export async function followupSection(): Promise<string> {
  const db = getDb();
  if (!db) return "";
  const [base] = rowsOf<{ payload: { label: string; at: string; sites: Record<string, SearchPoint> } }>(await db.execute(sql`select payload from jobs where type = 'search_baseline' order by created_at desc limit 1`));
  if (!base) return "";
  const [f] = rowsOf<{ payload: { days: number; at: string; sites: Record<string, SearchPoint> } }>(await db.execute(sql`select payload from jobs where type = 'search_followup' and payload->>'label' = ${base.payload.label} order by (payload->>'days')::int desc limit 1`));
  if (!f) return "";
  const L = [`SEARCH FOLLOW-UP, ${f.payload.days} DAYS AFTER THE ${base.payload.at.slice(0, 10)} SPECIAL AUDIT (28-day Google figures then and now; a measured change, not proof of cause)`];
  for (const [name, b] of Object.entries(base.payload.sites)) {
    const a = f.payload.sites[name];
    if (a) L.push(`  ${name}: clicks ${n(b.clicks28)} to ${n(a.clicks28)}; impressions ${n(b.impressions28)} to ${n(a.impressions28)}; indexed ${n(b.indexed)}/${n(b.inspected)} to ${n(a.indexed)}/${n(a.inspected)} inspected; fixes verified live ${b.verifiedFixes} to ${a.verifiedFixes}`);
  }
  return L.join("\n");
}
