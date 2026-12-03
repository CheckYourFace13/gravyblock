import { test } from "node:test";
import assert from "node:assert/strict";
import { PLACEMENT_PROFILES, PLATFORMS, readListing } from "../placements-pipeline";
import { ledgerLines, type Ledger } from "../ledger";

test("a backlink is verified only when the link itself is on the page; follow and nofollow are told apart", () => {
  assert.equal(readListing(200, '<a href="https://sendfable.com/?ref=x">Visit</a>', "sendfable.com").follow, "follow");
  assert.equal(readListing(200, '<a rel="nofollow noopener" href="https://www.sendfable.com">Visit</a>', "sendfable.com").follow, "nofollow");
  const noLink = readListing(200, "<p>SendFable is an email tool</p> sendfable.com", "sendfable.com");
  assert.deepEqual([noLink.exists, noLink.linked], [true, false]);
  assert.equal(readListing(200, '<a href="https://notsendfable.com">x</a><a href="https://sendfable.com.evil.io">y</a>', "sendfable.com").linked, false);
});

test("a platform that blocks automated reads is unknown, never reported as not listed", () => {
  assert.equal(readListing(403, "", "sendfable.com").exists, null);
  assert.equal(readListing(null, "", "sendfable.com").exists, null);
  assert.equal(readListing(404, "", "sendfable.com").exists, false);
});

test("every pilot platform exists, states its rules with a date, and the submission copy claims nothing unverified", () => {
  for (const [site, p] of Object.entries(PLACEMENT_PROFILES)) {
    for (const k of p.platforms) assert.ok(PLATFORMS.find((x) => x.key === k), `${site} ${k}`);
    assert.match(p.packet, /Do not claim reviews/);
  }
  for (const p of PLATFORMS) assert.match(p.rules, /Observed \d{4}-\d{2}-\d{2}/);
});

test("the record of work shows unmeasured traffic and sign-ups as not measured, not zero", () => {
  const l: Ledger = { days: 30, discovered: { searchOpportunities: 3, linkProspects: 1, directoriesAwaitingAuthorization: 7 }, created: { videos: 0, contentDrafts: 4 }, waiting: { contentQueued: 4, videosApprovedUnpublished: 6 }, human: { referralVisitors: null, scans: null, signups: null, payingCustomers: null }, published: { videos: 0, publicVideos: 0, articles: 0, indexNowUrls: 0 }, directorySubmissions: 0, backlinksVerified: 0, videoViews: null, referralVisitors: null, signups: null, search: { clicks: 0, clicksPrev: 2, impressions: 826, impressionsPrev: 525 }, failedOrBlocked: { failedVideos: 2, contentNeverPublished: 4, videosAwaitingApproval: 0 }, publishingSwitchOn: false };
  const t = ledgerLines(l).join("\n");
  assert.match(t, /People from other sites: not measured/);
  assert.match(t, /Backlinks independently verified: 0/);
  assert.match(t, /switched off/);
});
