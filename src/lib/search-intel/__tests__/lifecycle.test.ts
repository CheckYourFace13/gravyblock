import assert from "node:assert/strict";
import { test } from "node:test";
import { workOrder } from "../handoff-state";
import { commitsNaming, isStatusAddress, observedAfterSending, parseStatusReport, passRule, REPORTING_NOTE, stagesOf, statusAddress } from "../lifecycle";
import { ownerChecklist } from "../sitemap-watch";

test("only a line that starts with an ID and a status word is a report; quotes and the instructions are not", () => {
  const r = parseStatusReport(["SR-AAAAAA started", "- [SR-BBBBBB]: deployed https://x.example/page", "> SR-CCCCCC deployed", "We will look at SR-DDDDDD started soon", "1. [SR-EEEEEE] Rewrite the title", REPORTING_NOTE].join("\r\n"));
  assert.deepEqual(r.map((x) => [x.ref, x.state, x.url]), [["SR-AAAAAA", "started", null], ["SR-BBBBBB", "deployed", "https://x.example/page"]]);
});

test("the status address is stable, tied to the server secret, and nothing else matches it", () => {
  const env = { RESEND_WEBHOOK_SECRET: "s" };
  const a = statusAddress(env)!;
  assert.match(a, /^status\+[0-9a-f]{24}@reply\.gravyblock\.com$/);
  assert.equal(isStatusAddress([a.toUpperCase()], env), true);
  assert.equal(isStatusAddress("status+000000000000000000000000@reply.gravyblock.com", env), false);
  assert.equal(statusAddress({}), null);
});

test("stages are shown only when observed, and a report never counts as verified", () => {
  const r = { status: "new" as const, verifiedAt: null, outcome: null };
  const none = stagesOf(r, "2026-12-04T00:00:00Z", []);
  assert.equal(observedAfterSending(none), "");
  assert.equal(none.verified, null);
  const s = stagesOf(r, "2026-12-04T00:00:00Z", [{ type: "dev_commit", at: "2026-12-05T00:00:00Z", meta: { sha: "abcdef123" } }, { type: "dev_report", at: "2026-12-06T00:00:00Z", meta: { state: "deployed", url: "https://x.example/a" } }]);
  assert.match(observedAfterSending(s), /started 2026-12-05 \(commit abcdef1 names it\), deployed 2026-12-06 \(reported/);
  assert.equal(s.verified, null);
});

test("commits count only when they name the request", () => {
  const hits = commitsNaming([{ sha: "a", html_url: "u", commit: { message: "fix sr-aaaaaa tools" } }, { sha: "b", html_url: "v", commit: { message: "seo fixes" } }], ["SR-AAAAAA"]);
  assert.deepEqual(hits, [{ ref: "SR-AAAAAA", sha: "a", url: "u" }]);
});

test("the developer is told the exact pass test", () => {
  const rules = passRule({ kind: "growth_plan", title: "t", liveChecks: [{ url: "https://x.example/tools", minWords: 350, step: "1. Tools" }, { url: "https://x.example/sitemap.xml", minInbound: { paths: ["/a", "/b"], min: 2 }, step: "5. Links" }] });
  assert.deepEqual(rules, ["1. Tools: /tools has at least 350 words in its main content", "5. Links: each of these is linked from at least 2 sitemap pages: /a, /b"]);
  assert.match(passRule({ kind: "index_gap", title: "t" })[0]!, /URL Inspection/);
});

test("work order puts SendFable first, then priority", () => {
  const site = (name: string, id: string, priority: number) => ({ site: name, queue: [{ id, ref: id, status: "new" as const, title: id, priority, improvement: {} as never }], handed: new Map([[id, "2026-12-04"]]), progress: [], live: new Map() });
  assert.deepEqual(workOrder([site("A", "1", 5), site("B", "2", 50), site("Send Fable", "3", 1)]).map((x) => x.ref), ["3", "2", "1"]);
});

test("the sitemap checklist lists each site once and reports confirmation once", () => {
  const w = [{ key: "open:1", line: "A" }, { key: "open:2", line: "B" }];
  const first = ownerChecklist(w, [], new Set());
  assert.deepEqual(first.keys, ["open:1", "open:2"]);
  assert.equal(ownerChecklist(w, [], new Set(first.keys)).text, "");
  const later = ownerChecklist([w[1]!], [{ key: "done:1", line: "A (confirmed)" }], new Set(first.keys));
  assert.ok(later.text.includes("Done and confirmed: A (confirmed)") && !later.text.includes("[ ]"));
});
