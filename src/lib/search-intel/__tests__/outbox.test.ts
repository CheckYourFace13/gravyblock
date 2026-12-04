import { test } from "node:test";
import assert from "node:assert/strict";
import { nextStep, OUTBOX_MAX_ATTEMPTS, type PartState } from "../outbox";

const now = new Date("2026-12-04T03:00:00Z");
const ago = (min: number) => new Date(now.getTime() - min * 60_000);
const sent = (min: number): PartState => ({ status: "sent", attempts: 1, sentAt: ago(min), updatedAt: ago(min) });
const row = (status: string, min: number, attempts = 1): PartState => ({ status, attempts, sentAt: null, updatedAt: ago(min) });

test("a restart resumes at the first unsent part, in order, with spacing", () => {
  assert.deepEqual(nextStep([null, null], now), { action: "send", part: 0 });
  assert.equal(nextStep([sent(2), null], now).action, "wait");
  assert.deepEqual(nextStep([sent(6), null, null], now), { action: "send", part: 1 });
  assert.deepEqual(nextStep([sent(20), sent(14)], now), { action: "finish" });
});

test("failures retry a bounded number of times and an unconfirmed send is never repeated too late", () => {
  assert.equal(nextStep([row("failed", 3)], now).action, "wait");
  assert.equal(nextStep([row("failed", 11)], now).action, "send");
  assert.equal(nextStep([row("failed", 11, OUTBOX_MAX_ATTEMPTS)], now).action, "failed");
  assert.equal(nextStep([row("sending", 5)], now).action, "wait");
  assert.equal(nextStep([row("sending", 16)], now).action, "send");
  assert.equal(nextStep([row("sending", 21 * 60)], now).action, "failed");
  assert.equal(nextStep([row("suppressed", 1), null], now).action, "failed");
});
