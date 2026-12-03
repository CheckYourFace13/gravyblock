import { test } from "node:test";
import assert from "node:assert/strict";
import { pickUrls, validKey, INDEXNOW_KEY_URLS } from "../../distribution/indexnow-sites";

const now = new Date("2026-12-04T00:00:00Z");
const e = (loc: string, lastmod: string | null = null) => ({ loc, lastmod });

test("first run sends only pages missing from Google and recently dated pages, never the whole sitemap", () => {
  const urls = pickUrls([e("https://a.com/old", "2026-01-01T00:00:00Z"), e("https://a.com/new", "2026-12-01T00:00:00Z"), e("https://a.com/gap"), e("https://a.com/plain")], {}, new Set(["https://a.com/gap"]), now);
  assert.deepEqual(urls, ["https://a.com/new", "https://a.com/gap"]);
});

test("later runs send new and changed URLs, never an unchanged one again", () => {
  const state = { "https://a.com/x": { lastmod: "2026-11-01T00:00:00Z", sentAt: "2026-12-01T00:00:00Z" }, "https://a.com/y": { lastmod: "2026-11-01T00:00:00Z", sentAt: null } };
  assert.deepEqual(pickUrls([e("https://a.com/x", "2026-12-03T00:00:00Z"), e("https://a.com/y", "2026-11-01T00:00:00Z"), e("https://a.com/z")], state, new Set(), now), ["https://a.com/x", "https://a.com/z"]);
  assert.deepEqual(pickUrls([e("https://a.com/x", "2026-11-01T00:00:00Z"), e("https://a.com/y", "2026-11-01T00:00:00Z")], state, new Set(["https://a.com/x"]), now), []);
});

test("a deploy that re-dates every page does not resend the whole site", () => {
  const entries = Array.from({ length: 40 }, (_, i) => e(`https://a.com/${i}`, "2026-12-03T00:00:00Z"));
  const state = Object.fromEntries(entries.map((x) => [x.loc, { lastmod: "2026-11-01T00:00:00Z", sentAt: null }]));
  assert.deepEqual(pickUrls(entries, state, new Set(), now), []);
});

test("only a well-formed key is used and every configured key address is https", () => {
  assert.equal(validKey("525facfab7354dd3a4f44e32baa456a1\n"), "525facfab7354dd3a4f44e32baa456a1");
  assert.equal(validKey("<!doctype html>"), null);
  for (const u of Object.values(INDEXNOW_KEY_URLS)) assert.match(u, /^https:\/\//);
});
