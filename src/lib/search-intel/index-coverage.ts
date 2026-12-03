/**
 * Index coverage: which of a site's own sitemap pages Google has actually indexed, from the Search Console URL Inspection API (read only, free; Google's quota
 * is 2,000 inspections per property per day). A small batch is inspected every day (never-inspected pages first, then the oldest results), so the picture
 * stays current without slowing the weekly report. Nothing is written to any site. Unknown stays unknown: a page not yet inspected is never counted as
 * missing from Google.
 */
import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { getFreshAccessToken, getGoogleConnection } from "@/lib/integrations/google-oauth";

export type PageIndexState = { state: string; at: string; lastCrawl: string | null };
export type CoverageStore = Record<string, PageIndexState>;
export type CoverageSummary = {
  sitemapPages: number;
  inspected: number;
  indexed: number;
  notIndexed: Array<{ url: string; state: string; lastCrawl: string | null; checkedAt: string }>;
  byState: Record<string, number>;
  oldestCheck: string | null;
};

export const isIndexedState = (s: string): boolean => /^(submitted and indexed|indexed)/i.test(s);
/** States that mean "Google could index this page but has not": exclusions the site asked for (noindex, redirect, canonical elsewhere) are not gaps. */
export const isGapState = (s: string): boolean => /discovered - currently not indexed|crawled - currently not indexed|url is unknown to google|duplicate without user-selected canonical|soft 404/i.test(s);

export function summarizeCoverage(store: CoverageStore, sitemapUrls: string[]): CoverageSummary {
  const urls = sitemapUrls.length ? sitemapUrls : Object.keys(store);
  const out: CoverageSummary = { sitemapPages: urls.length, inspected: 0, indexed: 0, notIndexed: [], byState: {}, oldestCheck: null };
  for (const u of urls) {
    const x = store[u];
    if (!x) continue;
    out.inspected++;
    out.byState[x.state] = (out.byState[x.state] ?? 0) + 1;
    if (isIndexedState(x.state)) out.indexed++;
    else if (isGapState(x.state)) out.notIndexed.push({ url: u, state: x.state, lastCrawl: x.lastCrawl, checkedAt: x.at });
    if (!out.oldestCheck || x.at < out.oldestCheck) out.oldestCheck = x.at;
  }
  return out;
}

/** Never-inspected pages first, then pages known to be missing (rechecked sooner), then the oldest results. */
export function pickBatch(store: CoverageStore, sitemapUrls: string[], max: number, now: Date): string[] {
  const age = (u: string) => (store[u] ? now.getTime() - Date.parse(store[u]!.at) : Infinity);
  return sitemapUrls
    .filter((u) => age(u) > 20 * 3_600_000)
    .sort((a, b) => Number(Boolean(store[a])) - Number(Boolean(store[b])) || Number(isGapState(store[b]?.state ?? "")) - Number(isGapState(store[a]?.state ?? "")) || age(b) - age(a))
    .slice(0, max);
}

export async function loadCoverage(businessId: string): Promise<CoverageStore> {
  const db = getDb();
  if (!db) return {};
  const [r] = (await db.execute(sql`select payload from jobs where business_id = ${businessId}::uuid and type = 'index_coverage' order by created_at desc limit 1`)) as unknown as Array<{ payload: { states?: CoverageStore } }>;
  return r?.payload?.states ?? {};
}

export async function inspectBatch(businessId: string, sitemapUrls: string[], max = 40, now = new Date()): Promise<{ inspected: number; reason?: string }> {
  const db = getDb();
  if (!db || !sitemapUrls.length) return { inspected: 0, reason: "no_sitemap" };
  const conn = await getGoogleConnection(businessId).catch(() => null);
  const token = conn?.searchConsoleProperty ? await getFreshAccessToken(businessId).catch(() => null) : null;
  if (!conn?.searchConsoleProperty || !token) return { inspected: 0, reason: "search_console_not_connected" };
  const store = await loadCoverage(businessId);
  const batch = pickBatch(store, sitemapUrls, max, now);
  let done = 0;
  let failures = 0;
  const one = async (u: string) => {
    try {
      const res = await fetch("https://searchconsole.googleapis.com/v1/urlInspection/index:inspect", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ inspectionUrl: u, siteUrl: conn.searchConsoleProperty }), signal: AbortSignal.timeout(30_000) });
      if (!res.ok) { failures++; return; }
      const j = (await res.json()) as { inspectionResult?: { indexStatusResult?: { coverageState?: string; lastCrawlTime?: string } } };
      const s = j.inspectionResult?.indexStatusResult;
      if (!s?.coverageState) return;
      store[u] = { state: s.coverageState, at: now.toISOString(), lastCrawl: s.lastCrawlTime?.slice(0, 10) ?? null };
      done++;
    } catch {
      failures++;
    }
  };
  for (let i = 0; i < batch.length && failures < 8; i += 5) await Promise.all(batch.slice(i, i + 5).map(one));
  if (done) {
    // one current snapshot per site: pages that left the sitemap are dropped, older snapshots are removed
    const keep = new Set(sitemapUrls);
    const states = Object.fromEntries(Object.entries(store).filter(([u]) => keep.has(u)));
    await db.execute(sql`delete from jobs where business_id = ${businessId}::uuid and type = 'index_coverage'`);
    await db.execute(sql`insert into jobs (business_id, type, status, payload) values (${businessId}::uuid, 'index_coverage', 'completed', ${JSON.stringify({ states, updatedAt: now.toISOString() })}::jsonb)`);
  }
  return { inspected: done };
}
