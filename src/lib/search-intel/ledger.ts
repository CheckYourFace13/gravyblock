/**
 * "What GravyBlock actually did": one honest record per account over a window, from stored evidence only. Prepared, queued, drafted and generated items are
 * never counted as published; zero is reported as zero; anything that cannot be measured says so instead of showing zero.
 */
import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { addDays } from "@/lib/case-studies/model";
import { endDayFor } from "./analysis";

export type Ledger = {
  days: number;
  discovered: { searchOpportunities: number; linkProspects: number; directoriesAwaitingAuthorization: number };
  created: { videos: number; contentDrafts: number };
  /** prepared, not yet published */
  waiting: { contentQueued: number; videosApprovedUnpublished: number };
  /** only where GravyBlock can read first-party visit records (gravyblock.com today) */
  human: { referralVisitors: number | null; scans: number | null; signups: number | null; payingCustomers: number | null };
  /** videos = uploads in the window; publicVideos = videos YouTube currently reports as public (unlisted uploads are not publications to an audience) */
  published: { videos: number; publicVideos: number; articles: number; indexNowUrls: number };
  directorySubmissions: number;
  backlinksVerified: number;
  videoViews: number | null;
  referralVisitors: number | null;
  signups: number | null;
  search: { clicks: number | null; clicksPrev: number | null; impressions: number | null; impressionsPrev: number | null };
  failedOrBlocked: { failedVideos: number; contentNeverPublished: number; videosAwaitingApproval: number };
  publishingSwitchOn: boolean;
};

const rowsOf = <T>(r: unknown) => r as unknown as T[];

export async function loadLedger(businessId: string, days = 30, now = new Date()): Promise<Ledger | null> {
  const db = getDb();
  if (!db) return null;
  const since = new Date(now.getTime() - days * 86_400_000).toISOString();
  const [b] = rowsOf<{ name: string; account_type: string }>(await db.execute(sql`select name, account_type from businesses where id = ${businessId}::uuid`));
  if (!b) return null;
  const product = sql`(select id from ms_products where regexp_replace(lower(name), '[^a-z0-9]', '', 'g') = ${b.name.toLowerCase().replace(/[^a-z0-9]/g, "")})`;
  const one = async (q: ReturnType<typeof sql>): Promise<number> => Number(rowsOf<{ n: number }>(await db.execute(q).catch(() => [{ n: 0 }] as unknown))[0]?.n ?? 0);
  const searchOpportunities = await one(sql`select count(*)::int n from search_recommendations where business_id = ${businessId}::uuid and first_seen_at >= ${since}::timestamptz`);
  const linkProspects = await one(sql`select count(*)::int n from backlink_opportunities where business_id = ${businessId}::uuid and opportunity_kind <> 'directory' and status = 'qualified' and created_at >= ${since}::timestamptz`);
  const awaiting = await one(sql`select count(*)::int n from backlink_opportunities where business_id = ${businessId}::uuid and opportunity_kind = 'directory' and status = 'needs_authorization'`);
  const videos = await one(sql`select count(*)::int n from ms_videos where product_id in ${product} and created_at >= ${since}::timestamptz`);
  const contentDrafts = await one(sql`select count(*)::int n from content_queue where business_id = ${businessId}::uuid and created_at >= ${since}::timestamptz`);
  const publishedVideos = await one(sql`select count(*)::int n from ms_publications where product_id in ${product} and status = 'published' and published_at >= ${since}::timestamptz`);
  const articles = await one(sql`select count(*)::int n from publishing_jobs j join publishing_targets t on t.id = j.target_id where t.business_id = ${businessId}::uuid and j.status = 'published' and j.created_at >= ${since}::timestamptz`);
  const indexNowUrls = b.name === "GravyBlock"
    ? await one(sql`select coalesce(sum((payload->>'urls')::int), 0)::int n from jobs where type = 'indexnow_gravyblock' and created_at >= ${since}::timestamptz and payload->>'ok' = 'true'`)
    : await one(sql`select coalesce(sum((payload->>'count')::int), 0)::int n from jobs where business_id = ${businessId}::uuid and type = 'indexnow_submit' and status = 'completed' and created_at >= ${since}::timestamptz`);
  const directorySubmissions = await one(sql`select count(*)::int n from backlink_opportunities where business_id = ${businessId}::uuid and opportunity_kind = 'directory' and status in ('submitted', 'published', 'acquired')`);
  const backlinksVerified = await one(sql`select count(*)::int n from backlink_opportunities where business_id = ${businessId}::uuid and status = 'acquired'`);
  const hasVideo = await one(sql`select count(*)::int n from ms_publications where product_id in ${product} and status = 'published'`);
  const views = hasVideo ? await one(sql`select coalesce(sum((x.metrics->'views'->>'value')::int), 0)::int n from (select distinct on (publication_id) metrics from ms_publication_metrics where product_id in ${product} order by publication_id, collected_at desc) x`) : null;
  const failedVideos = await one(sql`select count(*)::int n from ms_publications where product_id in ${product} and status = 'failed' and updated_at >= ${since}::timestamptz`);
  const approval = await one(sql`select count(*)::int n from ms_publications where product_id in ${product} and status = 'approval_required'`);
  const never = await one(sql`select count(*)::int n from publishing_jobs j join publishing_targets t on t.id = j.target_id where t.business_id = ${businessId}::uuid and j.status = 'pending' and j.created_at >= ${since}::timestamptz`);
  const [sw] = rowsOf<{ v: string }>(await db.execute(sql`select value::text v from ms_settings where key = 'publishing_live_enabled'`).catch(() => [] as unknown));
  const contentQueued = await one(sql`select count(*)::int n from content_queue where business_id = ${businessId}::uuid and status = 'queued'`);
  const approvedUnpublished = await one(sql`select count(*)::int n from ms_videos v where v.product_id in ${product} and v.status = 'approved' and not exists (select 1 from ms_publications p where p.video_id = v.id and p.status = 'published')`);
  let human: Ledger["human"] = { referralVisitors: null, scans: null, signups: null, payingCustomers: null };
  if (b.name === "GravyBlock") {
    // a person: the session produced a trusted input event or completed a scan, and was not marked internal or automated
    const person = sql`e.session_id is not null and not exists (select 1 from funnel_events x where x.session_id = e.session_id and x.metadata->>'excluded' is not null)
      and exists (select 1 from funnel_events h where h.session_id = e.session_id and h.event_type in ('page_engaged', 'scan_completed'))`;
    human = {
      referralVisitors: await one(sql`select count(distinct e.session_id)::int n from funnel_events e where e.created_at >= ${since}::timestamptz and ${person}
        and ((e.referrer is not null and e.referrer <> '' and e.referrer not ilike '%gravyblock.com%') or (e.utm_source is not null and e.utm_source not in ('qa', 'cold_outreach')))`),
      scans: await one(sql`select count(distinct e.session_id)::int n from funnel_events e where e.created_at >= ${since}::timestamptz and e.event_type = 'scan_completed' and ${person}`),
      signups: await one(sql`select count(distinct e.business_id)::int n from funnel_events e where e.created_at >= ${since}::timestamptz and e.event_type = 'checkout_completed' and e.business_id is not null`),
      payingCustomers: await one(sql`select count(*)::int n from businesses where account_type = 'customer' and subscription_status = 'active'`),
    };
  }
  const publicVideos = await one(sql`select coalesce((select count(*)::int from jsonb_array_elements(j.payload->'live') x where x->>'kind' = 'youtube video'), 0) n from jobs j where j.business_id = ${businessId}::uuid and j.type = 'placement_check' order by j.created_at desc limit 1`);
  const end = endDayFor(now.toISOString().slice(0, 10));
  const win = async (from: string, to: string) => rowsOf<{ c: number | null; i: number | null; n: number }>(await db.execute(sql`select sum(clicks)::int c, sum(impressions)::int i, count(*)::int n from search_daily where business_id = ${businessId}::uuid and day >= ${from} and day <= ${to}`))[0];
  const cur = await win(addDays(end, -27), end);
  const prev = await win(addDays(end, -55), addDays(end, -28));
  return {
    days,
    discovered: { searchOpportunities, linkProspects, directoriesAwaitingAuthorization: awaiting },
    created: { videos, contentDrafts },
    waiting: { contentQueued, videosApprovedUnpublished: approvedUnpublished },
    human,
    published: { videos: publishedVideos, publicVideos, articles, indexNowUrls },
    directorySubmissions, backlinksVerified,
    videoViews: views,
    referralVisitors: null, // no site analytics is readable by GravyBlock yet
    signups: null,
    search: { clicks: cur?.n ? Number(cur.c ?? 0) : null, clicksPrev: prev?.n ? Number(prev.c ?? 0) : null, impressions: cur?.n ? Number(cur.i ?? 0) : null, impressionsPrev: prev?.n ? Number(prev.i ?? 0) : null },
    failedOrBlocked: { failedVideos, contentNeverPublished: never, videosAwaitingApproval: approval },
    publishingSwitchOn: sw?.v === "true",
  };
}

const num = (n: number | null) => (n === null ? "not measured" : String(n));

export function ledgerLines(l: Ledger): string[] {
  return [
    `- Opportunities discovered (${l.days} days): ${l.discovered.searchOpportunities} search, ${l.discovered.linkProspects} qualified link prospects; ${l.discovered.directoriesAwaitingAuthorization} directories waiting for authorization.`,
    `- Marketing created, not necessarily published: ${l.created.videos} videos, ${l.created.contentDrafts} content drafts.`,
    `- Waiting, not published: ${l.waiting.contentQueued} content items queued, ${l.waiting.videosApprovedUnpublished} approved videos.`,
    `- Actually published: ${l.published.publicVideos} public videos (${l.published.videos} uploads in the window, unlisted ones not counted as published), ${l.published.articles} articles${l.published.indexNowUrls ? `; ${l.published.indexNowUrls} URL notices accepted by IndexNow (Bing and others; a notice is not indexing or a visit)` : ""}.`,
    `- Directory submissions completed: ${l.directorySubmissions}. Backlinks independently verified: ${l.backlinksVerified}.`,
    `- People from other sites: ${num(l.human.referralVisitors)}. Human scans: ${num(l.human.scans)}. Sign-ups: ${num(l.human.signups)}. Paying customers: ${num(l.human.payingCustomers)}. Video views reported by YouTube (all time, latest reading): ${num(l.videoViews)}.`,
    `- Google, latest 28 days vs the 28 before: clicks ${num(l.search.clicks)} (${num(l.search.clicksPrev)}), impressions ${num(l.search.impressions)} (${num(l.search.impressionsPrev)}).`,
    `- Failed or blocked: ${l.failedOrBlocked.failedVideos} video uploads failed, ${l.failedOrBlocked.videosAwaitingApproval} videos awaiting approval, ${l.failedOrBlocked.contentNeverPublished} content items with no publishing connection${l.publishingSwitchOn ? "" : "; live video publishing is switched off"}.`,
  ];
}
