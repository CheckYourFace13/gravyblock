/**
 * Durable delivery for a one-time multi-part GrokBot report. The composed parts are stored first (one `jobs` row), then the always-running worker sends them one
 * at a time, so nothing depends on a terminal, a script or an assistant session staying alive. Progress is the delivery row per part: a restart resumes at the
 * first unsent part, a failed part is retried a bounded number of times, and a final failure is recorded with its reason. The same idempotency key goes to Resend.
 */
import { attachInstructions } from "./handoff-state";
import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { recordBaseline } from "./followup";
import { containsSensitive, grokbotConfig, sendViaResend, type SendFn } from "./grokbot";
import { logRecommendationEvent } from "./recommendations";

export const OUTBOX_GAP_MS = 5 * 60_000;
export const OUTBOX_MAX_ATTEMPTS = 6;
const RETRY_MS = 10 * 60_000;
const STALE_SENDING_MS = 15 * 60_000;
/** Resend keeps an idempotency key for 24 hours; an unconfirmed send older than this is not repeated, because it could arrive twice. */
const UNSAFE_REPEAT_MS = 20 * 3_600_000;

export type Outbox = {
  /** unique for this report; part keys are `<key>:part:<n>` */
  key: string;
  parts: Array<{ subject: string; text: string }>;
  recommendations: Array<{ id: string; businessId: string }>;
  note: string;
  baselineLabel: string;
};

export type PartState = { status: string; attempts: number; sentAt: Date | null; updatedAt: Date } | null;
export type Step = { action: "send"; part: number } | { action: "wait"; part: number; reason: string } | { action: "failed"; part: number; reason: string } | { action: "finish" };

/** What to do now, from the delivery rows alone (parts are numbered from 0 and always go out in order). */
export function nextStep(parts: PartState[], now: Date, gapMs = OUTBOX_GAP_MS): Step {
  const part = parts.findIndex((p) => p?.status !== "sent");
  if (part === -1) return { action: "finish" };
  const prev = part > 0 ? parts[part - 1] : null;
  if (prev?.sentAt && now.getTime() - prev.sentAt.getTime() < gapMs) return { action: "wait", part, reason: "spacing after the previous part" };
  const p = parts[part];
  if (!p || p.status === "pending") return { action: "send", part };
  const age = now.getTime() - p.updatedAt.getTime();
  if (p.status === "sending") {
    if (age < STALE_SENDING_MS) return { action: "wait", part, reason: "a send is in flight" };
    if (age > UNSAFE_REPEAT_MS) return { action: "failed", part, reason: "an unconfirmed send is too old to repeat safely; check the provider before resending" };
  } else if (p.status !== "failed") return { action: "failed", part, reason: `delivery is marked ${p.status}` };
  if (p.attempts >= OUTBOX_MAX_ATTEMPTS) return { action: "failed", part, reason: `gave up after ${p.attempts} attempts` };
  if (p.status === "failed" && age < RETRY_MS) return { action: "wait", part, reason: "retry not due yet" };
  return { action: "send", part };
}

const rowsOf = <T>(r: unknown) => r as unknown as T[];

/** Stores a report for delivery. Refuses sensitive content; storing the same key again changes nothing. */
export async function enqueueOutbox(o: Outbox): Promise<{ queued: boolean; reason?: string }> {
  const db = getDb();
  if (!db) return { queued: false, reason: "database unavailable" };
  if (!o.parts.length || o.parts.some((p) => containsSensitive(p.text))) return { queued: false, reason: "empty or sensitive content" };
  const [have] = rowsOf<{ status: string }>(await db.execute(sql`select status from jobs where type = 'grokbot_outbox' and payload->>'key' = ${o.key} limit 1`));
  if (have) return { queued: false, reason: `already stored (${have.status})` };
  await db.execute(sql`insert into jobs (type, status, payload) values ('grokbot_outbox', 'pending', ${JSON.stringify(o)}::jsonb)`);
  return { queued: true };
}

async function partStates(o: Outbox): Promise<PartState[]> {
  const db = getDb()!;
  const rows = rowsOf<{ k: string; status: string; attempts: number; sent_at: string | null; updated_at: string }>(await db.execute(sql`select idempotency_key k, status, attempts, sent_at, updated_at from grokbot_deliveries where idempotency_key like ${`${o.key}:part:%`}`));
  return o.parts.map((_, n) => {
    const r = rows.find((x) => x.k === `${o.key}:part:${n + 1}`);
    return r ? { status: r.status, attempts: Number(r.attempts), sentAt: r.sent_at ? new Date(r.sent_at) : null, updatedAt: new Date(r.updated_at) } : null;
  });
}

/** After the last part: record it against the recommendations, take the measurement baseline and let immediate notifications resume. Each step happens once. */
async function finishOutbox(o: Outbox) {
  const db = getDb()!;
  for (const r of o.recommendations) {
    const [seen] = rowsOf<{ n: number }>(await db.execute(sql`select count(*)::int n from search_recommendation_events where recommendation_id = ${r.id}::uuid and type = 'sent_to_grokbot' and note = ${o.note}`));
    if (Number(seen?.n ?? 0)) continue;
    await db.execute(sql`update search_recommendations set copied_at = coalesce(copied_at, now()), copy_count = copy_count + 1 where id = ${r.id}::uuid`);
    await logRecommendationEvent(r.id, r.businessId, "sent_to_grokbot", { note: o.note });
  }
  for (const p of o.parts) await attachInstructions(p.text, new Date()).catch(() => 0);
  const [base] = rowsOf<{ n: number }>(await db.execute(sql`select count(*)::int n from jobs where type = 'search_baseline' and payload->>'label' = ${o.baselineLabel}`));
  if (!Number(base?.n ?? 0)) await recordBaseline(o.baselineLabel);
  const [mark] = rowsOf<{ n: number }>(await db.execute(sql`select count(*)::int n from jobs where type = 'search_intel_baseline_complete' and payload->>'key' = ${o.key}`));
  if (!Number(mark?.n ?? 0)) await db.execute(sql`insert into jobs (type, status, payload) values ('search_intel_baseline_complete', 'completed', ${JSON.stringify({ key: o.key, note: `${o.note}; only later occurrences are emailed individually` })}::jsonb)`);
}

/** One scheduler pass: at most one part per stored report. Safe to call as often as wanted. */
export async function outboxTick(now = new Date(), opts: { send?: SendFn; gapMs?: number } = {}): Promise<Array<{ key: string; step: string; part?: number; detail?: string }>> {
  const db = getDb();
  if (!db) return [];
  const out: Array<{ key: string; step: string; part?: number; detail?: string }> = [];
  const pending = rowsOf<{ id: string; payload: Outbox }>(await db.execute(sql`select id, payload from jobs where type = 'grokbot_outbox' and status = 'pending' order by created_at`));
  const cfg = grokbotConfig();
  for (const job of pending) {
    const o = job.payload;
    const step = nextStep(await partStates(o), now, opts.gapMs);
    if (step.action === "finish") {
      await finishOutbox(o);
      await db.execute(sql`update jobs set status = 'completed' where id = ${job.id}::uuid`);
      out.push({ key: o.key, step: "completed" });
    } else if (step.action === "failed") {
      await db.execute(sql`update jobs set status = 'failed', payload = payload || ${JSON.stringify({ failure: `part ${step.part + 1}: ${step.reason}`, failedAt: now.toISOString() })}::jsonb where id = ${job.id}::uuid`);
      out.push({ key: o.key, step: "failed", part: step.part + 1, detail: step.reason });
    } else if (step.action === "send" && !cfg.paused) {
      const key = `${o.key}:part:${step.part + 1}`;
      const p = o.parts[step.part]!;
      await db.execute(sql`insert into grokbot_deliveries (occurrence, idempotency_key, kind, status, subject) values (1, ${key}, 'special_audit', 'pending', ${p.subject}) on conflict (idempotency_key) do nothing`);
      const [claimed] = rowsOf<{ id: string }>(await db.execute(sql`update grokbot_deliveries set status = 'sending', attempts = attempts + 1, updated_at = now()
        where idempotency_key = ${key} and attempts < ${OUTBOX_MAX_ATTEMPTS} and (status in ('pending', 'failed') or (status = 'sending' and updated_at < now() - interval '15 minutes')) returning id`));
      if (!claimed) continue;
      const r = await (opts.send ?? sendViaResend)({ to: cfg.to, from: cfg.from, subject: p.subject, text: p.text, html: "", idempotencyKey: key });
      if (r.ok) await db.execute(sql`update grokbot_deliveries set status = 'sent', sent_at = now(), resend_email_id = ${r.id ?? null}, last_error = null, updated_at = now() where id = ${claimed.id}::uuid`);
      else await db.execute(sql`update grokbot_deliveries set status = 'failed', last_error = ${r.error ?? "send failed"}, updated_at = now() where id = ${claimed.id}::uuid`);
      out.push({ key: o.key, step: r.ok ? "sent" : "send failed", part: step.part + 1, detail: r.ok ? r.id : r.error });
    }
  }
  return out;
}
