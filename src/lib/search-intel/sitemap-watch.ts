/**
 * Watches, read only, when Google last read each house site's sitemap. GravyBlock's Google authorization is webmasters.readonly, which cannot submit a sitemap,
 * so a stale one is a single owner action that is recorded once and closes by itself when Google reads the sitemap again.
 */
import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { listHouseAccounts } from "@/lib/house";
import { getFreshAccessToken, getGoogleConnection } from "@/lib/integrations/google-oauth";

export const STALE_DAYS = 60;
export type SitemapState = { path: string; lastRead: string | null; urls: number | null; stale: boolean };

const rowsOf = <T>(r: unknown) => r as unknown as T[];

export function sitemapStates(list: Array<{ path: string; lastDownloaded?: string; contents?: Array<{ submitted?: string }> }>, now: Date): SitemapState[] {
  return list.map((s) => {
    const lastRead = s.lastDownloaded?.slice(0, 10) ?? null;
    const urls = s.contents?.length ? s.contents.reduce((n, c) => n + Number(c.submitted ?? 0), 0) : null;
    return { path: s.path, lastRead, urls, stale: !lastRead || now.getTime() - Date.parse(lastRead) > STALE_DAYS * 86_400_000 };
  });
}

export async function watchSitemaps(businessId: string, now = new Date()): Promise<SitemapState[] | null> {
  const db = getDb();
  if (!db) return null;
  const conn = await getGoogleConnection(businessId).catch(() => null);
  if (!conn?.searchConsoleProperty) return null;
  const token = await getFreshAccessToken(businessId).catch(() => null);
  if (!token) return null;
  const res = await fetch(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(conn.searchConsoleProperty)}/sitemaps`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000) }).catch(() => null);
  if (!res?.ok) return null;
  const states = sitemapStates(((await res.json()) as { sitemap?: Parameters<typeof sitemapStates>[0] }).sitemap ?? [], now);
  // history keeps one row per change; the first stale observation is the date the owner action opened
  const [last] = rowsOf<{ payload: { states: SitemapState[]; staleSince: string | null; readAgain: string | null } }>(await db.execute(sql`select payload from jobs where business_id = ${businessId}::uuid and type = 'sitemap_watch' order by created_at desc limit 1`));
  const stale = states.some((s) => s.stale);
  const day = now.toISOString().slice(0, 10);
  const payload = { states, staleSince: stale ? (last?.payload.staleSince ?? day) : null, readAgain: !stale && last?.payload.staleSince ? day : (last?.payload.readAgain ?? null) };
  if (!last || JSON.stringify(last.payload) !== JSON.stringify(payload)) await db.execute(sql`insert into jobs (business_id, type, status, payload) values (${businessId}::uuid, 'sitemap_watch', 'completed', ${JSON.stringify(payload)}::jsonb)`);
  return states;
}

/** One status block for the weekly owner report; empty when nothing is or recently was stale. */
export async function sitemapSection(now = new Date()): Promise<string> {
  const db = getDb();
  if (!db) return "";
  const waiting: string[] = [];
  const closed: string[] = [];
  for (const h of await listHouseAccounts()) {
    const [x] = rowsOf<{ payload: { states: SitemapState[]; staleSince: string | null; readAgain: string | null } }>(await db.execute(sql`select payload from jobs where business_id = ${h.id}::uuid and type = 'sitemap_watch' order by created_at desc limit 1`));
    if (!x) continue;
    if (x.payload.staleSince) waiting.push(`${h.name} (Google last read ${x.payload.states.find((s) => s.stale)?.lastRead ?? "never"}; open since ${x.payload.staleSince})`);
    else if (x.payload.readAgain && now.getTime() - Date.parse(x.payload.readAgain) < 14 * 86_400_000) closed.push(`${h.name} (read again ${x.payload.readAgain})`);
  }
  if (!waiting.length && !closed.length) return "";
  return [
    "SEARCH CONSOLE SITEMAPS (one owner action; GravyBlock's access is read only and cannot submit)",
    ...(waiting.length ? [`  Resubmit each live /sitemap.xml once in Search Console: ${waiting.join("; ")}. Nothing else is needed; this line closes by itself.`] : []),
    ...(closed.length ? [`  Done and confirmed: ${closed.join("; ")}.`] : []),
  ].join("\n");
}
