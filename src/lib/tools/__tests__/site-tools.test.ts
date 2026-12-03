import { test } from "node:test";
import assert from "node:assert/strict";
import { addressesMatch, parseAddress } from "../address";
import { replyProblems, replySystemPrompt, sentimentOf } from "../review-reply";
import { isScanStart, isScanView } from "../../events/scan-funnel";

test("equivalent ways of writing one address match (including the Uchi Austin form)", () => {
  const uchi = "801 S Lamar Blvd, Austin, TX 78704, USA";
  const same = [
    "801 South Lamar Boulevard, Austin, TX 78704",
    "801 South Lamar Blvd., Austin, Texas 78704",
    "801 S. LAMAR BLVD, AUSTIN, TX 78704-1234",
    "801 s lamar blvd austin tx 78704",
    "801 South Lamar, Austin, TX",
    "801 S Lamar Blvd",
    "801 S. Lamar Boulevard, Austin, TX, 78704, United States",
  ];
  for (const v of same) assert.equal(addressesMatch(uchi, v), true, v);
  assert.equal(addressesMatch("120 North Main Street Suite 200, Springfield, IL 62701", "120 N Main St #200, Springfield, IL 62701"), true);
  assert.equal(addressesMatch("120 N Main St Ste 200", "120 N. Main Street, Unit 200"), true);
  assert.equal(addressesMatch("55 West Fifth Avenue, Columbus, OH", "55 W 5th Ave, Columbus, OH 43201"), true);
  assert.equal(addressesMatch("10200 Park Road, Charlotte, NC 28210", "10200 Park Rd., Charlotte, NC 28210-0001"), true);
});

test("genuinely different addresses do not match", () => {
  const base = "801 S Lamar Blvd, Austin, TX 78704";
  for (const v of ["810 S Lamar Blvd, Austin, TX 78704", "801 N Lamar Blvd, Austin, TX 78704", "801 S Lamar St, Austin, TX 78704", "801 S Congress Ave, Austin, TX 78704", "801 S Lamar Blvd, Austin, TX 78745", "Lamar Blvd, Austin, TX"]) assert.equal(addressesMatch(base, v), false, v);
  assert.equal(addressesMatch("120 N Main St Suite 200", "120 N Main St Suite 300"), false);
  assert.equal(parseAddress("10200 Park Rd").number, "10200");
});

test("negative, mixed and positive reviews are told apart and get fitting instructions", () => {
  const neg = "Waited 45 minutes, the food was cold and the server was rude. Never again.";
  const mixed = "The tacos were delicious but we waited far too long for our drinks.";
  const pos = "Great haircut, friendly staff and a very clean shop. Highly recommend!";
  assert.equal(sentimentOf(neg), "negative");
  assert.equal(sentimentOf(mixed), "mixed");
  assert.equal(sentimentOf(pos), "positive");
  assert.equal(sentimentOf("ok", 1), "negative");
  assert.match(replySystemPrompt("negative", "professional"), /Apologize sincerely/);
  assert.match(replySystemPrompt("mixed", "warm"), /liked/);
  assert.match(replySystemPrompt("positive", "brief"), /No sales pitch/);
});

test("stock phrases and invented promises are caught for each kind of review", () => {
  assert.ok(replyProblems("We strive for excellence and your feedback is invaluable.", "Great food").stock.length >= 2);
  assert.ok(replyProblems("Sorry about that. We will retrain our staff and offer you a refund.", "Rude server").promises.length >= 1);
  assert.ok(replyProblems("So sorry your drinks were slow. We have addressed this with the team.", "Slow drinks").promises.length >= 1);
  const good = replyProblems("Thanks for telling us the tacos hit the spot, and I'm sorry the drinks took so long. Please get in touch with us directly about it.", "The tacos were delicious but drinks were slow");
  assert.deepEqual([good.stock.length, good.promises.length, good.tooLong], [0, 0, false]);
});

test("scan funnel reads both eras: old scan_started rows were page views, new ones are submissions", () => {
  assert.equal(isScanView("scan_started"), true);
  assert.equal(isScanStart("scan_started"), false);
  assert.equal(isScanStart("scan_started", 2), true);
  assert.equal(isScanView("scan_started", 2), false);
  assert.equal(isScanStart("scan_submitted"), true);
  assert.equal(isScanView("scan_page_viewed", 2), true);
});
