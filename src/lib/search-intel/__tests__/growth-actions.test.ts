import { test } from "node:test";
import assert from "node:assert/strict";
import { implementationEvidence, snapshotFromHtml } from "../recommendation-model";
import { isGapState, isIndexedState, pickBatch, summarizeCoverage } from "../index-coverage";
import { GROWTH_PLANS } from "../growth-plans";
import { validateImprovement } from "../growth";
import { isActionable } from "../grokbot";
import { placementFlags } from "../activity";
import { searchIntelAllowed } from "../gather";
import { derivedProfile } from "../profiles";

const page = "https://sendfable.com/email-marketing-for-small-business";
const covered = [{ url: page, covered: true, by: "title covers", indexable: true, title: "Email marketing for small business" }];

test("a page that already existed is never counted as completed work just because it contains the searched words", () => {
  assert.equal(implementationEvidence({ kind: "new_demand" }, [], [], covered)?.implemented, false); // recorded before pages were noted
  assert.equal(implementationEvidence({ kind: "new_demand", coverageKnown: [page] }, [], [], covered)?.implemented, false); // already there
  assert.equal(implementationEvidence({ kind: "new_demand", coverageKnown: ["https://sendfable.com/pricing"] }, [], [], covered)?.implemented, true); // new page
  const before = { ...snapshotFromHtml(page, 200, "<title>Old title</title>", null, "2026-12-01T00:00:00Z") };
  assert.equal(implementationEvidence({ kind: "new_demand", coverageKnown: [page] }, [before], [], covered)?.implemented, true); // changed since
});

test("index coverage: only real gaps are listed, unknown pages are never called missing, and unchecked pages are inspected first", () => {
  assert.equal(isIndexedState("Submitted and indexed"), true);
  assert.equal(isGapState("Discovered - currently not indexed"), true);
  assert.equal(isGapState("Excluded by 'noindex' tag"), false);
  const store = { "https://a.com/x": { state: "Submitted and indexed", at: "2026-12-01T00:00:00Z", lastCrawl: null }, "https://a.com/y": { state: "Discovered - currently not indexed", at: "2026-12-01T00:00:00Z", lastCrawl: null } };
  const s = summarizeCoverage(store, ["https://a.com/x", "https://a.com/y", "https://a.com/z"]);
  assert.deepEqual([s.inspected, s.indexed, s.notIndexed.length], [2, 1, 1]);
  assert.deepEqual(pickBatch(store, ["https://a.com/x", "https://a.com/y", "https://a.com/z"], 2, new Date("2026-12-03T00:00:00Z")), ["https://a.com/z", "https://a.com/y"]);
});

test("every pinned growth plan is a valid, sendable recommendation with concrete live checks", () => {
  for (const p of GROWTH_PLANS) {
    const imp = { ...p, priority: 1000 };
    assert.ok(validateImprovement(imp), p.site);
    assert.ok(isActionable(imp), p.site);
    assert.ok(p.liveChecks?.length, p.site);
  }
});

test("public videos titled TEST or sharing a title are flagged", () => {
  const f = placementFlags([{ title: "[TEST] SendFable demo" }, { title: "SendFable demo" }, { title: "Other" }]);
  assert.equal(f.length, 2);
});

test("customers get search monitoring only while paying and only with their own Search Console connected", () => {
  assert.equal(searchIntelAllowed("house", null, false), true);
  assert.equal(searchIntelAllowed("customer", "active", true), true);
  assert.equal(searchIntelAllowed("customer", "active", false), false);
  assert.equal(searchIntelAllowed("customer", "canceled", true), false);
  assert.equal(searchIntelAllowed("customer", null, true), false);
  assert.equal(derivedProfile(null), null);
  assert.ok(derivedProfile("Plumbing contractor")!.seeds.includes("plumbing contractor near me"));
});

test("an error page captured while a site was deploying is never treated as the state before the work", () => {
  const broken = snapshotFromHtml(page, 502, "<title>502 Bad Gateway</title>", null, "2026-12-03T20:24:00Z");
  assert.equal(implementationEvidence({ kind: "new_demand", coverageKnown: [page] }, [broken], [], covered)?.implemented, false);
  const nowPage = snapshotFromHtml(page, 200, "<title>Email marketing for small business</title>", null, "2026-12-03T21:00:00Z");
  assert.equal(implementationEvidence({ kind: "low_ctr" }, [broken], [nowPage], []), null);
});
