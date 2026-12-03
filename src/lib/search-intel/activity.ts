/**
 * What GravyBlock actually DID for a site, what is verifiably live elsewhere, and what is blocking. Only completed actions and independently verified
 * placements are counted: a queued, failed, drafted or unapproved item is never reported as published. Everything here reads stored records, plus one public
 * check per published video (YouTube's oEmbed endpoint answers only for videos that are publicly reachable).
 */
import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { safeFetchText } from "@/lib/net/safe-fetch";

export type Placement = { kind: "youtube video" | "referring link"; url: string; title: string; verifiedAt: string };
export type PlacementStore = { checkedAt: string; live: Placement[]; notReachable: number; flags: string[]; awaitingApproval: number; blocked: Array<{ reason: string; count: number }> };

const rowsOf = <T>(r: unknown) => r as unknown as T[];
const key = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Problems worth the owner's attention among live videos: test uploads left public, and several copies under one title. */
export function placementFlags(live: Array<{ title: string }>): string[] {
  const out: string[] = [];
  const test = live.filter((p) => /\[test\]/i.test(p.title)).length;
  if (test) out.push(`${test} public video(s) are still titled [TEST]`);
  const by = new Map<string, number>();
  for (const p of live) by.set(p.title.replace(/\[test\]\s*/i, "").toLowerCase(), (by.get(p.title.replace(/\[test\]\s*/i, "").toLowerCase()) ?? 0) + 1);
  const dup = [...by.values()].filter((n) => n > 1).reduce((s, n) => s + n, 0);
  if (dup) out.push(`${dup} public videos share a title with another one (near-duplicate uploads dilute each other)`);
  return out;
}

export async function loadPlacements(businessId: string): Promise<PlacementStore | null> {
  const db = getDb();
  if (!db) return null;
  const [r] = rowsOf<{ payload: PlacementStore }>(await db.execute(sql`select payload from jobs where business_id = ${businessId}::uuid and type = 'placement_check' order by created_at desc limit 1`));
  return r?.payload ?? null;
}

/** Verifies, at most once a day, that this site's published videos are publicly reachable and records acquired (link-verified) referring pages. */
export async function checkPlacements(businessId: string, now = new Date()): Promise<PlacementStore | null> {
  const db = getDb();
  if (!db) return null;
  const prev = await loadPlacements(businessId);
  if (prev && now.getTime() - Date.parse(prev.checkedAt) < 20 * 3_600_000) return prev;
  const [b] = rowsOf<{ name: string }>(await db.execute(sql`select name from businesses where id = ${businessId}::uuid`));
  if (!b) return null;
  const pubs = rowsOf<{ status: string; external_url: string | null; title: string; failure_reason: string | null }>(await db.execute(sql`
    select p.status, p.external_url, p.title, p.failure_reason from ms_publications p join ms_products pr on pr.id = p.product_id
    where regexp_replace(lower(pr.name), '[^a-z0-9]', '', 'g') = ${key(b.name)} and p.platform = 'youtube' and p.mode = 'direct' order by p.created_at desc limit 40`).catch(() => [] as unknown));
  const live: Placement[] = [];
  let notReachable = 0;
  for (const p of pubs.filter((x) => x.status === "published" && x.external_url)) {
    const r = await safeFetchText(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(p.external_url!)}`, { timeoutMs: 8000, maxBytes: 20_000, accept: "application/json" });
    if (r.ok && r.status === 200) {
      let title = p.title;
      try { title = (JSON.parse(r.body) as { title?: string }).title ?? p.title; } catch { /* keep the stored title */ }
      live.push({ kind: "youtube video", url: p.external_url!, title, verifiedAt: now.toISOString() });
    } else notReachable++;
  }
  // for a directory listing the proof is the listing page itself (target_url); for other kinds it is the page the link was found on
  const links = rowsOf<{ source_name: string; evidence_url: string | null }>(await db.execute(sql`select source_name, case when opportunity_kind = 'directory' then target_url else evidence_url end evidence_url from backlink_opportunities where business_id = ${businessId}::uuid and status = 'acquired' limit 20`)).filter((l) => l.evidence_url);
  for (const l of links) live.push({ kind: "referring link", url: l.evidence_url!, title: l.source_name, verifiedAt: now.toISOString() });
  const blocked = new Map<string, number>();
  for (const p of pubs.filter((x) => x.status === "failed" && x.failure_reason)) blocked.set(p.failure_reason!.slice(0, 120), (blocked.get(p.failure_reason!.slice(0, 120)) ?? 0) + 1);
  const store: PlacementStore = {
    checkedAt: now.toISOString(), live, notReachable,
    flags: placementFlags(live.filter((p) => p.kind === "youtube video")),
    awaitingApproval: pubs.filter((x) => x.status === "approval_required").length,
    blocked: [...blocked.entries()].map(([reason, count]) => ({ reason, count })),
  };
  await db.execute(sql`delete from jobs where business_id = ${businessId}::uuid and type = 'placement_check'`);
  await db.execute(sql`insert into jobs (business_id, type, status, payload) values (${businessId}::uuid, 'placement_check', 'completed', ${JSON.stringify(store)}::jsonb)`);
  return store;
}

export type Activity = { since: string; dailyChecks: number; pagesInspected: number; verifiedLive: number; handoffs: Array<{ ref: string; sentAt: string }> };

/** Completed work only, over the last seven days. */
export async function loadActivity(businessId: string, now = new Date()): Promise<Activity> {
  const since = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  const empty: Activity = { since, dailyChecks: 0, pagesInspected: 0, verifiedLive: 0, handoffs: [] };
  const db = getDb();
  if (!db) return empty;
  const [c] = rowsOf<{ daily: number; verified: number; inspected: number }>(await db.execute(sql`select
    (select count(*)::int from jobs where business_id = ${businessId}::uuid and type = 'search_intel_daily' and status = 'completed' and created_at >= ${since}::timestamptz) daily,
    (select count(*)::int from search_recommendations where business_id = ${businessId}::uuid and status = 'verified' and verified_at >= ${since}::timestamptz) verified,
    (select count(*)::int from jobs j, jsonb_each(j.payload->'states') s where j.business_id = ${businessId}::uuid and j.type = 'index_coverage' and (s.value->>'at') >= ${since}) inspected`));
  const sent = rowsOf<{ ref: string; sent_at: string }>(await db.execute(sql`select 'SR-' || upper(left(r.fingerprint, 6)) ref, d.sent_at from grokbot_deliveries d join search_recommendations r on r.id = d.recommendation_id
    where d.business_id = ${businessId}::uuid and d.status = 'sent' and d.kind in ('new', 'reopened') and d.sent_at >= ${since}::timestamptz order by d.sent_at desc limit 10`));
  return { since, dailyChecks: Number(c?.daily ?? 0), pagesInspected: Number(c?.inspected ?? 0), verifiedLive: Number(c?.verified ?? 0), handoffs: sent.map((s) => ({ ref: s.ref, sentAt: new Date(s.sent_at).toISOString().slice(0, 10) })) };
}
