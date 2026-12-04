/**
 * IndexNow distribution for sites that publish their own IndexNow key. IndexNow tells Bing, Yandex, Seznam, Naver and other participating engines that a
 * URL is new or changed. It is free, needs no account, and writes nothing to the site: the site's own public key file is what authorizes the notice.
 * Google does not take part, and an accepted notice is not indexing, ranking or a visit, so it is reported only as "URLs notified".
 *
 * Only new or changed URLs are sent (by the sitemap's own dates), plus, on the first run, pages Google reports as missing from its index. A URL is never
 * re-sent unchanged within 30 days. If a sitemap re-dates most of its pages at once (a deploy stamp), dates are ignored and only new URLs are sent.
 */
import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { safeFetchText } from "@/lib/net/safe-fetch";
import { loadCoverage, isGapState } from "@/lib/search-intel/index-coverage";
import { readSitemapUrls } from "@/lib/search-intel/gather";

/** Where each house site publishes its key (read from the live sites on 2026-12-03). GravyBlock notifies for itself separately. */
export const INDEXNOW_KEY_URLS: Record<string, string> = {
  "Send Fable": "https://sendfable.com/indexnow/key.txt",
  "Boating Chicago": "https://boatingchicago.com/525facfab7354dd3a4f44e32baa456a1.txt",
  "League Pour": "https://leaguepour.com/d38fc2984e4840aaabe393fd2059fe94.txt",
  "Outbreak Threat": "https://outbreakthreat.com/37d8a92493e84beb9fa2b4b4d1f82442.txt",
  SeeStew: "https://seestew.com/39f4a09627794f9d938e051350d8169e.txt",
  "The Drink Place": "https://thedrinkplace.com/9baa99d267c14ea4a372221e36dcbc1e.txt",
  "Mic Stage": "https://micstage.com/api/seo/indexnow-key",
  // found live at the site root on 2026-12-04
  "Rental Noodle": "https://rentalnoodle.com/248e5651acf342aea04b6ad3ec71c944.txt",
  "iScream Studio": "https://iscreamstudio.com/36c903e091034c59b89a008b128df4c3.txt",
  // no key was found for these on 2026-12-04; each was assigned one in its developer handoff. Notices start by themselves once the file is live.
  "Drink Knird": "https://drinkknird.com/a8e38c0b9a8dc0d33b89a19fce6e0cbe.txt",
  "Venue Sprocket": "https://venuesprocket.com/d05a31bc21df603b01702710404ff505.txt",
  HourLantern: "https://hourlantern.com/2513cf92d72af014de65989c5077edf2.txt",
};

export type SentState = Record<string, { lastmod: string | null; sentAt: string | null }>;
const MAX_PER_RUN = 100;
const RESEND_AFTER_DAYS = 30;

export const validKey = (body: string): string | null => {
  const k = body.trim();
  return /^[A-Za-z0-9-]{8,128}$/.test(k) ? k : null;
};

/** Which URLs to notify now. Pure, so the rules are tested. */
export function pickUrls(entries: Array<{ loc: string; lastmod: string | null }>, state: SentState, gaps: Set<string>, now: Date): string[] {
  const first = Object.keys(state).length === 0;
  const redated = entries.filter((e) => state[e.loc] && e.lastmod && state[e.loc]!.lastmod && e.lastmod !== state[e.loc]!.lastmod).length;
  const datesUnreliable = !first && redated > Math.max(10, entries.length * 0.6);
  const recentlySent = (u: string) => Boolean(state[u]?.sentAt && now.getTime() - Date.parse(state[u]!.sentAt!) < RESEND_AFTER_DAYS * 86_400_000);
  const out: string[] = [];
  for (const e of entries) {
    const known = state[e.loc];
    const changed = !datesUnreliable && Boolean(known && e.lastmod && known.lastmod && e.lastmod > known.lastmod);
    const isNew = !first && !known;
    const firstRunWorth = first && (gaps.has(e.loc) || Boolean(e.lastmod && now.getTime() - Date.parse(e.lastmod) < 14 * 86_400_000));
    const neverSentGap = !first && gaps.has(e.loc) && !known?.sentAt;
    if (changed || ((isNew || firstRunWorth || neverSentGap) && !recentlySent(e.loc))) out.push(e.loc);
    if (out.length >= MAX_PER_RUN) break;
  }
  return out;
}

export type NotifyResult = { status: "sent" | "nothing_new" | "no_key" | "no_sitemap" | "rejected" | "not_configured"; urls: number; detail?: string };

export async function notifyIndexNow(businessId: string, now = new Date(), opts: { dryRun?: boolean } = {}): Promise<NotifyResult> {
  const db = getDb();
  if (!db) return { status: "not_configured", urls: 0 };
  const [b] = (await db.execute(sql`select name, website, account_type from businesses where id = ${businessId}::uuid`)) as unknown as Array<{ name: string; website: string | null; account_type: string }>;
  const keyUrl = b?.account_type === "house" ? INDEXNOW_KEY_URLS[b.name] : undefined;
  if (!b?.website || !keyUrl) return { status: "not_configured", urls: 0 };
  const kr = await safeFetchText(keyUrl, { timeoutMs: 9000, maxBytes: 600 });
  const key = kr.ok && kr.status === 200 ? validKey(kr.body) : null;
  if (!key) return { status: "no_key", urls: 0, detail: `the key at ${keyUrl} could not be read` };
  const origin = new URL(keyUrl).origin;
  const host = new URL(origin).hostname;
  // a key file only authorizes URLs in its own folder, so the whole site needs the key file at the root: /<key>.txt
  const rootLocation = `${origin}/${key}.txt`;
  if (new URL(keyUrl).pathname !== `/${key}.txt`) {
    const root = await safeFetchText(rootLocation, { timeoutMs: 9000, maxBytes: 600 });
    if (!(root.ok && root.status === 200 && validKey(root.body) === key)) return { status: "no_key", urls: 0, detail: `the site publishes its key only at ${keyUrl}; IndexNow needs it at ${rootLocation} to cover the whole site (a change for the site's developer)` };
  }
  const sitemap = await readSitemapUrls(origin, host.replace(/^www\./, "")).catch(() => null);
  if (!sitemap?.length) return { status: "no_sitemap", urls: 0 };
  const entries = sitemap.filter((e) => new URL(e.loc).hostname === host).map((e) => ({ loc: e.loc, lastmod: e.lastmod ? e.lastmod.toISOString() : null }));
  const [prev] = (await db.execute(sql`select payload from jobs where business_id = ${businessId}::uuid and type = 'indexnow_state' order by created_at desc limit 1`)) as unknown as Array<{ payload: { urls?: SentState } }>;
  const state: SentState = prev?.payload?.urls ?? {};
  const gaps = new Set(Object.entries(await loadCoverage(businessId)).filter(([, s]) => isGapState(s.state)).map(([u]) => u));
  const urls = pickUrls(entries, state, gaps, now);
  if (opts.dryRun) return { status: urls.length ? "sent" : "nothing_new", urls: urls.length, detail: urls.slice(0, 5).join(" ") };
  let result: NotifyResult = { status: "nothing_new", urls: 0 };
  if (urls.length) {
    const res = await fetch("https://api.indexnow.org/indexnow", { method: "POST", headers: { "Content-Type": "application/json; charset=utf-8" }, body: JSON.stringify({ host, key, keyLocation: rootLocation, urlList: urls }), signal: AbortSignal.timeout(15_000) }).catch(() => null);
    const ok = res?.status === 200 || res?.status === 202;
    result = ok ? { status: "sent", urls: urls.length } : { status: "rejected", urls: urls.length, detail: res ? `IndexNow answered ${res.status}: ${(await res.text().catch(() => "")).slice(0, 160)}` : "no response" };
    await db.execute(sql`insert into jobs (business_id, type, status, payload) values (${businessId}::uuid, 'indexnow_submit', ${ok ? "completed" : "failed"}, ${JSON.stringify({ at: now.toISOString(), httpStatus: res?.status ?? null, count: urls.length, urls: urls.slice(0, 100), detail: result.detail ?? null })}::jsonb)`);
    if (!ok) return result; // state is left alone so the same URLs are retried on the next daily run
  }
  const sent = new Set(urls);
  const next: SentState = Object.fromEntries(entries.map((e) => [e.loc, { lastmod: e.lastmod, sentAt: sent.has(e.loc) ? now.toISOString() : (state[e.loc]?.sentAt ?? null) }]));
  await db.execute(sql`delete from jobs where business_id = ${businessId}::uuid and type = 'indexnow_state'`);
  await db.execute(sql`insert into jobs (business_id, type, status, payload) values (${businessId}::uuid, 'indexnow_state', 'completed', ${JSON.stringify({ urls: next, updatedAt: now.toISOString() })}::jsonb)`);
  return result;
}
