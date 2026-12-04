/**
 * Conversions by search landing page, for the one site whose first-party events GravyBlock holds (gravyblock.com). Search Console never connects a search to a
 * sign-up, so this is page level only, and every other site is "not available", never zero.
 */
import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db";

export type SearchConversions = { since: string; sessions: number; landings: Array<{ path: string; sessions: number; scans: number; checkouts: number; paid: number }> };

type Ev = { session_id: string; event_type: string; referrer: string | null; path: string | null; excluded: boolean };
const SEARCH = /^https?:\/\/([^/]+\.)?(google\.[a-z.]+|bing\.com|duckduckgo\.com|search\.yahoo\.com)(\/|$)/i;

export function foldConversions(events: Ev[], since: string): SearchConversions {
  const sessions = new Map<string, Ev[]>();
  for (const e of events) (sessions.get(e.session_id) ?? sessions.set(e.session_id, []).get(e.session_id)!).push(e);
  const by = new Map<string, SearchConversions["landings"][number]>();
  let total = 0;
  for (const list of sessions.values()) {
    if (list.some((e) => e.excluded)) continue;
    const entry = list.find((e) => e.referrer && SEARCH.test(e.referrer));
    if (!entry) continue;
    total++;
    const path = (entry.path ?? "unknown").replace(/\/report\/[^/]+/, "/report/[id]");
    const row = by.get(path) ?? by.set(path, { path, sessions: 0, scans: 0, checkouts: 0, paid: 0 }).get(path)!;
    row.sessions++;
    if (list.some((e) => e.event_type === "scan_completed" || e.event_type === "report_unlocked")) row.scans++;
    if (list.some((e) => e.event_type === "checkout_started")) row.checkouts++;
    if (list.some((e) => e.event_type === "checkout_completed")) row.paid++;
  }
  return { since, sessions: total, landings: [...by.values()].sort((a, b) => b.sessions - a.sessions).slice(0, 8) };
}

export async function searchConversions(siteName: string, accountType: string, now = new Date()): Promise<SearchConversions | null> {
  const db = getDb();
  if (!db || accountType !== "house" || siteName !== "GravyBlock") return null;
  const since = new Date(now.getTime() - 90 * 86_400_000).toISOString();
  const rows = (await db.execute(sql`select session_id, event_type, referrer, path, coalesce(metadata->>'excluded', '') <> '' excluded from funnel_events where created_at > ${since}::timestamptz and session_id is not null order by created_at`)) as unknown as Ev[];
  return foldConversions(rows, since.slice(0, 10));
}
