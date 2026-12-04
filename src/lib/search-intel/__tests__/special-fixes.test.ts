import { profileFor } from "../profiles";
import { buildLaunchPlan, coversIntent, inventoryMatches } from "../research";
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

test("searches from a different audience are never treated as missing demand, and a section page never links to itself", () => {
  const mic = profileFor("Mic Stage")!.offAudience!;
  assert.ok(mic.test("how to use open mic on fortnite"));
  assert.ok(!mic.test("open mic song ideas"));
  const venue = profileFor("Venue Sprocket")!.offAudience!;
  assert.ok(venue.test("breweries for private events near me"));
  assert.ok(!venue.test("brewery private event booking software"));
  assert.ok(profileFor("GravyBlock")!.offAudience!.test("why does my google maps not work"));
  assert.ok(!profileFor("GravyBlock")!.offAudience!.test("why is my business not showing on google maps"));
  const plan = buildLaunchPlan({ stage: "early data", reason: "x", valuableSections: ["/find-open-mics"], conversion: "sign-up", gscConnected: true, clusters: [{ label: "open mic song ideas", queries: ["open mic song ideas"], intent: "informational", score: 1, level: "low", ourPage: { url: "https://micstage.com/find-open-mics", covers: true }, competitorPages: [] }] });
  assert.ok(plan.internalLinks[0]!.startsWith("the home page links to /find-open-mics"));
  assert.ok(!plan.plan90.at(-1)!.steps.join(" ").includes("passes 300"));
});

test("a shared year is not a topic match, and other countries' searches are off audience", () => {
  assert.deepEqual(inventoryMatches(["https://x.com/stories/norovirus-oyster-outbreak-2026-british-columbia"], "measles outbreak 2026 usa"), []);
  assert.ok(profileFor("iScream Studio")!.offAudience!.test("seo services malaysia"));
});

test("a section name alone does not make an item page match a search", () => {
  assert.deepEqual(inventoryMatches(["https://x.com/drink/hemingway-special"], "drink specials today"), []);
  assert.deepEqual(inventoryMatches(["https://x.com/tools/rental-roi"], "rental property calculator roi"), ["https://x.com/tools/rental-roi"]);
  assert.deepEqual(inventoryMatches(["https://x.com/docs/billable-hours"], "billable hours tracker"), ["https://x.com/docs/billable-hours"]);
});

test("a plural search finds the page that already serves it, so no duplicate page is proposed", () => {
  assert.deepEqual(inventoryMatches(["https://sendfable.com/mailchimp-alternative"], "alternatives to mailchimp"), ["https://sendfable.com/mailchimp-alternative"]);
  assert.ok(coversIntent({ title: "Mailchimp alternative for small businesses", h1: "", headings: [], text: "" }, ["alternatives to mailchimp"]).covered);
});

test("a distinctive word in the page name still matches, a page about one lake is not the page for the whole lake, and finance or taskbar searches are ignored", () => {
  assert.deepEqual(inventoryMatches(["https://x.com/services/geo-aeo/"], "aeo services"), ["https://x.com/services/geo-aeo/"]);
  assert.equal(inventoryMatches(["https://x.com/lakes/gun-lake-michigan", "https://x.com/regions/michigan-lake-michigan"], "lake michigan conditions today")[0], "https://x.com/regions/michigan-lake-michigan");
  assert.ok(profileFor("HourLantern")!.offAudience!.test("alternative harvest etf"));
  assert.ok(profileFor("League Pour")!.offAudience!.test("start bar left"));
  assert.ok(!profileFor("League Pour")!.offAudience!.test("how to start a bar league"));
});
