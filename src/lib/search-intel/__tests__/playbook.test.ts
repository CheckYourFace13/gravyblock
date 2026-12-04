import assert from "node:assert/strict";
import { test } from "node:test";
import { foldConversions } from "../conversions";
import { actionLines, lockedNotes, rankActions, scoreAction, strategyFor, strategyLines } from "../playbook";
import { topicGaps } from "../research";
import { buildTables, type TableInput } from "../tables";
import type { Improvement, SiteIntel } from "../types";
import { relativizeNotes } from "../weekly-audit";

const w = { start: "2026-11-04", end: "2026-12-01" };
const q = (key: string, clicks: number, impressions: number, position: number) => ({ key, clicks, impressions, ctr: impressions ? clicks / impressions : 0, position });
const input = (over: Partial<TableInput> = {}): TableInput => ({
  windows: { d7: w, d28: w, d90: w }, valid90: false,
  q7: [[], []], q28: [[q("open mic chicago", 4, 100, 5), q("open mic fortnite", 0, 60, 8), q("comedy venue", 0, 300, 60)], [q("open mic chicago", 1, 40, 9)]], q90: [[], []],
  p7: [[], []], p28: [[q("https://x.example/chicago", 4, 100, 5), q("https://x.example/one", 0, 90, 6)], [q("https://x.example/chicago", 1, 40, 9), q("https://x.example/drop", 0, 400, 60)]], p90: [[], []],
  rows: [{ page: "https://x.example/chicago", query: "open mic chicago", clicks: 4, impressions: 100, position: 5 }],
  ...over,
});

test("tables keep landing pages and make no 90-day comparison without history", () => {
  const t = buildTables(input());
  const r = t.queries.find((x) => x.key === "open mic chicago")!;
  assert.equal(r.page, "https://x.example/chicago");
  assert.equal(r.prevImpressions, 40);
  assert.equal(r.w90, null);
  assert.equal(t.strikeOne[0]!.key, "open mic chicago");
  const unread = buildTables(input({ q7: [null, null] }));
  assert.equal(unread.queries[0]!.w7, null);
});

const intel = () => ({ site: { name: "Mic Stage", website: "https://x.example/" }, deep: { tables: buildTables(input()), demand: { uncaptured: [] }, intents: [], surfaces: [] } }) as unknown as SiteIntel;
const rec = (id: string, over: Partial<Improvement> & { status?: string }) => {
  const { status = "new", ...imp } = over;
  const improvement = { kind: "topic_ranking", title: id, urls: [], actions: ["do it"], acceptance: ["it is done"], evidence: [], potentialClicks28: 0, ...imp } as unknown as Improvement;
  return { id, ref: `SR-${id}`, status: status as never, title: improvement.title, improvement, priority: 1, outcome: null, verifiedAt: null };
};

test("only searches the profile rules out are listed as not to target", () => {
  const text = strategyLines(strategyFor(intel(), [])).join("\n");
  assert.match(text, /Do not target "open mic fortnite"/);
  assert.ok(!/Do not target[^\n]*comedy venue/.test(text));
  assert.match(text, /Page-one visibility of \/one/);
});

test("far-back impression losses and retired drop investigations are not raised as recovery", () => {
  const text = strategyLines(strategyFor(intel(), [])).join("\n");
  assert.ok(!text.includes("Recover /drop"));
});

test("a page nobody sees cannot outrank work on a page with an audience", () => {
  const big = rec("BBBBBB", { urls: ["https://x.example/chicago"], targetQueries: ["open mic chicago"] });
  const tiny = rec("AAAAAA", { kind: "low_ctr", urls: ["https://x.example/none"] });
  assert.deepEqual(rankActions([tiny, big], intel(), 3).map((a) => a.rec.ref), ["SR-BBBBBB", "SR-AAAAAA"]);
  assert.match(scoreAction(big, intel()).factors, /typical position 5\.0/);
});

test("an existing request carries its whole hand-off and points shared pages at the plan that owns them", () => {
  const plan = rec("PPPPPP", { kind: "growth_plan", urls: ["https://x.example/chicago"] });
  const other = rec("CCCCCC", { urls: ["https://x.example/one", "https://x.example/chicago"] });
  const locked = lockedNotes(other.improvement, other.ref, [plan, other], new Set(["PPPPPP"]));
  assert.match(locked[0]!, /\/chicago under this item.*SR-PPPPPP/);
  const out = actionLines(scoreAction(other, intel()), 1, intel(), [plan, other], "2026-12-04T00:00:00Z", locked).join("\n");
  for (const part of ["same task, same ID", "https://x.example/one", "2026-11-04 to 2026-12-01", "Implementation:", "Acceptance tests:", "Must remain unchanged:", "Live verification", "day 7", "day 28", "day 90"]) assert.ok(out.includes(part), part);
});

test("search conversions count only search sessions that are not excluded", () => {
  const e = (session_id: string, event_type: string, referrer: string | null, excluded = false) => ({ session_id, event_type, referrer, path: "/scan", excluded });
  const c = foldConversions([e("a", "page_view", "https://www.google.com/"), e("a", "scan_completed", null), e("b", "page_view", "https://news.example/"), e("c", "page_view", "https://bing.com/", true)], "2026-09-01");
  assert.equal(c.sessions, 1);
  assert.equal(c.landings[0]!.scans, 1);
});

test("competitor page furniture is not a topic", () => {
  const gaps = topicGaps(null, [{ url: "https://c.example/p", headings: ["Title", "Written by Fiona Brydon", "Plan Upgrade", "Step 4: Set budget limits", "Is there still a free version?"] }]);
  assert.deepEqual(gaps, ['"Is there still a free version?" (https://c.example/p)']);
});

test("shortening site links never touches the development instruction or affected addresses", () => {
  const text = ["see https://x.example/a", "     - https://x.example/b", "F. COMPLETE DEVELOPMENT INSTRUCTION", "- https://x.example/c (1 click)", "END OF INSTRUCTION", "then https://x.example/d"].join("\n");
  const out = relativizeNotes(text, "https://x.example").split("\n");
  assert.equal(out[0], "see /a");
  assert.equal(out[1], "     - https://x.example/b");
  assert.equal(out[3], "- https://x.example/c (1 click)");
  assert.equal(out[5], "then /d");
});
