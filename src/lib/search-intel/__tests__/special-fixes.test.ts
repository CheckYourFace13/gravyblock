import { test } from "node:test";
import assert from "node:assert/strict";
import { blockedBy } from "../robots";
import { GROWTH_PLANS } from "../growth-plans";
import { SPECIAL_AUDIT_FIXES } from "../fixes-2026-12-04";
import { validateImprovement } from "../growth";
import { isActionable } from "../grokbot";
import { dueCheckpoints } from "../followup";
import { INDEXNOW_KEY_URLS } from "../../distribution/indexnow-sites";

const robots = "User-agent: *\nAllow: /\nDisallow: /venue\nDisallow: /artist\nDisallow: /api";

test("robots rules match by prefix: /venue also blocks /venues; a trailing slash or $ fixes it", () => {
  assert.equal(blockedBy("/venues", robots), "/venue");
  assert.equal(blockedBy("/artists", robots), "/artist");
  const fixed = "User-agent: *\nAllow: /\nDisallow: /venue/\nDisallow: /venue$\nDisallow: /api";
  assert.equal(blockedBy("/venues", fixed), null);
  assert.equal(blockedBy("/venue", fixed), "/venue$");
  assert.equal(blockedBy("/venue/settings", fixed), "/venue/");
});

test("every special-audit fix is a valid, trackable handoff with concrete live checks", () => {
  for (const f of SPECIAL_AUDIT_FIXES) {
    assert.ok(validateImprovement({ ...f, priority: 1 }), f.issue);
    assert.ok(isActionable(f), f.issue);
    assert.ok(f.liveChecks?.length, f.issue);
  }
  assert.equal(new Set(GROWTH_PLANS.map((p) => p.issue)).size, GROWTH_PLANS.length);
});

test("an assigned IndexNow key is watched at exactly the address the developer was given", () => {
  for (const f of SPECIAL_AUDIT_FIXES.filter((x) => x.issue.includes("indexnow-key"))) assert.equal(INDEXNOW_KEY_URLS[f.site], f.urls[0]);
});

test("follow-up checkpoints fall due at 7, 28 and 90 days, once each", () => {
  const base = new Date("2026-12-04T00:00:00Z");
  const at = (d: number) => new Date(base.getTime() + d * 86_400_000);
  assert.deepEqual(dueCheckpoints(base, at(6), []), []);
  assert.deepEqual(dueCheckpoints(base, at(7), []), [7]);
  assert.deepEqual(dueCheckpoints(base, at(30), [7]), [28]);
  assert.deepEqual(dueCheckpoints(base, at(95), [7, 28, 90]), []);
});
