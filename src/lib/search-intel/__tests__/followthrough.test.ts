import { test } from "node:test";
import assert from "node:assert/strict";
import { currentHandoffs, repeatOf, splitRequests } from "../handoff";
import { foldProgress, progressLines } from "../progress";
import { tableOrganisedBy, headingMentions } from "../recommendations";
import { sitemapStates } from "../sitemap-watch";
import { SPECIAL_AUDIT_FIXES } from "../fixes-2026-12-04";
import type { Improvement } from "../types";

const imp = (over: Partial<Improvement> & { ref: string }): Improvement & { ref: string } => ({ kind: "new_demand", issue: `new_demand:${over.ref}`, identityUrls: [], title: over.ref, urls: ["https://x.com/find"], evidence: ["e"], competitorUrls: [], actions: ["a"], acceptance: ["b"], potentialClicks28: 0, priority: 1, ...over });
const rec = (ref: string, over: Partial<Improvement> = {}, status = "new", occurrence = 1, reopenedAt: Date | null = null) => ({ id: ref, ref, title: ref, status: status as never, occurrence, firstSeenAt: new Date("2026-11-27T00:00:00Z"), reopenedAt, improvement: imp({ ref, ...over }) });
const mark = (id: string, at: string) => ({ recommendationId: id, at: new Date(at) });

test("work already requested is listed as standing, and another search for the same page is not a second request", () => {
  const queue = [rec("SR-A", { targetQueries: ["open mic song ideas"], title: "a" }), rec("SR-B", { targetQueries: ["lake isle poetry night"] }), rec("SR-C", { kind: "low_ctr", urls: ["https://x.com/other"] })];
  const handed = currentHandoffs(queue, [mark("SR-A", "2026-12-04T02:43:00Z")]);
  const s = splitRequests(queue.map((q) => q.improvement), queue, handed);
  assert.deepEqual(s.fresh.map((f) => f.ref), ["SR-C"]);
  assert.deepEqual(s.standing.map((x) => [x.ref, x.coveredBy ?? null]), [["SR-A", null], ["SR-B", "SR-A"]]);
  assert.equal(repeatOf(queue[2]!.improvement, "SR-C", queue, handed), null);
});

test("a genuine reopening is a new request again, and finished work does not swallow new work on the page", () => {
  const reopened = [rec("SR-R", {}, "new", 2, new Date("2026-12-10T00:00:00Z"))];
  assert.equal(currentHandoffs(reopened, [mark("SR-R", "2026-12-04T00:00:00Z")]).size, 0);
  assert.equal(currentHandoffs(reopened, [mark("SR-R", "2026-12-11T00:00:00Z")]).size, 1);
  const done = [rec("SR-OLD", { targetQueries: ["alpha beta"] }, "verified"), rec("SR-NEW", { targetQueries: ["gamma delta"] })];
  assert.equal(repeatOf(done[1]!.improvement, "SR-NEW", done, currentHandoffs(done, [mark("SR-OLD", "2026-12-04T00:00:00Z")])), null);
});

test("each part of a hand-off is verified on its own and keeps the day it first passed", () => {
  const c = (url: string, pass: boolean, step: string) => ({ url, check: "k", before: null, after: pass ? "present" : "missing", pass, step });
  const a = foldProgress("SR-1", [c("https://x.com/a", true, "1"), c("https://x.com/b", false, "2")], null, "2026-12-05");
  const b = foldProgress("SR-1", [c("https://x.com/a", true, "1"), c("https://x.com/b", true, "2")], a, "2026-12-09");
  assert.deepEqual(b.steps.map((s) => s.liveSince), ["2026-12-05", "2026-12-09"]);
  assert.ok(progressLines(a).join("\n").includes("not yet verified (0 of 1 checks pass)"));
});

test("the existing SendFable price table is not mistaken for a comparison by list size", () => {
  const existing = "<table><tr><th>Provider</th><th>Contacts</th></tr><tr><td>SendFable</td><td>2,500</td></tr><tr><td>Other</td><td>500</td></tr><tr><td>Third</td><td>10,000</td></tr></table>";
  assert.equal(tableOrganisedBy(existing, ["500", "2,500", "10,000"]), false);
  assert.equal(tableOrganisedBy("<table><tr><th>Provider</th><th>500 contacts</th><th>2,500 contacts</th><th>10,000 contacts</th></tr></table>", ["500", "2,500", "10,000"]), true);
  assert.equal(headingMentions("<h2>Email blast pricing</h2>", "blast"), true);
  const plan = SPECIAL_AUDIT_FIXES.find((p) => p.site === "Send Fable")!;
  assert.equal(new Set(plan.liveChecks!.map((x) => x.step)).size, 5);
});

test("a sitemap Google has not read for two months is stale and a fresh read closes it", () => {
  const now = new Date("2026-12-04T00:00:00Z");
  assert.equal(sitemapStates([{ path: "s", lastDownloaded: "2026-06-09T00:00:00Z" }], now)[0]!.stale, true);
  assert.equal(sitemapStates([{ path: "s", lastDownloaded: "2026-12-03T00:00:00Z", contents: [{ submitted: "218" }] }], now)[0]!.stale, false);
});

test("content work on a page an open hand-off already names is part of that request", () => {
  const queue = [rec("SR-PLAN", { kind: "growth_plan", urls: ["https://x.com/tools", "https://x.com/solutions/real-estate"] }), rec("SR-TOPIC", { kind: "topic_ranking", urls: ["https://x.com/solutions/real-estate"] }), rec("SR-INDEX", { kind: "index_gap", urls: ["https://x.com/tools"] })];
  const s = splitRequests(queue.map((q) => q.improvement), queue, currentHandoffs(queue, [mark("SR-PLAN", "2026-12-04T02:43:00Z")]));
  assert.deepEqual(s.standing.map((x) => [x.ref, x.coveredBy ?? null]), [["SR-PLAN", null], ["SR-TOPIC", "SR-PLAN"]]);
  assert.deepEqual(s.fresh.map((f) => f.ref), ["SR-INDEX"]);
});
