// One-time SEARCH GROWTH & INDEXING AUDIT to GrokBot (2026-12-04), built from the existing reports, recommendation queue and GrokBot delivery. Read only toward
// every site. Idempotent: each part has its own delivery key, so running it again never sends a part twice. Parts are spaced at least five minutes apart.
//   dryrun: tsx --env-file=.env scripts/ops/special-audit.ts dryrun <verification.jsonl> [outfile]
//   send:   tsx --env-file=.env scripts/ops/special-audit.ts send <verification.jsonl>
import { readFileSync, writeFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { getDb } from "../../src/lib/db";
import { listHouseAccounts } from "../../src/lib/house";
import { loadLatestReport } from "../../src/lib/search-intel";
import { containsSensitive, grokbotConfig, scrubPersonal, sendViaResend } from "../../src/lib/search-intel/grokbot";
import { measureSite, recordBaseline } from "../../src/lib/search-intel/followup";
import { buildPrompt, pickTop } from "../../src/lib/search-intel/prompt";
import { loadQueue, logRecommendationEvent, type RecRecord } from "../../src/lib/search-intel/recommendations";
import { packParts, PART_GAP_MS, PART_LIMIT_CHARS, relativize, siteBase } from "../../src/lib/search-intel/weekly-audit";

const KEY = "special:search-growth-2026-12-04";
const SUBJECT = "GRAVYBLOCK SPECIAL AUDIT — Search Growth & Indexing — 13 House Accounts";
const ORDER = ["Send Fable", "Mic Stage", "The Drink Place", "Drink Knird", "Boating Chicago", "Outbreak Threat", "HourLantern", "SeeStew", "Rental Noodle", "iScream Studio", "League Pour", "GravyBlock", "Venue Sprocket"];

/** Verified on 2026-12-04, beyond what the stored report holds. */
const NOTES: Record<string, string[]> = {
  "Outbreak Threat": ["Google last saw 7 disease and location pages as noindex (August to October crawls), one story as 404 and /locations/us/washington as a server error. All of these served 200 with 'index, follow' on 2026-12-04: do not change them; request indexing in Search Console and confirm no template still emits noindex for new pages.", "Search Console reports 280 warnings on the sitemap: open the Sitemaps report and fix what it lists."],
  "Mic Stage": ["9 open-mic pages Google last saw as noindex served 'index, follow' on 2026-12-04: request indexing after the robots fix; check which condition adds noindex to thin listings so it stays deliberate.", "Search Console reports 1,044 warnings on the sitemap: open the Sitemaps report and fix what it lists."],
  SeeStew: ["Search Console holds a sitemap last read on 2026-01-03 with 24 addresses; the live sitemap has 243. 65 of 210 inspected pages are unknown to Google, including /videos, /shorts, /faq, /newsletter and several /hubs pages. Owner or developer action: resubmit https://seestew.com/sitemap.xml in Search Console.", "/hubs/california and /hubs/pennsylvania were last seen by Google as noindex: confirm whether that is still intended."],
  "Rental Noodle": ["Search Console holds a sitemap last read on 2026-06-09 listing 5,387 addresses; the live sitemap has 218. 50 of 210 inspected pages are unknown to Google, mostly /landlord-tenant/<state> pages, /explore and a download. Owner or developer action: resubmit the live sitemap in Search Console and remove the old one; link the state pages from a landlord-tenant hub and related resources."],
  "Drink Knird": ["Owner or developer action: resubmit https://drinkknird.com/sitemap.xml in Search Console (the copy Google holds was last read 2025-10-22 with 18 addresses; 174 are live)."],
  "iScream Studio": ["Search Console holds a sitemap last read on 2026-07-04 with 31 addresses; the live sitemap has 85. 69 of 85 pages are unknown to Google, including /about/, /compare/, /website-review/ and the /games/ pages, although none is orphaned. Owner action: resubmit https://iscreamstudio.com/sitemap.xml in Search Console."],
  "League Pour": ["Owner or developer action: resubmit https://leaguepour.com/sitemap.xml in Search Console."],
  "Boating Chicago": ["22 of 210 inspected pages are not indexed, mostly new /tools pages (anchor scope, conversions, towing, battery) and /storage: link each from the tools hub and related guides with descriptive text. /weather/embed has no internal link; if it is only an embed, keep it out of the sitemap."],
  "The Drink Place": ["Query-level data covers only 4% of impressions, so query findings are weak; index coverage is the binding problem."],
  GravyBlock: ["8 of 101 pages are not indexed (support, privacy, one comparison, three guides, one industry page): the 2026-12-03 changes added contextual links; recheck before changing content."],
  "Venue Sprocket": ["51 of 52 pages are indexed; only /integrations is waiting. Growth here depends on ranking and demand, not indexing."],
  HourLantern: ["Search Console was connected on 2026-12-04 (verified owner). No query or page data has been returned yet: report it as not yet available, not as zero demand."],
};

type Verif = { site: string; property: string | null; permission?: string; latestDay?: string | null; total28?: { clicks: number; impressions: number } | string; queryRows?: number | string; queryImpressionShare?: number | null; sitemaps?: string[] | string; sitemapPages: number; index: { indexed: number; inspected: number; gaps: number; byState: Record<string, number> } };

const rowsOf = <T>(r: unknown) => r as unknown as T[];
const clean = (s: string) => s.replace(/�/g, "'");

async function main() {
  const [mode, file, outFile] = process.argv.slice(2);
  const db = getDb()!;
  const verif = new Map(readFileSync(file!, "utf8").split("\n").filter((l) => l.startsWith("SITE ")).map((l) => JSON.parse(l.slice(5)) as Verif).map((v) => [v.site, v]));
  const houses = await listHouseAccounts();
  const ordered = [...ORDER.map((n) => houses.find((h) => h.name === n)).filter((h): h is NonNullable<typeof h> => !!h), ...houses.filter((h) => !ORDER.includes(h.name))];
  const blocks: string[] = [];
  const names: string[] = [];
  const included: RecRecord[] = [];
  const rows: string[] = [];
  const indexNowLines: string[] = [];
  let handoffs = 0;

  for (const h of ordered) {
    const report = await loadLatestReport(h.id);
    if (!report) throw new Error(`no report for ${h.name}`);
    const d = report.data;
    const v = verif.get(h.name);
    if (!v) throw new Error(`no verification data for ${h.name}`);
    const queue = await loadQueue(h.id);
    const open = queue.filter((r) => ["new", "opened", "in_progress"].includes(r.status) && r.lastReportWeek === report.weekEnding);
    const fixes = open.filter((r) => r.kind === "technical_fix" || r.kind === "growth_plan").sort((a, b) => b.priority - a.priority);
    const others = pickTop(open.filter((r) => !fixes.includes(r)), h.name === "Send Fable" ? 2 : 3);
    const items = [...fixes, ...others];
    included.push(...items);
    const [sentRows, inSubmit] = await Promise.all([
      db.execute(sql`select recommendation_id id, min(sent_at) at from grokbot_deliveries where business_id = ${h.id}::uuid and status = 'sent' and recommendation_id is not null group by 1`),
      db.execute(sql`select created_at at, status, payload->>'count' n from jobs where business_id = ${h.id}::uuid and type = 'indexnow_submit' and status = 'completed' order by created_at desc limit 1`),
    ]);
    const sent = new Map(rowsOf<{ id: string; at: string }>(sentRows).map((r) => [r.id, new Date(r.at).toISOString().slice(0, 10)]));
    const sub = rowsOf<{ at: string; n: string }>(inSubmit)[0];
    const keyFix = items.find((r) => r.issue.includes("indexnow-key"));
    const inLine = h.name === "GravyBlock" ? "running daily with its own key" : sub ? `key valid; ${sub.n} URLs accepted ${new Date(sub.at).toISOString().slice(0, 10)}; changed pages are sent daily` : keyFix ? `BLOCKED: no key file at the site root; instructions in [${keyFix.ref}]` : "key configured; nothing new to send yet";
    indexNowLines.push(`- ${h.name}: ${inLine}`);

    const m = await measureSite(h.id);
    rows.push(`- ${h.name}: clicks ${m.clicks28 ?? "unavailable"}, impressions ${m.impressions28 ?? "unavailable"}, position ${m.position28 ?? "unavailable"}, indexed ${m.indexed ?? "unavailable"}/${m.inspected ?? "unavailable"} inspected`);

    const L: string[] = [];
    L.push(`SEARCH CONSOLE (verified 2026-12-04)`);
    L.push(`- Property ${v.property ?? "NOT CONNECTED"} (${v.permission ?? "n/a"}); newest daily data ${v.latestDay ?? "none returned yet"}.`);
    if (d.w28 && v.latestDay) L.push(`- 28 days ${d.w28.cur.start} to ${d.w28.cur.end}: ${d.w28.cur.clicks} clicks (before ${d.w28.prev.clicks}), ${d.w28.cur.impressions} impressions (before ${d.w28.prev.impressions}), position ${d.w28.cur.position ?? "n/a"} (before ${d.w28.prev.position ?? "n/a"}).`);
    else L.push("- Query and page performance: not yet available (this is not a zero).");
    if (v.latestDay) L.push(`- Query detail: ${v.queryRows} queries returned, covering ${v.queryImpressionShare ?? "?"}% of impressions (Google withholds rare queries).`);
    L.push(`- Index (URL Inspection): ${v.index.indexed} of ${v.index.inspected} inspected pages indexed, ${v.sitemapPages} in the live sitemap${v.index.inspected < v.sitemapPages ? " (the rest are checked in daily batches and are unknown until then)" : ""}. States: ${Object.entries(v.index.byState).map(([k, n]) => `${clean(k)} ${n}`).join("; ")}.`);
    L.push(`- Sitemaps Google holds: ${Array.isArray(v.sitemaps) ? v.sitemaps.join("; ") || "none submitted" : v.sitemaps ?? "unavailable"}.`);
    L.push(`- IndexNow (Bing and others, not Google): ${inLine}.`);
    for (const n of NOTES[h.name] ?? []) L.push(`- ${n}`);
    const comps = d.deep?.competitorFilter.kept.map((k) => k.replace(/ \(.*$/, "")) ?? [];
    L.push("", "COMPETITORS AND MISSING DEMAND (public pages and autocomplete; not rankings or volumes)");
    L.push(`- Relevant competitors: ${comps.join(", ") || "none confirmed"}.`);
    const missing = d.deep?.demand.uncaptured.slice(0, 3) ?? [];
    if (missing.length) L.push(`- Searches with no visibility yet: ${missing.map((g) => `"${g.label}"${g.existingPage ? ` (closest page ${new URL(g.existingPage.url).pathname})` : ""}`).join(", ")}.`);
    if (d.deep?.partners?.length) L.push(`- Earned-link or listing prospects (owner approval needed; no cold outreach): ${d.deep.partners.slice(0, 3).map((p) => `${p.name} ${p.url}`).join("; ")}.`);
    L.push("", `TRACKED ITEMS IN THE INSTRUCTION (${items.length}, most important first; IDs are permanent, an item already delivered is the same request)`);
    for (const r of items) L.push(`- [${r.ref}] ${r.title}${sent.get(r.id) ? ` (already sent to you ${sent.get(r.id)})` : r.firstSeenAt.toISOString().slice(0, 10) < "2026-12-04" ? ` (tracked since ${r.firstSeenAt.toISOString().slice(0, 10)})` : " (new)"}`);
    if (items.length) handoffs++;
    const done = queue.filter((r) => r.status === "verified" || r.status === "completed").map((r) => `[${r.ref}] ${r.title}`);
    L.push("", "=================== DEVELOPMENT INSTRUCTION (paste to this site's developer; copy everything between the lines) ===================");
    L.push(buildPrompt(d, items.map((r) => ({ ...r.improvement, ref: r.ref, priority: r.priority })), done));
    L.push("=================== END OF INSTRUCTION ===================");

    const base = siteBase(h.website);
    const title = h.name === "Send Fable" ? "A. SENDFABLE, EMERGENCY PRIORITY" : `C/D. ${h.name}`;
    // the instruction keeps full addresses so it can be pasted on its own; only the notes around it use paths
    const at = L.findIndex((l) => l.startsWith("=================== DEVELOPMENT INSTRUCTION"));
    const notes = L.slice(0, at).join("\n");
    const instruction = L.slice(at).join("\n");
    blocks.push(`\n\n######## ${title} (${h.website}) ########\n${base ? `Paths in the notes are on ${base}\n` : ""}\n${base ? relativize(notes, base) : notes}\n${instruction}`);
    names.push(h.name);
  }

  const head = [
    "GRAVYBLOCK SPECIAL AUDIT — SEARCH GROWTH & INDEXING — 13 HOUSE ACCOUNTS (one-time, 2026-12-04; separate from the Friday audit)",
    "Route each section to that website's own developer. GravyBlock never edits these sites; it checks the live pages itself and marks an item done only when its concrete check passes. A live repair is not a ranking result.",
    "",
    "MOST IMPORTANT, ACROSS THE PORTFOLIO",
    "1. SendFable: sprint 2 below.",
    "2. Mic Stage: robots.txt is blocking its public venue and artist pages.",
    "3. The Drink Place: almost nothing is indexed and 47 pages are orphaned.",
    "4. Stale sitemaps in Search Console (Drink Knird, SeeStew, Rental Noodle, iScream Studio, League Pour): resubmit them. This needs someone with Search Console access; GravyBlock's access is read only.",
    "",
    "B. INDEXNOW (Bing, Yandex, Seznam, Naver. NOT a Google submission method; acceptance does not guarantee indexing)",
    ...indexNowLines.sort(),
    "",
    "E. PRESERVE: each instruction lists the pages that earn clicks today and the rules. Keep URLs, canonicals, structured data, signup, booking and checkout paths, and each site's own indexing safeguards.",
    "F. VERIFY IN PRODUCTION: each instruction ends with acceptance tests and production verification; report the commit SHA, changed URLs and their title, robots, canonical and status.",
    "G. MEASUREMENT: baseline below; GravyBlock re-measures 7, 28 and 90 days after this audit and reports changes without claiming cause.",
    ...rows,
  ].join("\n");

  const parts = packParts([head, ...blocks], PART_LIMIT_CHARS);
  const labels = ["summary", ...names];
  const texts = parts.map((p, n) => scrubPersonal(`GRAVYBLOCK SPECIAL AUDIT, PART ${n + 1} OF ${parts.length}: ${p.map((i) => labels[i]).join(", ")}\n\n${p.map((i) => [head, ...blocks][i]).join("")}\n`));
  const placed = parts.flat().sort((a, b) => a - b);
  const complete = placed.length === blocks.length + 1 && placed.every((x, i) => x === i) && ordered.length === 13 && blocks.every((b) => b.includes("DEVELOPMENT INSTRUCTION"));
  console.log(`sites ${ordered.length}, handoffs ${handoffs}, tracked items ${included.length}, parts ${parts.length}, complete ${complete}`);
  texts.forEach((t, n) => console.log(`  part ${n + 1}: ${t.length} chars: ${parts[n]!.map((i) => labels[i]).join(", ")}${containsSensitive(t) ? " !! SENSITIVE" : ""}`));
  if (mode !== "send") {
    if (outFile) writeFileSync(outFile, texts.join("\n\n=================== NEXT PART ===================\n\n"));
    return;
  }
  if (!complete || texts.some((t) => containsSensitive(t))) throw new Error("refusing to send: incomplete or sensitive content");
  const cfg = grokbotConfig();
  if (cfg.paused) throw new Error("GrokBot delivery is paused");
  let sentCount = 0;
  for (let n = 0; n < texts.length; n++) {
    const key = `${KEY}:part:${n + 1}`;
    const subject = `${SUBJECT} (Part ${n + 1} of ${texts.length})`;
    const [have] = rowsOf<{ status: string }>(await db.execute(sql`select status from grokbot_deliveries where idempotency_key = ${key}`));
    if (have?.status === "sent") { console.log(`part ${n + 1} already sent`); sentCount++; continue; }
    await db.execute(sql`insert into grokbot_deliveries (occurrence, idempotency_key, kind, status, subject) values (1, ${key}, 'special_audit', 'sending', ${subject}) on conflict (idempotency_key) do update set status = 'sending', attempts = grokbot_deliveries.attempts + 1, updated_at = now()`);
    const r = await sendViaResend({ to: cfg.to, from: cfg.from, subject, text: texts[n]!, html: "", idempotencyKey: key });
    if (!r.ok) {
      await db.execute(sql`update grokbot_deliveries set status = 'failed', last_error = ${r.error ?? "send failed"}, updated_at = now() where idempotency_key = ${key}`);
      throw new Error(`part ${n + 1} failed: ${r.error}`);
    }
    await db.execute(sql`update grokbot_deliveries set status = 'sent', sent_at = now(), resend_email_id = ${r.id ?? null}, last_error = null, updated_at = now() where idempotency_key = ${key}`);
    console.log(new Date().toISOString(), `part ${n + 1} sent, id ${r.id}`);
    sentCount++;
    if (n + 1 < texts.length) await new Promise((res) => setTimeout(res, PART_GAP_MS + 5_000));
  }
  for (const rec of included) {
    await db.execute(sql`update search_recommendations set copied_at = coalesce(copied_at, now()), copy_count = copy_count + 1 where id = ${rec.id}::uuid`);
    await logRecommendationEvent(rec.id, rec.businessId, "sent_to_grokbot", { note: "included in the one-time special search growth and indexing audit of 2026-12-04; workflow status unchanged" });
  }
  await recordBaseline("special-audit-2026-12-04");
  await db.execute(sql`insert into jobs (type, status, payload) values ('search_intel_baseline_complete', 'completed', ${JSON.stringify({ note: "delivered in the special audit of 2026-12-04; only later occurrences are emailed individually" })}::jsonb)`);
  console.log(`SPECIAL AUDIT SENT: ${sentCount} of ${texts.length} parts to GrokBot`);
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => setTimeout(() => process.exit(), 500));
