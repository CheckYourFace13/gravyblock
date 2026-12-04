/**
 * The growth playbook for one site: what already brings visitors, what to lean into, protect, fix, build and stop, and a ranked short list of actions with a
 * complete hand-off for each. Everything comes from stored Search Console rows, public pages GravyBlock read, autocomplete (what people type, never how many),
 * the site profile and the record of earlier work. Deterministic, no model calls. Actions are existing records: ranking never creates or re-sends a request.
 */
import { onTopic } from "./deep";
import { passRule } from "./lifecycle";
import { isReaderQuestion } from "./research";
import { profileFor, derivedProfile, type SiteProfile } from "./profiles";
import { normalizeUrl, targetQueriesOf } from "./recommendation-model";
import type { RecRecord } from "./recommendations";
import { underClicked, type SearchRow, type SearchTables } from "./tables";
import type { Improvement, SiteIntel } from "./types";

type Rec = Pick<RecRecord, "id" | "ref" | "status" | "title" | "improvement" | "priority" | "outcome" | "verifiedAt">;

const pathOf = (u: string) => {
  try {
    const p = new URL(u);
    return p.pathname + p.search;
  } catch {
    return u;
  }
};
const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
const ctr = (r: { clicks: number; impressions: number }) => (r.impressions ? pct(r.clicks / r.impressions) : "n/a");
const pos = (n: number | null) => (n === null ? "n/a" : n.toFixed(1));
export const confidenceFor = (impressions: number): "high" | "medium" | "low" => (impressions >= 200 ? "high" : impressions >= 50 ? "medium" : "low");

const profileOf = (intel: SiteIntel): SiteProfile | null => profileFor(intel.site.name) ?? derivedProfile(intel.deep?.profile?.what);

/** Whether a search is one this site should want: right topic, not another audience's. Brand searches count. */
export function relevant(query: string, siteName: string, p: SiteProfile | null): boolean {
  if (!p) return true;
  if (p.offAudience?.test(query)) return false;
  const brand = siteName.toLowerCase().replace(/\s+/g, "");
  if (query.toLowerCase().replace(/\s+/g, "").includes(brand)) return true;
  return onTopic(query, p.topicWords);
}

/* ───────────── what already brings visitors ───────────── */

function qLine(r: SearchRow, t: SearchTables): string {
  const w7 = r.w7 ? `; 7d ${r.w7.clicks} clicks / ${r.w7.impressions} impr (before ${r.w7.prevClicks} / ${r.w7.prevImpressions})` : "";
  const w90 = r.w90 && t.valid90 ? `; 90d ${r.w90.clicks} / ${r.w90.impressions} (before ${r.w90.prevClicks} / ${r.w90.prevImpressions})` : "";
  return `"${r.key}"${r.page ? ` -> ${pathOf(r.page)}` : ""}: 28d ${r.clicks} clicks / ${r.impressions} impr (before ${r.prevClicks} / ${r.prevImpressions}), CTR ${ctr(r)}, position ${pos(r.position)}${r.prevPosition !== null ? ` (was ${pos(r.prevPosition)})` : ""}${w7}${w90} [confidence ${confidenceFor(r.impressions)}]`;
}

function pLine(r: SearchRow, t: SearchTables): string {
  const w7 = r.w7 ? `; 7d ${r.w7.clicks} clicks (before ${r.w7.prevClicks})` : "";
  const w90 = r.w90 && t.valid90 ? `; 90d ${r.w90.clicks} clicks / ${r.w90.impressions} impr (before ${r.w90.prevClicks} / ${r.w90.prevImpressions})` : "";
  const q = (r.queries ?? []).slice(0, 2).map((x) => `"${x.query}" ${x.clicks} clicks / ${x.impressions} impr at ${x.position}`).join("; ");
  return `${pathOf(r.key)}: 28d ${r.clicks} clicks / ${r.impressions} impr (before ${r.prevClicks} / ${r.prevImpressions}), CTR ${ctr(r)}, position ${pos(r.position)}${w7}${w90}${q ? `. Searches: ${q}` : ". Google returns no query rows for it"}`;
}

const delta = (r: SearchRow) => (r.clicks - r.prevClicks) * 1000 + (r.impressions - r.prevImpressions);
const moved = (rows: SearchRow[], up: boolean) => rows.filter((r) => Math.max(r.impressions, r.prevImpressions) >= 10 && (up ? delta(r) > 0 : delta(r) < 0)).sort((a, b) => (up ? delta(b) - delta(a) : delta(a) - delta(b)));

export function visitorLines(intel: SiteIntel): string[] {
  const t = intel.deep?.tables;
  if (!t) return ["- Detailed query and page tables were not collected for this report (it predates them, or Search Console is not connected). Treat as unavailable, not zero."];
  const w = t.windows;
  const L = [`Windows: 28d ${w.d28.start} to ${w.d28.end}; 7d ${w.d7.start} to ${w.d7.end}; ${t.valid90 ? `90d ${w.d90.start} to ${w.d90.end}` : "90-day comparison not valid yet (history too short)"}. Each "before" is the equal window just earlier. Query rows are only what Google does not withhold.`];
  const list = <T>(title: string, rows: T[], f: (r: T) => string, none: string) => {
    L.push(title);
    if (!rows.length) L.push(`  - ${none}`);
    else rows.forEach((r) => L.push(`  - ${f(r)}`));
  };
  const clicked = t.queries.filter((r) => r.clicks > 0).sort((a, b) => b.clicks - a.clicks).slice(0, 6);
  list("TOP QUERIES BY CLICKS", clicked, (r) => qLine(r, t), "No query Google returned earned a click in 28 days.");
  list("TOP PAGES BY CLICKS", t.pages.filter((r) => r.clicks > 0).sort((a, b) => b.clicks - a.clicks).slice(0, 6), (r) => pLine(r, t), "No page earned a Google click in 28 days.");
  const seen = new Set(clicked.map((r) => r.key));
  list("HIGHEST-IMPRESSION SEARCHES NOT ALREADY LISTED, WITH LANDING PAGE", t.queries.filter((r) => !seen.has(r.key) && r.impressions > 0).sort((a, b) => b.impressions - a.impressions).slice(0, 5), (r) => qLine(r, t), "none");
  list("PAGE-ONE OPENINGS (positions 3 to 10)", t.strikeOne.slice(0, 5), (r) => `"${r.key}" -> ${pathOf(r.page!)}: position ${pos(r.position)}, ${r.impressions} impr, ${r.clicks} clicks`, "no query with 10+ impressions in this band");
  list("PAGE-TWO OPENINGS (positions 11 to 20)", t.strikeTwo.slice(0, 5), (r) => `"${r.key}" -> ${pathOf(r.page!)}: position ${pos(r.position)}, ${r.impressions} impr, ${r.clicks} clicks`, "no query with 10+ impressions in this band");
  const short = (r: SearchRow, isPage: boolean) => `${isPage ? pathOf(r.key) : `"${r.key}"`} ${r.prevClicks} to ${r.clicks} clicks, ${r.prevImpressions} to ${r.impressions} impr`;
  for (const [label, rows, isPage] of [["QUERIES", t.queries, false], ["PAGES", t.pages, true]] as const) {
    L.push(`${label} GAINING (28d): ${moved(rows, true).slice(0, 4).map((r) => short(r, isPage)).join("; ") || "none"}`);
    L.push(`${label} LOSING (28d): ${moved(rows, false).slice(0, 4).map((r) => short(r, isPage)).join("; ") || "none"}`);
  }
  if (t.valid90) {
    const d = (r: SearchRow) => (r.w90 ? (r.w90.clicks - r.w90.prevClicks) * 1000 + r.w90.impressions - r.w90.prevImpressions : 0);
    const s = (r: SearchRow) => `${pathOf(r.key)} ${r.w90!.prevClicks} to ${r.w90!.clicks} clicks, ${r.w90!.prevImpressions} to ${r.w90!.impressions} impr`;
    const have = t.pages.filter((r) => r.w90);
    L.push(`PAGES OVER 90 DAYS: gaining ${have.filter((r) => d(r) > 0).sort((a, b) => d(b) - d(a)).slice(0, 3).map(s).join("; ") || "none"}. Losing ${have.filter((r) => d(r) < 0).sort((a, b) => d(a) - d(b)).slice(0, 3).map(s).join("; ") || "none"}.`);
  }
  const low = underClicked(t).slice(0, 4);
  list("SHOWN OFTEN, CLICKED LITTLE (with ranking context)", low, (r) => `"${r.key}" -> ${r.page ? pathOf(r.page) : "?"}: position ${pos(r.position)}, ${r.impressions} impr, CTR ${ctr(r)} (about ${pct(r.usual)} is usual there; ${r.caveat})`, "none with 50+ impressions");
  const can = intel.deep?.cannibal ?? [];
  if (can.length) list("SEARCHES SPLIT ACROSS COMPETING PAGES (possible cannibalisation)", can.slice(0, 3), (c) => `"${c.query}" ${c.impressions} impr: ${c.pages.map((p) => `${pathOf(p.page)} (${p.impressions} impr at ${p.position.toFixed(1)})`).join(" vs ")}`, "none");
  const c = intel.deep?.conversions;
  if (c) {
    L.push(`CONVERSIONS FROM SEARCH VISITS (this site's own events since ${c.since}; landing-page level, no query link exists): ${c.sessions} recorded sessions arrived from a search engine.${c.sessions < 30 ? " Sample too small to rank pages by conversion rate." : ""}`);
    for (const l of c.landings.slice(0, 5)) L.push(`  - ${l.path}: ${l.sessions} sessions, ${l.scans} completed a scan, ${l.checkouts} started checkout, ${l.paid} paid`);
  } else L.push(`CONVERSIONS: not available to GravyBlock for this site (not zero). Search Console does not connect searches to ${intel.deep?.profile?.conversions.join(" or ") ?? "sign-ups"}.`);
  return L;
}

/* ───────────── five decisions ───────────── */

export type Decision = { what: string; why: string };
export type Strategy = { lean: Decision[]; protect: Decision[]; fix: Decision[]; build: Decision[]; stop: Decision[] };

const OPEN = ["new", "opened", "in_progress"];

export function strategyFor(intel: SiteIntel, queue: Rec[]): Strategy {
  const t = intel.deep?.tables;
  const deep = intel.deep;
  const p = profileOf(intel);
  const rel = (q: string) => relevant(q, intel.site.name, p);
  const s: Strategy = { lean: [], protect: [], fix: [], build: [], stop: [] };
  const refFor = (url: string, query?: string) => {
    const r = queue.find((x) => OPEN.includes(x.status) && (x.improvement.urls.some((u) => normalizeUrl(u) === normalizeUrl(url)) || (query && targetQueriesOf(x.improvement).some((q) => q.toLowerCase() === query.toLowerCase()))));
    return r ? ` Tracked as [${r.ref}].` : "";
  };
  if (t) {
    for (const r of t.pages.filter((x) => x.clicks >= 3 && (x.clicks > x.prevClicks || x.impressions >= x.prevImpressions * 1.3)).sort((a, b) => b.clicks - a.clicks).slice(0, 2))
    {
      const fading = r.w7 && r.w7.prevClicks >= 5 && r.w7.clicks < r.w7.prevClicks * 0.5;
      s.lean.push({
        what: `${fading ? "Use while it lasts" : "Expand and promote"} ${pathOf(r.key)}: ${r.prevClicks} to ${r.clicks} clicks, ${r.prevImpressions} to ${r.impressions} impressions (28d)${fading ? `, but the latest 7 days fell to ${r.w7!.clicks} clicks from ${r.w7!.prevClicks}` : ""}.`,
        why: `${fading ? "Google data: a seasonal or news peak that is passing. Keep the page intact and link from it to what is next in season instead of investing in more of the same now." : "Google data: it already earns visits and its demand is growing; improving what works is the surest source of more."}${refFor(r.key)}`,
      });
    }
    for (const r of t.pages.filter((x) => x.clicks < 3 && x.impressions >= 50 && x.impressions >= Math.max(1, x.prevImpressions) * 3 && x.position !== null && x.position <= 35).sort((a, b) => b.impressions - a.impressions).slice(0, 2))
      s.lean.push({ what: `Rising page ${pathOf(r.key)}: ${r.prevImpressions} to ${r.impressions} impressions, ${r.clicks} clicks, position ${pos(r.position)} (28d).`, why: `Google data (confidence ${confidenceFor(r.impressions)}): Google has started showing it much more; make it the best answer and link to it while that lasts.${refFor(r.key)}` });
    for (const r of t.strikeOne.filter((x) => rel(x.key) && x.impressions >= 20).slice(0, 2))
      s.lean.push({ what: `"${r.key}" at position ${pos(r.position)} (${r.impressions} impressions, ${r.clicks} clicks) on ${pathOf(r.page!)}.`, why: `Google data (confidence ${confidenceFor(r.impressions)}): already on page one for a relevant search, so a better answer on this page can win visits without a new page.${refFor(r.page!, r.key)}` });
    for (const r of moved(t.queries, true).filter((x) => rel(x.key) && x.page && x.position !== null && x.position > 10.5 && x.position <= 40 && x.impressions >= 20).slice(0, 2))
      s.lean.push({ what: `Rising search "${r.key}": ${r.prevImpressions} to ${r.impressions} impressions, position ${pos(r.position)}, on ${pathOf(r.page!)}.`, why: `Google data: relevant demand Google is increasingly testing the site for; depth and internal links on this page are the lever.${refFor(r.page!, r.key)}` });
    for (const x of (deep?.surfaces ?? []).filter((y) => y.key !== "web" && y.impressions >= 100 && y.impressions > y.impressionsPrev * 1.2).slice(0, 1))
      s.lean.push({ what: `${x.key} results: ${x.impressionsPrev} to ${x.impressions} impressions, ${x.clicksPrev} to ${x.clicks} clicks.`, why: "Google data: a growing surface beyond ordinary web results." });

    for (const r of t.pages.filter((x) => x.clicks >= 2).sort((a, b) => b.clicks - a.clicks).slice(0, 4))
      s.protect.push({ what: `${pathOf(r.key)} (${r.clicks} clicks, ${r.impressions} impressions, position ${pos(r.position)}).`, why: "Google data: it brings visitors now. Keep its URL, canonical, main content, structured data and next step; no redirect, noindex or rewrite." });
    for (const r of t.queries.filter((x) => x.clicks >= 2 && x.position !== null && x.position <= 3.5).sort((a, b) => b.clicks - a.clicks).slice(0, 2))
      s.protect.push({ what: `"${r.key}" at position ${pos(r.position)} (${r.clicks} clicks) on ${r.page ? pathOf(r.page) : "?"}.`, why: "Google data: a winning search; do not retarget this page to other words." });
  }
  if (t && s.protect.length < 3)
    for (const r of t.pages.filter((x) => x.clicks < 2 && x.impressions >= 40 && x.position !== null && x.position <= 10).sort((a, b) => b.impressions - a.impressions).slice(0, 3))
      s.protect.push({ what: `Page-one visibility of ${pathOf(r.key)} (position ${pos(r.position)}, ${r.impressions} impressions, ${r.clicks} clicks).`, why: "Google data: it has few or no clicks yet but ranks where clicks can come. Keep its URL, canonical and subject; change wording only as a tracked request says." });
  for (const c of deep?.conversions?.landings.filter((l) => l.scans + l.checkouts + l.paid > 0).slice(0, 3) ?? [])
    s.protect.push({ what: `Conversion path from ${c.path} (${c.scans} scans, ${c.checkouts} checkouts from search visits).`, why: "First-party events: search visitors convert here." });
  if (p) s.protect.push({ what: `The visitor's next step: ${p.conversions.join("; ")}.`, why: "Site profile: this is what a visit is for; every change must leave it working." });
  const verified = queue.filter((r) => r.status === "verified").sort((a, b) => (b.verifiedAt?.getTime() ?? 0) - (a.verifiedAt?.getTime() ?? 0)).slice(0, 3);
  if (verified.length) s.protect.push({ what: `Verified earlier work: ${verified.map((r) => `[${r.ref}]`).join(", ")}.`, why: "Record: confirmed live and still being measured; do not redo or undo it." });

  for (const r of queue.filter((x) => OPEN.includes(x.status) && ["technical_fix", "indexing", "index_gap", "template_loss", "cannibalization", "declining"].includes(x.improvement.kind)).sort((a, b) => b.priority - a.priority).slice(0, 3))
    s.fix.push({ what: `[${r.ref}] ${r.title}`, why: `Open tracked problem: ${(r.improvement.why ?? r.improvement.evidence[0] ?? "see the request").replace(/\s+/g, " ").slice(0, 220)}` });
  const deliberate = new Set((deep?.lossChecks ?? []).filter((x) => !x.indexable || normalizeUrl(x.finalUrl) !== normalizeUrl(x.url)).map((x) => normalizeUrl(x.url)));
  // a drop whose investigation was already retired is not raised again; far-back impressions without clicks are not worth recovering
  const tracked = new Set(queue.filter((r) => OPEN.includes(r.status)).flatMap((r) => r.improvement.urls.map(normalizeUrl)));
  const retired = new Set(queue.filter((r) => r.status === "dismissed" && /drop/i.test(r.title)).flatMap((r) => r.improvement.urls.map(normalizeUrl)).filter((u) => !tracked.has(u)));
  const worth = (x: SearchRow) => x.prevClicks - x.clicks >= 3 || (x.prevImpressions >= 50 && x.impressions <= x.prevImpressions * 0.5 && x.prevPosition !== null && x.prevPosition <= 20);
  if (t) for (const r of moved(t.pages, false).filter((x) => !deliberate.has(normalizeUrl(x.key)) && !retired.has(normalizeUrl(x.key)) && worth(x)).slice(0, 3))
    s.fix.push({ what: `Recover ${pathOf(r.key)}: ${r.prevClicks} to ${r.clicks} clicks, ${r.prevImpressions} to ${r.impressions} impressions, position ${pos(r.prevPosition)} to ${pos(r.position)}.`, why: `Google data: an existing page losing visibility. Check season, index state and recent changes before editing.${refFor(r.key)}` });
  const cov = deep?.indexCoverage;
  if (cov && cov.notIndexed.length) {
    const valuable = cov.notIndexed.filter((x) => p?.valuableSections.some((v) => v !== "/" && pathOf(x.url).startsWith(v)));
    s.fix.push({ what: `${cov.notIndexed.length} of ${cov.inspected} inspected sitemap pages are not indexed${valuable.length ? `, ${valuable.length} in sections that carry the business (${valuable.slice(0, 4).map((x) => `${pathOf(x.url)}: ${x.state}`).join("; ")})` : `, for example ${cov.notIndexed.slice(0, 3).map((x) => `${pathOf(x.url)}: ${x.state}`).join("; ")}`}.`, why: "Google URL Inspection: a page that is not indexed cannot bring any search visitor." });
  }

  const pagesNamed = new Set<string>();
  const once = (u: string | undefined) => !u || (!pagesNamed.has(u) && Boolean(pagesNamed.add(u)));
  for (const g of (deep?.demand.uncaptured ?? []).filter((x) => (x.strength?.score ?? 0) >= 1.5 && rel(x.queries[0] ?? x.label) && once(x.existingPage?.url)).slice(0, 3)) {
    const ex = g.existingPage;
    s.build.push({ what: ex ? `${ex.covers ? "Make findable" : "Expand"} ${pathOf(ex.url)} for "${g.label}"${g.queries.length > 1 ? ` (also "${g.queries[1]}")` : ""}.` : `New resource for "${g.label}"${g.queries.length > 1 ? ` (also "${g.queries[1]}")` : ""}.`, why: `INFERRED demand (autocomplete shows people type it, not how often; the site has no Google visibility for it)${g.competitorPages[0] ? `; a competitor publishes ${g.competitorPages[0].url}` : ""}. ${p?.demandHint ?? ""}`.trim() });
  }
  // only headings that are a reader's question: other competitor headings are too often page furniture to recommend
  const asked = (i: { theyCover: string[] }) => i.theyCover.map((x) => x.replace(/ \(https?:[^)]+\)$/, "")).filter(isReaderQuestion);
  for (const i of (deep?.intents ?? []).filter((x) => asked(x).length && rel(x.label)).slice(0, 1))
    s.build.push({ what: `Answer what competing pages cover for "${i.label}": ${asked(i).slice(0, 2).join("; ")}.`, why: `COMPETITOR PAGES observed ${i.observedAt.slice(0, 10)}${i.competitorPages[0] ? ` (${i.competitorPages[0].url})` : ""}; this is topic coverage, not evidence of their rankings or traffic.` });
  const ahead = deep?.seasonalAhead?.queries.filter((q) => rel(q.query)).slice(0, 2) ?? [];
  if (ahead.length) s.build.push({ what: `Prepare for ${ahead.map((q) => `"${q.query}" (${q.impressionsLastYear} impressions in the same weeks last year, ${pathOf(q.page)})`).join(", ")}.`, why: "Google data from a year ago: seasonal demand arriving in the next 8 weeks." });

  if (t) {
    // only searches the site profile positively rules out; a search merely missing from the topic word list is not evidence it is unwanted
    const off = t.queries.filter((r) => r.impressions >= 10 && p?.offAudience?.test(r.key)).sort((a, b) => b.impressions - a.impressions).slice(0, 4);
    if (off.length) s.stop.push({ what: `Do not target ${off.map((r) => `"${r.key}" (${r.impressions} impr)`).join(", ")}.`, why: "Site profile: these use the right words but come from a different audience." });
    const far = t.queries.filter((r) => rel(r.key) && r.impressions >= 30 && r.clicks === 0 && r.position !== null && r.position > 40).sort((a, b) => b.impressions - a.impressions).slice(0, 3);
    if (far.length) s.stop.push({ what: `No title or wording tweaks for ${far.map((r) => `"${r.key}" (${r.impressions} impr at ${pos(r.position)})`).join(", ")}.`, why: "Google data: this far back a small edit earns nothing. Only substantial, distinct content and links could, over months." });
  }
  if (deliberate.size) s.stop.push({ what: `Do not try to recover ${[...deliberate].slice(0, 3).map(pathOf).join(", ")}.`, why: "Live check: now redirected, noindexed or canonicalised elsewhere, so the loss is deliberate." });
  if (cov) {
    const sections = new Map<string, number>();
    for (const x of cov.notIndexed.filter((y) => /currently not indexed/i.test(y.state))) {
      const sec = `/${pathOf(x.url).split("/")[1] ?? ""}`;
      sections.set(sec, (sections.get(sec) ?? 0) + 1);
    }
    const heavy = [...sections.entries()].filter(([, n]) => n >= 8).sort((a, b) => b[1] - a[1]).slice(0, 2);
    if (heavy.length) s.stop.push({ what: `Add no more pages of the same pattern under ${heavy.map(([k, n]) => `${k} (${n} found or crawled but not indexed)`).join(", ")}.`, why: "Google URL Inspection: existing pages there are not being accepted; more of them is thin or duplicate work until these improve." });
  }
  const flat = queue.filter((r) => r.outcome && ["no_measurable_change", "declined", "no_change", "worse"].includes(r.outcome.verdict)).slice(0, 2);
  if (flat.length) s.stop.push({ what: `Do not repeat the approach of ${flat.map((r) => `[${r.ref}] (${r.outcome!.verdict.replace(/_/g, " ")})`).join(", ")}.`, why: "Record: measured after going live and did not help." });
  const live = new Set(queue.filter((r) => OPEN.includes(r.status)).flatMap((r) => r.improvement.urls.map(normalizeUrl)));
  const dropped = queue.filter((r) => r.status === "dismissed" && !r.improvement.urls.some((u) => live.has(normalizeUrl(u)))).slice(0, 3);
  if (dropped.length) s.stop.push({ what: `Rejected earlier, do not revive: ${dropped.map((r) => r.title.slice(0, 80)).join("; ")}.`, why: "Record: retired by owner or quality review." });
  const never = [...(p?.never ?? []), ...(p?.noDisplayAds ? ["No display ads or AdSense."] : [])];
  s.stop.push({ what: `${never.join(" ")}${never.length ? " " : ""}No mass-produced pages, bought links, invented reviews or features the product does not have.`.trim(), why: "Product truth and standing rules." });
  return s;
}

export function strategyLines(s: Strategy): string[] {
  const L: string[] = [];
  for (const [title, list, none] of [
    ["LEAN INTO", s.lean, "Nothing yet has enough Google evidence to expand; earn first visibility through FIX and BUILD."],
    ["PROTECT", s.protect, "No page earns clicks yet."],
    ["FIX / RECOVER", s.fix, "No evidenced problem open."],
    ["BUILD / EXPAND", s.build, "No unmet relevant demand verified this week."],
    ["STOP / AVOID", s.stop, "Nothing."],
  ] as const) {
    L.push(title);
    if (!list.length) L.push(`  - ${none}`);
    for (const d of list) L.push(`  - ${d.what}`, `    WHY: ${d.why}`);
  }
  return L;
}

/* ───────────── ranked actions ───────────── */

export type Ranked = { rec: Rec; score: number; factors: string };

const EFFORT: Partial<Record<Improvement["kind"], number>> = { low_ctr: 1, mobile_ctr: 1, technical_fix: 1, near_page_one: 2, conversion: 2, new_demand: 3, seasonal: 2, topic_ranking: 3, index_gap: 3, growth_plan: 4, cannibalization: 2, declining: 2, competitor_gap: 3 };

/**
 * One comparable score out of 100 from what is actually known. Audience is Google impressions of the affected pages and searches (never a volume estimate), so
 * a title tweak on a page nobody sees cannot outrank work that unblocks or serves a real audience.
 */
export function scoreAction(r: Rec, intel: SiteIntel): Ranked {
  const imp = r.improvement;
  const t = intel.deep?.tables;
  const p = profileOf(intel);
  const urls = new Set(imp.urls.map(normalizeUrl));
  const targets = new Set(targetQueriesOf(imp).map((q) => q.toLowerCase()));
  const pages = t?.pages.filter((x) => urls.has(normalizeUrl(x.key))) ?? [];
  const queries = t?.queries.filter((x) => targets.has(x.key.toLowerCase()) || (x.page && urls.has(normalizeUrl(x.page)))) ?? [];
  const impressions = Math.max(pages.reduce((n, x) => n + x.impressions, 0), queries.reduce((n, x) => n + x.impressions, 0));
  const siteWide = imp.scope === "site" || imp.liveChecks?.some((c) => c.allows || c.eachLinkedFrom || c.minInbound);
  // visitors: seen audience, plus reach when the work unblocks many pages
  const visitors = Math.min(30, Math.round(Math.log10(1 + impressions) * 8 + Math.min(10, imp.potentialClicks28 / 5) + (siteWide ? 12 : imp.kind === "index_gap" ? Math.min(12, imp.urls.length) : 0)));
  const haystack = `${imp.title} ${imp.urls.map(pathOf).join(" ")}`.toLowerCase();
  const business = p ? Math.min(15, (p.valueWords ?? []).filter((w) => haystack.includes(w)).length * 4 + (imp.urls.some((u) => p.valuableSections.some((v) => v !== "/" && pathOf(u).startsWith(v))) ? 7 : 0)) : 5;
  const evidence = impressions >= 200 ? 15 : impressions >= 50 ? 10 : imp.kind === "technical_fix" || imp.kind === "index_gap" ? 11 : impressions > 0 ? 5 : 2;
  const existing = imp.demandMode === "new" || (imp.kind === "new_demand" && /^Capture/.test(imp.title)) ? 0 : 10;
  // typical position weighted by impressions (the targeted searches first); one stray impression at position 1 must not read as nearly there
  const typical = (rows: SearchRow[]) => {
    const seen = rows.filter((x) => x.position !== null && x.impressions >= 5);
    const total = seen.reduce((n, x) => n + x.impressions, 0);
    return total ? seen.reduce((n, x) => n + x.position! * x.impressions, 0) / total : null;
  };
  const best = typical(queries.filter((x) => targets.has(x.key.toLowerCase()))) ?? typical(pages) ?? typical(queries) ?? 999;
  const achievable = imp.kind === "technical_fix" ? 13 : best <= 10 ? 15 : best <= 20 ? 11 : best <= 40 ? 6 : 3;
  const converting = intel.deep?.conversions?.landings.some((l) => l.scans + l.checkouts > 0 && imp.urls.some((u) => pathOf(u) === l.path));
  const conversion = imp.kind === "conversion" || converting || /sign|pricing|claim|demo|beta|alternative|compare/.test(haystack) ? 10 : 4;
  const effort = EFFORT[imp.kind] ?? 3;
  const weight = intel.deep?.learnedWeights?.[imp.kind] ?? 1;
  let score = (visitors + business + evidence + existing + achievable + conversion + (5 - effort) * 2) * Math.min(1.2, Math.max(0.8, weight));
  const tiny = (imp.kind === "low_ctr" || imp.kind === "mobile_ctr") && imp.potentialClicks28 < 10;
  if (tiny) score *= 0.6;
  const factors = `audience ${visitors}/30 (${impressions} Google impressions on the affected pages or searches, 28d${siteWide ? "; affects many pages" : ""}), business relevance ${business}/15, evidence ${evidence}/15, existing page ${existing}/10, achievability ${achievable}/15${best < 999 ? ` (typical position ${best.toFixed(1)})` : ""}, conversion value ${conversion}/10, effort ${effort}/4${weight !== 1 ? `, past results x${weight.toFixed(2)}` : ""}${tiny ? ", reduced: small wording change with little to gain" : ""}`;
  return { rec: r, score: Math.min(100, Math.round(score)), factors };
}

/** The best open records, none twice for the same page and none that another listed multi-part request already covers. */
export function rankActions(queue: Rec[], intel: SiteIntel, max: number, covered: Set<string> = new Set()): Ranked[] {
  const p = profileOf(intel);
  const open = queue.filter((r) => OPEN.includes(r.status) && !covered.has(r.ref) && !targetQueriesOf(r.improvement).some((q) => p?.offAudience?.test(q)));
  const scored = open.map((r) => scoreAction(r, intel)).sort((a, b) => Number(b.rec.improvement.kind === "growth_plan") - Number(a.rec.improvement.kind === "growth_plan") || b.score - a.score || b.rec.priority - a.rec.priority);
  const used = new Set<string>();
  const out: Ranked[] = [];
  for (const s of scored) {
    const key = s.rec.improvement.urls[0] ? normalizeUrl(s.rec.improvement.urls[0]) : s.rec.ref;
    if (used.has(key)) continue;
    used.add(key);
    out.push(s);
    if (out.length === max) break;
  }
  return out;
}

/* ───────────── the hand-off for one action ───────────── */

export function evidenceLines(imp: Improvement, intel: SiteIntel, recorded = true): string[] {
  const t = intel.deep?.tables;
  const L: string[] = [];
  if (t) {
    const w = t.windows.d28;
    L.push(`Google Search Console, ${w.start} to ${w.end} against the 28 days before:`);
    for (const u of imp.urls.slice(0, 6)) {
      const row = t.pages.find((x) => normalizeUrl(x.key) === normalizeUrl(u));
      L.push(row ? `  page ${pLine(row, { ...t, valid90: false })}` : `  page ${pathOf(u)}: not among the page rows kept for this report (little or no Google visibility; not a measured zero)`);
    }
    if (imp.urls.length > 6) L.push(`  and ${imp.urls.length - 6} more pages listed above`);
    for (const q of targetQueriesOf(imp).slice(0, 4)) {
      const row = t.queries.find((x) => x.key.toLowerCase() === q.toLowerCase());
      L.push(row ? `  search ${qLine(row, t)}` : `  search "${q}": Google returns no impressions for this site (this is the gap; demand is inferred, not measured)`);
    }
  }
  if (!t) L.push("Google Search Console: no stored data for this site yet (unavailable, not zero).");
  if (!recorded) L.push("Evidence recorded on the request and its instruction: section F, same ID.");
  else if (imp.evidence.length) L.push("Evidence recorded on the request:", ...imp.evidence.slice(0, 6).map((e) => `  ${e}`));
  return L;
}

export function measureLines(imp: Improvement, intel: SiteIntel): string[] {
  const t = intel.deep?.tables;
  const urls = new Set(imp.urls.map(normalizeUrl));
  const rows = t?.pages.filter((x) => urls.has(normalizeUrl(x.key))) ?? [];
  const clicks = rows.reduce((n, x) => n + x.clicks, 0);
  const impressions = rows.reduce((n, x) => n + x.impressions, 0);
  const base = t ? `baseline (28 days to ${t.windows.d28.end}): ${clicks} clicks, ${impressions} impressions on the affected pages` : "baseline: taken from Search Console on the day the change goes live";
  return [
    base,
    imp.kind === "index_gap" || imp.kind === "technical_fix" || imp.kind === "growth_plan" ? "day 7 after live: the live checks pass and URL Inspection shows the changed pages crawled; no ranking judgement yet" : "day 7 after live: the live check passes and Google has recrawled the page; no ranking judgement yet",
    `day 28: success is more impressions than the baseline over an equal window${targetQueriesOf(imp)[0] ? ` and the site appearing, or ranking better, for "${targetQueriesOf(imp)[0]}"` : ""}; first clicks count if the baseline is 0`,
    `day 90: success is more Google clicks than the baseline over equal windows${intel.deep?.conversions ? " and more completed scans from search landings" : `, and more of: ${intel.deep?.profile?.conversions[0] ?? "the next step"} (the site must report this; GravyBlock cannot see it)`}. No movement means record it and do not repeat the approach. A change is never claimed as the cause.`,
  ];
}

/** Pages of this item that an already requested multi-part plan is changing: they are changed there, not twice. */
export function lockedNotes(imp: Improvement, ref: string, queue: Rec[], requested: Set<string>): string[] {
  return queue
    .filter((q) => q.ref !== ref && q.improvement.kind === "growth_plan" && requested.has(q.id) && OPEN.includes(q.status))
    .flatMap((q) => {
      const theirs = new Set(q.improvement.urls.map(normalizeUrl));
      const shared = imp.urls.filter((u) => theirs.has(normalizeUrl(u)));
      return shared.length ? [`Do not change ${shared.map(pathOf).join(", ")} under this item: ${shared.length > 1 ? "those pages are" : "that page is"} being changed under [${q.ref}].`] : [];
    });
}

export function preserveLines(imp: Improvement, intel: SiteIntel, queue: Rec[]): string[] {
  const t = intel.deep?.tables;
  const keep = (t?.pages ?? []).filter((x) => x.clicks > 0).sort((a, b) => b.clicks - a.clicks).slice(0, 5);
  const done = queue.filter((r) => r.status === "verified").slice(0, 4).map((r) => `[${r.ref}]`);
  return [
    "URLs and canonicals of the affected pages; structured data, analytics, and every sign-up, booking, search and checkout path",
    keep.length ? `pages earning clicks now: ${keep.map((x) => `${pathOf(x.key)} (${x.clicks})`).join(", ")}` : "no page earns Google clicks yet; keep indexable pages indexable",
    ...(done.length ? [`verified earlier work ${done.join(", ")}`] : []),
    ...(imp.urls.length ? [] : ["do not change unrelated pages"]),
  ];
}

const indent = (list: string[]) => list.map((x) => `     - ${x}`);

/** The complete hand-off of one ranked action. For a request already sent it restates the same task under the same ID. */
export function actionLines(a: Ranked, n: number, intel: SiteIntel, queue: Rec[], requestedAt: string | null, locked: string[] = []): string[] {
  const imp = a.rec.improvement;
  const L = [
    `${n}. [${a.rec.ref}] ${a.rec.title}`,
    `   ${requestedAt ? `EXISTING REQUEST sent ${requestedAt.slice(0, 10)}: same task, same ID, do not open a second one.` : "NEW this week: its full instruction is in section F under this ID."}`,
    `   Website: ${intel.site.website ?? intel.site.name}`,
    `   Priority score ${a.score}/100: ${a.factors}.`,
    `   Why: ${(imp.why ?? "See the evidence below.").replace(/\s+/g, " ")}${imp.confidence ? ` (confidence ${imp.confidence})` : ""}${imp.uncertainty ? ` Uncertain: ${imp.uncertainty}` : ""}`,
    "   Affected URLs:",
    ...indent(imp.urls.length ? imp.urls : ["none yet: the work creates the page"]),
    "   Evidence:",
    ...indent(evidenceLines(imp, intel, requestedAt !== null)),
  ];
  if (requestedAt) L.push("   Implementation:", ...indent(imp.actions), "   Acceptance tests:", ...indent(imp.acceptance));
  L.push("   Must remain unchanged:", ...indent([...preserveLines(imp, intel, queue), ...locked]));
  L.push("   Live verification (GravyBlock reads the live site daily; a report or commit alone does not close it):", ...indent(passRule(imp)));
  L.push("   Measurement:", ...indent(measureLines(imp, intel)));
  return L;
}
