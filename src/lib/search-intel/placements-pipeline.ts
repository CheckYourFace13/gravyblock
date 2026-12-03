/**
 * External placements, tracked honestly: DISCOVERED -> ELIGIBLE (needs the owner's authorization) -> SUBMITTED -> PUBLISHED -> LINK VERIFIED -> TRAFFIC.
 * GravyBlock never creates accounts, accepts terms, pays or submits forms on new platforms: those wait for the owner. What it does on its own is research
 * the platforms' public rules, keep one record per platform and site (no duplicates), and VERIFY, read only, whether a listing page exists and really links
 * to the site (including follow or nofollow). A listing is never called a backlink until the link itself has been seen on a public page. A platform that
 * blocks automated reads is reported as "cannot be checked automatically", never as "not listed".
 * Records reuse the existing backlink_opportunities table with opportunity_kind 'directory', which no outreach job reads.
 */
import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { safeFetchText, isSafePublicUrl } from "@/lib/net/safe-fetch";

export type Stage = "needs_authorization" | "submitted" | "published" | "acquired" | "not_eligible";
export const STAGE_LABEL: Record<Stage, string> = { needs_authorization: "ELIGIBLE, needs your authorization", submitted: "SUBMITTED (not yet published)", published: "PUBLISHED (no link seen)", acquired: "LINK VERIFIED", not_eligible: "NOT ELIGIBLE" };

export type Platform = {
  key: string;
  name: string;
  /** where a submission starts */
  submitUrl: string;
  /** the public listing address to watch, from the product's slug */
  listingUrl: (slug: string) => string | null;
  /** what was observed on the platform's own public page, with the date */
  rules: string;
  fit: "software" | "wordpress_plugin";
};

export const PLATFORMS: Platform[] = [
  { key: "saashub", name: "SaaSHub", submitUrl: "https://www.saashub.com/submit", listingUrl: (s) => `https://www.saashub.com/${s}`, fit: "software", rules: "Observed 2026-12-03: submitting asks you to register or log in; a free submit tool exists and premium placement is paid (do not buy it). Third-party guides say listings link back; unverified until a live listing is checked." },
  { key: "uneed", name: "Uneed", submitUrl: "https://www.uneed.best/submit-a-tool", listingUrl: (s) => `https://www.uneed.best/tool/${s}`, fit: "software", rules: "Observed 2026-12-03: the form starts without an account but asks you to sign up to save; paid launches and ads are offered (do not buy them)." },
  { key: "betalist", name: "BetaList", submitUrl: "https://betalist.com/submissions/new", listingUrl: (s) => `https://betalist.com/startups/${s}`, fit: "software", rules: "Observed 2026-12-03: submitting creates an account from your email. Suited to early products; a paid fast track may be offered (do not buy it)." },
  { key: "startupstash", name: "Startup Stash", submitUrl: "https://startupstash.com/get-listed/", listingUrl: (s) => `https://startupstash.com/tools/${s}/`, fit: "software", rules: "Observed 2026-12-03: a Get listed flow with paid featured spots (do not buy them); free listing terms must be read before submitting." },
  { key: "alternativeto", name: "AlternativeTo", submitUrl: "https://alternativeto.net/", listingUrl: (s) => `https://alternativeto.net/software/${s}/about/`, fit: "software", rules: "Observed 2026-12-03: blocks automated reading, so submission and checking are manual. A strong fit for 'Mailchimp alternative' searches; needs an account." },
  { key: "producthunt", name: "Product Hunt", submitUrl: "https://www.producthunt.com/posts/new", listingUrl: (s) => `https://www.producthunt.com/products/${s}`, fit: "software", rules: "Observed 2026-12-03: blocks automated reading; needs a personal maker account. A launch is a public post and should be written and sent by the owner." },
  { key: "sourceforge", name: "SourceForge business software", submitUrl: "https://sourceforge.net/software/vendors/new", listingUrl: (s) => `https://sourceforge.net/software/product/${s}/`, fit: "software", rules: "Observed 2026-12-03: blocks automated reading; vendor listing needs an account and acceptance of terms." },
  { key: "wordpress_org", name: "WordPress.org plugin directory", submitUrl: "https://wordpress.org/plugins/developers/", listingUrl: (s) => `https://wordpress.org/plugins/${s}/`, fit: "wordpress_plugin", rules: "Observed 2026-12-03: needs a WordPress.org account and a real plugin that passes manual review. Only relevant once the product ships a plugin (today it offers a paste-in snippet)." },
];

/** Which sites are pilots, with the product facts a submission may state (read from the live site on the stated date). */
export const PLACEMENT_PROFILES: Record<string, { slug: string; domain: string; platforms: string[]; packet: string }> = {
  "Send Fable": {
    slug: "sendfable",
    domain: "sendfable.com",
    platforms: ["saashub", "alternativeto", "uneed", "betalist", "producthunt", "sourceforge", "startupstash", "wordpress_org"],
    packet: "Name: SendFable. Address: https://sendfable.com. Category: email marketing; SMS marketing. One line: Email and text marketing for small businesses without the marketing-software headache. Facts read from the live site on 2026-12-03: Free plan up to 500 contacts and 1,000 emails a month, no card; Starter $12 a month up to 2,500 contacts; Growth $29 up to 10,000; Pro $69 up to 20,000; Pro Plus $99 up to 40,000; text plans from $19.99 a month plus per-segment charges and a one-time $99 activation fee; Signup Tool forms; Scribe drafts emails from your website content; Mailchimp import guide. Do not claim reviews, customer numbers or integrations beyond the paste-in snippet.",
  },
};

export type LinkCheck = { exists: boolean | null; linked: boolean; follow: "follow" | "nofollow" | "sponsored or ugc" | null; detail: string };

/** Reads a public listing page: does it exist, and does it link to the domain? Pure over the response. */
export function readListing(status: number | null, html: string, domain: string): LinkCheck {
  if (status === null || status === 403 || status === 429 || status >= 500) return { exists: null, linked: false, follow: null, detail: status === null ? "could not be fetched" : `the platform refused an automated read (HTTP ${status})` };
  if (status === 404 || status === 410) return { exists: false, linked: false, follow: null, detail: "no listing page" };
  const host = domain.replace(/[.]/g, "\\.");
  const anchors = [...html.matchAll(/<a\b[^>]*>/gi)].map((m) => m[0]).filter((a) => new RegExp(`href=["']https?://(www\\.)?${host}([/?#"'])`, "i").test(a));
  if (!anchors.length) return { exists: true, linked: false, follow: null, detail: "a page exists but no link to the site was found on it" };
  const rels = anchors.map((a) => (a.match(/rel=["']([^"']*)["']/i)?.[1] ?? "").toLowerCase());
  const follow = rels.some((r) => !/nofollow|sponsored|ugc/.test(r)) ? "follow" : rels.some((r) => /nofollow/.test(r)) ? "nofollow" : "sponsored or ugc";
  return { exists: true, linked: true, follow, detail: `links to the site (${follow})` };
}

export type PlacementRow = { id: string; platform: string; stage: Stage; listingUrl: string | null; note: string; createdAt: string };
const rowsOf = <T>(r: unknown) => r as unknown as T[];

export async function loadPipeline(businessId: string): Promise<PlacementRow[]> {
  const db = getDb();
  if (!db) return [];
  return rowsOf<{ id: string; source_name: string; status: string; target_url: string | null; relevance_note: string | null; created_at: string }>(await db.execute(sql`
    select id, source_name, status, target_url, relevance_note, created_at from backlink_opportunities where business_id = ${businessId}::uuid and opportunity_kind = 'directory' order by source_name`))
    .map((r) => ({ id: r.id, platform: r.source_name, stage: r.status as Stage, listingUrl: r.target_url, note: r.relevance_note ?? "", createdAt: new Date(r.created_at).toISOString() }));
}

/** One record per platform and site; existing records (whatever their stage) are never duplicated or moved backwards. */
export async function syncPipeline(businessId: string, siteName: string): Promise<number> {
  const db = getDb();
  const profile = PLACEMENT_PROFILES[siteName];
  if (!db || !profile) return 0;
  const have = new Set((await loadPipeline(businessId)).map((r) => r.platform));
  let created = 0;
  for (const key of profile.platforms) {
    const p = PLATFORMS.find((x) => x.key === key);
    if (!p || have.has(p.name)) continue;
    await db.execute(sql`insert into backlink_opportunities (business_id, source_name, source_type, opportunity_kind, evidence_url, target_url, relevance_note, status)
      values (${businessId}::uuid, ${p.name}, 'directory', 'directory', ${p.submitUrl}, ${p.listingUrl(profile.slug)}, ${p.rules}, ${p.fit === "wordpress_plugin" ? "not_eligible" : "needs_authorization"})`);
    created++;
  }
  return created;
}

/**
 * Checks every watched listing address (at most once a day). A verified link moves the record to LINK VERIFIED, whoever submitted it; a page without a link
 * is PUBLISHED; a verified link that disappears drops back to PUBLISHED or to waiting. Platforms that refuse automated reads keep their stage.
 */
export async function verifyPlacements(businessId: string, siteName: string, now = new Date()): Promise<{ checked: number; verified: number; unreadable: number }> {
  const db = getDb();
  const profile = PLACEMENT_PROFILES[siteName];
  const out = { checked: 0, verified: 0, unreadable: 0 };
  if (!db || !profile) return out;
  const [last] = rowsOf<{ at: string }>(await db.execute(sql`select created_at at from jobs where business_id = ${businessId}::uuid and type = 'placement_verify' order by created_at desc limit 1`));
  if (last && now.getTime() - new Date(last.at).getTime() < 20 * 3_600_000) return out;
  const results: Array<{ platform: string; url: string; detail: string; follow: string | null }> = [];
  for (const row of await loadPipeline(businessId)) {
    if (row.stage === "not_eligible" || !row.listingUrl || !isSafePublicUrl(row.listingUrl)) continue;
    const r = await safeFetchText(row.listingUrl, { timeoutMs: 9000, maxBytes: 700_000 });
    const c = readListing(r.ok ? r.status : null, r.ok ? r.body : "", profile.domain);
    results.push({ platform: row.platform, url: row.listingUrl, detail: c.detail, follow: c.follow });
    if (c.exists === null) { out.unreadable++; continue; }
    out.checked++;
    const next: Stage | null = c.linked ? "acquired" : c.exists && (row.stage === "submitted" || row.stage === "acquired") ? "published" : !c.exists && (row.stage === "acquired" || row.stage === "published") ? "submitted" : null;
    if (c.linked) out.verified++;
    if (next && next !== row.stage) await db.execute(sql`update backlink_opportunities set status = ${next}, relevance_note = ${`${row.note.split(" | Check ")[0]} | Check ${now.toISOString().slice(0, 10)}: ${c.detail}`} where id = ${row.id}::uuid`);
  }
  await db.execute(sql`insert into jobs (business_id, type, status, payload) values (${businessId}::uuid, 'placement_verify', 'completed', ${JSON.stringify({ ...out, results })}::jsonb)`);
  return out;
}

/** The owner (or the site's developer) reports a submission or a listing address; GravyBlock then verifies it itself. */
export async function recordSubmission(businessId: string, platformName: string, listingUrl: string | null): Promise<boolean> {
  const db = getDb();
  if (!db) return false;
  const r = rowsOf<{ id: string }>(await db.execute(sql`update backlink_opportunities set status = 'submitted', target_url = coalesce(${listingUrl}, target_url),
    relevance_note = coalesce(relevance_note, '') || ${` | Submitted (reported ${new Date().toISOString().slice(0, 10)})`} where business_id = ${businessId}::uuid and opportunity_kind = 'directory' and lower(source_name) = lower(${platformName}) and status <> 'acquired' returning id`));
  return r.length > 0;
}
