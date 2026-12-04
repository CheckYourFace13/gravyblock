import assert from "node:assert/strict";
import { test } from "node:test";
import { asRequested } from "../handoff";
import { instructionBlocks, liveNote, outstandingPriority } from "../handoff-state";
import { liveSitemap, resubmissionNeeded } from "../sitemap-watch";
import type { Improvement } from "../types";

test("sent instructions are recovered exactly, one block per improvement", () => {
  const text = ["COMPLETE DEVELOPMENT INSTRUCTION", "IMPROVEMENTS (2, highest impact first)", "", "1. [SR-AAAAAA] First", "   Do:", "     - one", "", "2. [SR-BBBBBB] Second", "   Do:", "     - two", "", "ALREADY REQUESTED AND STILL TRACKED", "- [SR-CCCCCC] old"].join("\r\n");
  const b = instructionBlocks(text);
  assert.deepEqual(b.map((x) => x.ref), ["SR-AAAAAA", "SR-BBBBBB"]);
  assert.equal(b[0]!.instruction, "1. [SR-AAAAAA] First\n   Do:\n     - one");
  assert.ok(!b[1]!.instruction.includes("SR-CCCCCC"));
});

test("a requested task is not rewritten by a later analysis", () => {
  const sent = { kind: "technical_fix", title: "Publish the key", urls: ["https://x.example/k.txt"], actions: ["a"], acceptance: ["b"], liveChecks: [{ url: "https://x.example/k.txt", keyBody: "k" }], evidence: ["old"] } as unknown as Improvement;
  const latest = { ...sent, title: "Something similar", actions: ["other"], liveChecks: undefined, evidence: ["new"] } as unknown as Improvement;
  const r = asRequested(sent, latest);
  assert.equal(r.title, "Publish the key");
  assert.equal(r.liveChecks?.length, 1);
  assert.deepEqual(r.evidence, ["new"]);
});

test("priority work that is not live is named; verified work is not", () => {
  const rec = (id: string, ref: string, status: string, liveChecks: unknown) => ({ id, ref, status, priority: 1, title: ref, improvement: { liveChecks } as unknown as Improvement });
  const out = outstandingPriority([{
    site: "Example",
    queue: [rec("1", "SR-AAAAAA", "new", [{ url: "https://x.example/a", step: "STEP 1" }]), rec("2", "SR-BBBBBB", "new", [{ url: "https://x.example/k.txt", keyBody: "k" }]), rec("3", "SR-CCCCCC", "verified", [{ url: "https://x.example/k2.txt", keyBody: "k" }])] as never,
    handed: new Map([["1", "2026-12-04T00:00:00Z"], ["2", "2026-12-04T00:00:00Z"], ["3", "2026-12-04T00:00:00Z"]]),
    progress: [{ ref: "SR-AAAAAA", at: "2026-12-04", firstPass: {}, steps: [{ step: "STEP 1", passed: 0, total: 1, liveSince: null, failing: [], indexed: "", google: "" }] }],
    live: new Map(),
  }]).join("\n");
  assert.match(out, /0 of 1 improvements verified live.*Outstanding: STEP 1/);
  assert.match(out, /SR-BBBBBB\] IndexNow key.*https:\/\/x\.example\/k\.txt/);
  assert.ok(!out.includes("SR-CCCCCC"));
  assert.equal(liveNote({ at: "2026-12-04", how: "the page is unchanged", passed: 0, total: 1 }), "checked 2026-12-04: not verified live yet, the page is unchanged");
});

test("a sitemap resubmission is asked for only with evidence it would help", () => {
  const xml = "<urlset><url><loc>https://x.example/a</loc><lastmod>2026-11-01</lastmod></url></urlset>";
  const base = { path: "https://x.example/sitemap.xml", lastRead: "2026-01-01", urls: 1, stale: true };
  assert.equal(resubmissionNeeded({ ...base, live: liveSitemap(xml, base.lastRead, { "https://x.example/a": { state: "URL is unknown to Google" } }) }), true);
  assert.equal(resubmissionNeeded({ ...base, live: liveSitemap(xml, base.lastRead, { "https://x.example/a": { state: "Submitted and indexed" } }) }), false);
  assert.equal(resubmissionNeeded({ ...base, lastRead: "2026-12-01", live: liveSitemap(xml, "2026-12-01", {}) }), false);
  assert.equal(resubmissionNeeded({ ...base, stale: false }), false);
});
