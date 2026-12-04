/**
 * GravyBlock background worker — runs alongside the Next.js app on VPS.
 *
 * Start via PM2 (see ecosystem.config.js):
 *   pm2 start ecosystem.config.js
 *
 * Or standalone:
 *   npx tsx src/worker/index.ts
 *
 * What it does on each tick (every WORKER_INTERVAL_MS, default 15 min):
 *   1. Processes up to JOBS_PER_TICK pending recurring snapshot jobs
 *   2. For each active paid business with queued content, publishes one item
 *   3. Daily (8am UTC): sends owner report to chris@gravyblock.com
 *   4. Monday (9am UTC): sends weekly upsell emails to paid non-Agency subscribers
 *   5. Every tick: processes 7-day lead nurture drip for unconverted scan leads
 */

import { fullAccessWhere } from "@/lib/entitlement";
import { eq, and, inArray, gte, lte, count, ne } from "drizzle-orm";
import { runPendingRecurringSnapshotJobs, executeContentPublishPath, backfillMissingRecurringJobs } from "@/lib/autopilot/executor";
import { getDb, businesses, contentQueue, jobs } from "@/lib/db";
import { queueContentForBusiness } from "@/lib/content-gen/queue-content";
import { sendDailyOwnerReport } from "@/lib/email/daily-owner-report";
import { sendWeeklyHouseReport } from "@/lib/email/weekly-house-report";
import { generateMissingSearchIntel, runDailySearchIntel } from "@/lib/search-intel";
import { listEligibleCustomers } from "@/lib/search-intel/gather";
import { runFollowups } from "@/lib/search-intel/followup";
import { listHouseAccounts } from "@/lib/house";
import { processGrokbotQueue } from "@/lib/search-intel/grokbot";
import { weeklyAuditTick } from "@/lib/search-intel/weekly-audit";
import { backfillScanClassification, markInternalBusinesses } from "@/lib/reporting/classification";
import { sendWeeklyUpsellEmails } from "@/lib/email/weekly-upsell";
import { runLeadDripBatch } from "@/lib/email/lead-drip";
import { runOnboardingBatch } from "@/lib/email/onboarding";
import { runTestimonialRequestBatch } from "@/lib/email/testimonial-request";
import { runReviewRequestBatch } from "@/lib/email/review-request";
import { runAutoConfigBatch } from "@/lib/setup/auto-config";
import { runOnboardingPipelineBatch, runHouseAccountCanaryPipeline } from "@/lib/setup/onboarding-pipeline";
import { runMonthlyDigestBatch } from "@/lib/email/monthly-digest";
import { runAbandonedCheckoutBatch } from "@/lib/email/abandoned-checkout";
import { runLeadReengagementBatch } from "@/lib/email/lead-reengagement";
import { runCitationAuditBatch } from "@/lib/citations/citation-audit";
import { runMultiPlatformReviewBatch } from "@/lib/reviews/platform-sync";
import { runLlmProbeBatch } from "@/lib/ai-visibility/llm-probes";
import { runAuthorityBatch } from "@/lib/authority/engine";
import { runTruthRefreshBatch } from "@/lib/truth";
import { runExistingPageSeoBatch } from "@/lib/seo/existing-pages";
import { runAutoRepairBatch } from "@/lib/watchdog/auto-repair";
import { runCompetitorGapBatch } from "@/lib/competitors/gap-engine";
import { runAeoActionBatch, runAeoRecheckBatch } from "@/lib/ai-visibility/aeo-actions";
import { runConnectionReadinessBatch } from "@/lib/onboarding/connection-readiness";
import { runBasicSeoBatch, verifyBasicSeoActions } from "@/lib/seo/basic-autopilot";
import { ensureInboundReceiving } from "@/lib/authority/inbound-setup";
import { autoConnectManagedSites } from "@/lib/site-publish/adapters";
import { prepareProofCandidates, generateCaseStudies } from "@/lib/proof/sales";
import { expireStaleOpportunities } from "@/lib/opportunities/queue";
import { runCanaryAssertionsBatch } from "@/lib/canary/assertions";
import { runTruthOpportunitiesBatch, invalidateStaleTruthOpportunities } from "@/lib/opportunities/truth-opportunities";
import { runAuthorityDiscoveryLoopsBatch } from "@/lib/authority/engine";
import { scanCrossEngineOpportunitiesBatch } from "@/lib/opportunities/scan";
import { evaluateMeasurementPlans } from "@/lib/opportunities/evaluate";
import { runOrchestratorBatch } from "@/lib/opportunities/orchestrator";
import { runSiteWatchdogBatch } from "@/lib/watchdog/site-watchdog";
import { runCitationEngineBatch } from "@/lib/citations/engine";
import { runRepurposeBatch } from "@/lib/content-gen/repurpose";
import { runGbpQaOptimizerBatch } from "@/lib/gbp/qa-optimizer";
import { runDirectoryProfileBatch } from "@/lib/directories/profile-generator";
import { runRedditPostingBatch } from "@/lib/social/reddit-poster";
import { runFacebookPostingBatch } from "@/lib/social/facebook-poster";
import { runRankTrackingBatch } from "@/lib/seo/rank-tracker";
import { runLocalPackTrackingBatch } from "@/lib/seo/local-pack-tracker";
import { runOutreachBatch } from "@/lib/outreach/run-outreach-batch";
import { getTodaysOutreachTarget } from "@/lib/outreach/outreach-calendar";
import { runFollowupOutreachBatch } from "@/lib/outreach/run-followup-batch";
import { coldOutreachPauseState } from "@/lib/outreach/cold-pause";
import { runBreakupOutreachBatch } from "@/lib/outreach/run-breakup-batch";
import { runGbpReviewReplyBatch } from "@/lib/gbp/review-responder";
import { ensureResendWebhookRegistered } from "@/lib/integrations/resend-setup";
import { runGbpPhotoUploadBatch } from "@/lib/gbp/photo-uploader";
import { runListingWatchdogBatch } from "@/lib/gbp/listing-watchdog";
import { runReviewSpotlightBatch } from "@/lib/social/review-spotlight";
import { runHouseFleetTick, runHouseWatchdog, runRequestedHouseCycles, runRequestedSelfTests, runRequestedWatchdog } from "@/lib/house";
import { consumeHouseWake } from "@/lib/house/wake";
import { isConserving, sampleDbLoad } from "@/lib/db-guard";

// The serverless Postgres only sleeps after ~5 idle minutes, so a 15-minute tick that works for several minutes kept it
// awake nearly 24/7 (about 89% of the month's compute allowance in 15 days). Every job here is hour-gated, daily or
// weekly, so a 30-minute floor does the same work with half the wake-ups.
const MIN_WORKER_INTERVAL_MS = 30 * 60 * 1000;
const WORKER_INTERVAL_MS = Math.max(Number(process.env.WORKER_INTERVAL_MS ?? MIN_WORKER_INTERVAL_MS), MIN_WORKER_INTERVAL_MS);
const JOBS_PER_TICK = Number(process.env.JOBS_PER_TICK ?? 5);
const CONTENT_PER_TICK = Number(process.env.CONTENT_PER_TICK ?? 3);

const CONTENT_GEN_PER_TICK = 3;
const PAID_TIERS_FOR_CONTENT = ["starter", "growth", "pro", "agency", "base", "managed", "entry"];

async function processContentGeneration() {
  const db = getDb();
  if (!db) return;

  // Find paid businesses that currently have zero queued content items
  const allPaidBizIds = await db
    .select({ id: businesses.id })
    .from(businesses)
    .where(and(fullAccessWhere(), ne(businesses.accountType, "house"))) // house accounts are read-only: no content is generated for their sites
    .limit(100);

  if (allPaidBizIds.length === 0) return;

  // For each candidate, check their queue depth; collect those with none queued
  const candidates: string[] = [];
  for (const row of allPaidBizIds) {
    if (candidates.length >= CONTENT_GEN_PER_TICK) break;
    const [countRow] = await db
      .select({ count: count() })
      .from(contentQueue)
      .where(and(eq(contentQueue.businessId, row.id), eq(contentQueue.status, "queued")));
    if ((countRow?.count ?? 0) === 0) {
      candidates.push(row.id);
    }
  }

  for (const businessId of candidates) {
    try {
      const result = await queueContentForBusiness(businessId);
      if (result.queued > 0) {
        console.info("[worker] content generation queued", { businessId, queued: result.queued });
      }
    } catch (error) {
      console.error("[worker] content generation failed", {
        businessId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}

async function processContentQueue() {
  const db = getDb();
  if (!db) return;

  const withQueued = await db
    .selectDistinct({ businessId: contentQueue.businessId })
    .from(contentQueue)
    .where(eq(contentQueue.status, "queued"))
    .limit(CONTENT_PER_TICK);

  const paidTiers = ["starter", "growth", "pro", "agency", "base", "managed", "entry"];

  for (const row of withQueued) {
    if (!row.businessId) continue;
    const [biz] = await db
      .select({ planTier: businesses.planTier })
      .from(businesses)
      .where(and(eq(businesses.id, row.businessId), fullAccessWhere(), ne(businesses.accountType, "house")))
      .limit(1);
    if (!biz) continue;

    try {
      const result = await executeContentPublishPath(row.businessId);
      console.info("[worker] content publish", { businessId: row.businessId, ...result });
    } catch (error) {
      console.error("[worker] content publish failed", {
        businessId: row.businessId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}

async function hasJobRunToday(jobType: string): Promise<boolean> {
  const db = getDb();
  if (!db) return false;
  const todayStart = new Date();
  todayStart.setUTCHours(0, 0, 0, 0);
  const [row] = await db
    .select({ id: jobs.id })
    .from(jobs)
    .where(and(eq(jobs.type, jobType), gte(jobs.createdAt, todayStart)))
    .limit(1);
  return Boolean(row);
}

async function hasJobRunThisWeek(jobType: string): Promise<boolean> {
  const db = getDb();
  if (!db) return false;
  const weekStart = new Date();
  weekStart.setUTCHours(0, 0, 0, 0);
  weekStart.setUTCDate(weekStart.getUTCDate() - weekStart.getUTCDay()); // Sunday
  const [row] = await db
    .select({ id: jobs.id })
    .from(jobs)
    .where(and(eq(jobs.type, jobType), gte(jobs.createdAt, weekStart)))
    .limit(1);
  return Boolean(row);
}

async function hasJobEverRun(jobType: string): Promise<boolean> {
  const db = getDb();
  if (!db) return false;
  const [row] = await db.select({ id: jobs.id }).from(jobs).where(eq(jobs.type, jobType)).limit(1);
  return Boolean(row);
}

async function recordWorkerJob(jobType: string, payload?: Record<string, unknown>) {
  const db = getDb();
  if (!db) return;
  await db.insert(jobs).values({ type: jobType, status: "completed", payload: payload ?? {} });
}

/** Daily, before the owner report: classify internal accounts and older scans. Idempotent, never deletes, and separate from rendering any report. */
async function maybeClassifyReporting() {
  if (new Date().getUTCHours() !== 7) return;
  if (await hasJobRunToday("reporting_classification_batch")) return;
  try {
    const marked = await markInternalBusinesses();
    const scans = await backfillScanClassification();
    await recordWorkerJob("reporting_classification_batch", { marked, scans });
  } catch (error) {
    console.error("[worker] reporting classification failed", { error: error instanceof Error ? error.message : String(error) });
  }
}

async function maybeSendDailyReport() {
  const nowHour = new Date().getUTCHours();
  if (nowHour < 8 || nowHour > 9) return; // only fire in the 8am UTC window
  if (await hasJobRunToday("daily_owner_report")) return;
  try {
    const ok = await sendDailyOwnerReport();
    if (ok) {
      await recordWorkerJob("daily_owner_report");
      console.info("[worker] daily owner report sent");
    }
  } catch (error) {
    console.error("[worker] daily report failed", { error: error instanceof Error ? error.message : String(error) });
  }
}

/** Sends queued GrokBot recommendation emails (daily cap, retry backoff and idempotency live in processGrokbotQueue). A no-op until the owner activates it. */
async function maybeProcessGrokbotQueue() {
  try {
    const r = await processGrokbotQueue();
    if (r.sent || r.failed || r.suppressed) console.info("[worker] grokbot recommendation emails", r);
  } catch (error) {
    console.error("[worker] grokbot queue failed", { error: error instanceof Error ? error.message : String(error) });
  }
}

/**
 * Daily change detection for the house sites (no email, no notification): from 08:00 UTC, three sites per pass, once per site per UTC day. It refreshes the persistent
 * recommendations from the latest Search Console data, re-checks completed work on the live pages (read only) and measures matured outcomes. The weekly report and the
 * one Friday email are separate and unchanged.
 */
async function maybeRunDailySearchIntel() {
  const now = new Date();
  if (now.getUTCHours() < 8) return;
  const db = getDb();
  if (!db) return;
  try {
    const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const done = new Set((await db.select({ b: jobs.businessId }).from(jobs).where(and(eq(jobs.type, "search_intel_daily"), gte(jobs.createdAt, dayStart)))).map((r) => r.b));
    // every house account, then any paying customer with its own Search Console connected (stored for that account only; nothing is emailed to customers)
    const todo = [...(await listHouseAccounts()), ...(await listEligibleCustomers())].filter((h) => !done.has(h.id)).slice(0, 3);
    for (const h of todo) {
      const r = await runDailySearchIntel(h.id, now).catch((e) => ({ ok: false, reason: e instanceof Error ? e.message : String(e) }));
      await db.insert(jobs).values({ businessId: h.id, type: "search_intel_daily", status: r.ok ? "completed" : "failed", payload: r as Record<string, unknown> });
    }
  } catch (error) {
    console.error("[worker] daily search intelligence failed", { error: error instanceof Error ? error.message : String(error) });
  }
}

/**
 * Thursday 20:00 UTC through Friday 13:59 UTC: build each house site's weekly search and competitor report, two sites per pass (read only), so every
 * site report exists before the Friday email goes out. Each site is generated once per week; a missing one is retried on the next pass.
 */
async function maybeGenerateSearchIntel() {
  const now = new Date();
  const day = now.getUTCDay();
  const hour = now.getUTCHours();
  if (!((day === 4 && hour >= 20) || (day === 5 && hour < 14))) return;
  try {
    const r = await generateMissingSearchIntel(now, 2);
    if (r.generated.length) console.info("[worker] search intelligence generated", r);
  } catch (error) {
    console.error("[worker] search intelligence failed", { error: error instanceof Error ? error.message : String(error) });
  }
}

/** Friday, 14:00 to 15:59 UTC (9 to 11 am Central): the one consolidated House Accounts growth report, once per week, to the owner only. */
async function maybeSendWeeklyHouseReport() {
  const now = new Date();
  if (now.getUTCDay() !== 5 || now.getUTCHours() < 14 || now.getUTCHours() > 15) return;
  if (await hasJobRunThisWeek("house_weekly_report")) return;
  try {
    if (await sendWeeklyHouseReport()) {
      await recordWorkerJob("house_weekly_report");
      console.info("[worker] weekly house accounts report sent");
    }
  } catch (error) {
    console.error("[worker] weekly house report failed", { error: error instanceof Error ? error.message : String(error) });
  }
}

async function maybeSendQuarterlyUpsell() {
  // Paid subscribers are NOT hard-sold. We nudge an upgrade at most once per
  // quarter, and only to tiers below Pro (handled inside sendWeeklyUpsellEmails
  // via NEXT_TIER, which is null for pro/agency). Non-subscribers are nurtured
  // through the separate lead-drip / abandoned-checkout flows instead.
  const now = new Date();
  if (now.getUTCDay() !== 1) return; // Monday only
  const nowHour = now.getUTCHours();
  if (nowHour < 9 || nowHour > 10) return; // 9am UTC window

  // Quarterly cadence: skip if we've run an upsell batch in the last 90 days.
  const db = getDb();
  if (db) {
    const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    const [recent] = await db
      .select({ id: jobs.id })
      .from(jobs)
      .where(and(eq(jobs.type, "quarterly_upsell_batch"), gte(jobs.createdAt, ninetyDaysAgo)))
      .limit(1);
    if (recent) return;
  }

  try {
    const result = await sendWeeklyUpsellEmails(); // targets below-Pro subscribers only
    await recordWorkerJob("quarterly_upsell_batch", result);
    console.info("[worker] quarterly upsell emails", result);
  } catch (error) {
    console.error("[worker] quarterly upsell failed", { error: error instanceof Error ? error.message : String(error) });
  }
}

async function maybeSendMonthlyDigest() {
  const now = new Date();
  if (now.getUTCDate() !== 1) return; // 1st of month only
  const nowHour = now.getUTCHours();
  if (nowHour < 9 || nowHour > 10) return; // 9am UTC window
  if (await hasJobRunToday("monthly_digest_batch")) return;
  try {
    const result = await runMonthlyDigestBatch();
    if (result.sent > 0) {
      await recordWorkerJob("monthly_digest_batch", result);
      console.info("[worker] monthly digest emails sent", result);
    }
  } catch (error) {
    console.error("[worker] monthly digest failed", { error: error instanceof Error ? error.message : String(error) });
  }
}

async function hasJobRunThisMonth(jobType: string): Promise<boolean> {
  const db = getDb();
  if (!db) return false;
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);
  const [row] = await db
    .select({ id: jobs.id })
    .from(jobs)
    .where(and(eq(jobs.type, jobType), gte(jobs.createdAt, monthStart)))
    .limit(1);
  return Boolean(row);
}

async function maybeCitationAudit() {
  if (await hasJobRunThisMonth("citation_audit_batch")) return;
  try {
    const result = await runCitationAuditBatch(5);
    if (result.audited > 0) {
      await recordWorkerJob("citation_audit_batch", result);
      console.info("[worker] citation audit batch", result);
    }
  } catch (error) {
    console.error("[worker] citation audit failed", { error: error instanceof Error ? error.message : String(error) });
  }
}

/**
 * Cold outreach — weekdays: 3 windows × up to 10 emails = up to 30/day
 *                 weekends: restaurants only, 2 windows × up to 10 = up to 20/day
 * Settings (paused, emailsPerBatch, etc.) are read from the DB via admin UI.
 */

// Weekend sends at 14:00-18:00 UTC = 10am-2pm ET — when owner-operators of
// weekend-open businesses (restaurants, salons, barbers, auto shops) check email
const WEEKEND_RESTAURANT_TARGETS = [
  { windowKey: "sat_morning",   day: 6, hour: 14, city: "Houston",   state: "TX", industry: "restaurant",  industryLabel: "restaurant" },
  { windowKey: "sat_midday",    day: 6, hour: 16, city: "Phoenix",   state: "AZ", industry: "salon",       industryLabel: "salon" },
  { windowKey: "sat_afternoon", day: 6, hour: 18, city: "Chicago",   state: "IL", industry: "auto-repair", industryLabel: "auto repair shop" },
  { windowKey: "sun_morning",   day: 0, hour: 14, city: "Miami",     state: "FL", industry: "restaurant",  industryLabel: "restaurant" },
  { windowKey: "sun_midday",    day: 0, hour: 16, city: "Atlanta",   state: "GA", industry: "salon",       industryLabel: "salon" },
  { windowKey: "sun_afternoon", day: 0, hour: 18, city: "Nashville", state: "TN", industry: "restaurant",  industryLabel: "restaurant" },
];

async function runColdOutreachWindow(
  windowKey: string,
  calendarOffset: number,
  hour: number,
  overrideTarget?: { city: string; state: string; industry: string; industryLabel: string },
  emailsPerBatch = 25,
) {
  const now = new Date();
  if (now.getUTCHours() < hour || now.getUTCHours() > hour + 1) return;
  if (await hasJobRunToday(`cold_outreach_${windowKey}`)) return;
  // While unsolicited outreach is paused, do not even search for new prospects (the send boundary would refuse them anyway).
  if ((await coldOutreachPauseState()).paused) return;

  let target: { city: string; state: string; industry: string; industryLabel: string };
  if (overrideTarget) {
    target = overrideTarget;
  } else {
    const { getOutreachTargetForOffset } = await import("@/lib/outreach/outreach-calendar");
    target = getOutreachTargetForOffset(calendarOffset);
  }

  // The fixed UTC hour above is only a sensible business hour for SOME of
  // the timezones this calendar rotates through — verify against the
  // actual target's local clock (DST-aware) rather than assume. Skips
  // rather than sends at (e.g.) 6am Pacific just because it's 9am Eastern.
  const { isReasonableLocalSendHour, localHourForState } = await import("@/lib/outreach/timezone");
  if (!isReasonableLocalSendHour(target.state)) {
    console.info(`[worker] cold outreach [${windowKey}] skipped — outside local business hours for ${target.city}, ${target.state}`, {
      localHour: localHourForState(target.state),
    });
    return;
  }

  const { checkOutreachHealth } = await import("@/lib/outreach/outreach-health");
  const health = await checkOutreachHealth();
  if (!health.healthy) {
    console.error(`[worker] cold outreach [${windowKey}] skipped — health check failed`, { reason: health.reason });
    return;
  }

  const { getRemainingColdRampBudget } = await import("@/lib/outreach/send-budget");
  const remainingBudget = await getRemainingColdRampBudget();
  if (remainingBudget <= 0) {
    console.info(`[worker] cold outreach [${windowKey}] skipped — daily ramp/shared budget exhausted`);
    return;
  }
  const effectiveCap = Math.min(emailsPerBatch, remainingBudget);

  try {
    const result = await runOutreachBatch({
      city: target.city,
      state: target.state,
      industry: target.industry,
      industryLabel: target.industryLabel,
      maxEmails: effectiveCap,
    });
    await recordWorkerJob(`cold_outreach_${windowKey}`, { ...result, ...target, window: windowKey });
    await recordWorkerJob("cold_outreach_batch", { ...result, ...target, window: windowKey });
    console.info(`[worker] cold outreach [${windowKey}]`, { sent: result.sent, target: `${target.industry} in ${target.city}` });
  } catch (error) {
    console.error(`[worker] cold outreach [${windowKey}] failed`, {
      error: error instanceof Error ? error.message : String(error), target,
    });
  }
}

async function maybeSendColdOutreach() {
  // Read settings from DB (admin-controlled)
  const { getOutreachSettings } = await import("@/app/admin/(dashboard)/outreach/actions");
  const settings = await getOutreachSettings().catch(() => ({
    emailsPerBatch: 25, paused: false, weekdayEnabled: true, weekendRestaurantsEnabled: true,
  }));

  if (settings.paused) return;

  const now = new Date();
  const day = now.getUTCDay(); // 0=Sun, 6=Sat

  // ── WEEKDAYS: 4 windows hitting different city+industry combos ──
  // 4 × 25 = ~100 emails/day on weekdays (owner requested max volume;
  // circuit breaker above auto-pauses on bounce spikes)
  // Windows in UTC chosen to land in US business hours:
  // 13:00 UTC = 9am ET / 6am PT · 15:00 = 11am ET / 8am PT
  // 17:00 = 1pm ET / 10am PT  · 19:00 = 3pm ET / 12pm PT
  // Offsets are evenly spaced across the 100-slot calendar (see
  // OUTREACH_WINDOW_OFFSETS) so each window covers different combos and,
  // over a full cycle, no city+industry pair gets re-emailed until the
  // other 99 slots have already gone out.
  if (settings.weekdayEnabled && day >= 1 && day <= 5) {
    const { OUTREACH_WINDOW_OFFSETS } = await import("@/lib/outreach/outreach-calendar");
    await runColdOutreachWindow("morning",   OUTREACH_WINDOW_OFFSETS.morning,   13, undefined, settings.emailsPerBatch);
    await runColdOutreachWindow("midday",    OUTREACH_WINDOW_OFFSETS.midday,    15, undefined, settings.emailsPerBatch);
    await runColdOutreachWindow("afternoon", OUTREACH_WINDOW_OFFSETS.afternoon, 17, undefined, settings.emailsPerBatch);
    await runColdOutreachWindow("evening",   OUTREACH_WINDOW_OFFSETS.evening,   19, undefined, settings.emailsPerBatch);
  }

  // ── WEEKENDS: weekend-open verticals (restaurants, salons, auto) ──
  if (settings.weekendRestaurantsEnabled && (day === 0 || day === 6)) {
    for (const wt of WEEKEND_RESTAURANT_TARGETS) {
      if (wt.day === day) {
        await runColdOutreachWindow(wt.windowKey, 0, wt.hour, wt, settings.emailsPerBatch);
      }
    }
  }
}

async function maybeSendReviewRequests() {
  const now = new Date();
  if (now.getUTCDay() !== 3) return; // Wednesday only
  const nowHour = now.getUTCHours();
  if (nowHour < 10 || nowHour > 11) return; // 10am UTC window
  if (await hasJobRunThisWeek("review_request_batch")) return;
  try {
    const result = await runReviewRequestBatch();
    if (result.sent > 0) {
      await recordWorkerJob("review_request_batch", result);
      console.info("[worker] review request emails sent", result);
    }
  } catch (error) {
    console.error("[worker] review request batch failed", { error: error instanceof Error ? error.message : String(error) });
  }
}

async function ensureSelfBusinessQueued() {
  // If GravyBlock is registered as its own customer, make sure it always has content queued
  // GravyBlock's own account is a house account and therefore read-only: the House engine no longer generates or
  // publishes content for gravyblock.com (intentional development by a person is separate).
  if (process.env.GRAVYBLOCK_SELF_CONTENT_ENGINE !== "on") return;
  const selfId = process.env.GRAVYBLOCK_SELF_BUSINESS_ID;
  if (!selfId) return;
  const db = getDb();
  if (!db) return;
  try {
    const [countRow] = await db
      .select({ count: count() })
      .from(contentQueue)
      .where(and(eq(contentQueue.businessId, selfId), eq(contentQueue.status, "queued")));
    if ((countRow?.count ?? 0) === 0) {
      const result = await queueContentForBusiness(selfId);
      if (result.queued > 0) {
        console.info("[worker] self-business content queued", { queued: result.queued });
      }
    }
  } catch (err) {
    console.error("[worker] self-business queue failed", { error: err instanceof Error ? err.message : String(err) });
  }
}

async function tick() {
  const startedAt = new Date().toISOString();
  // One cheap read of the database's own counters; trips "conserve" (optional house work paused) if load suddenly runs far above normal.
  const load = await sampleDbLoad().catch(() => null);
  if (load?.conserving) console.warn("[worker] db load guard: conserving optional house work", load);
  console.info("[worker] tick start", { startedAt, jobsPerTick: JOBS_PER_TICK });

  // One-time: retire work items from the old template engine before any new work is planned.
  try {
    const { runLegacyCleanupOnce, runLegacyCleanupV2Once, runLegacyCleanupV3Once } = await import("@/lib/autopilot/legacy-cleanup");
    const cleanup = await runLegacyCleanupOnce();
    if (cleanup.ran) console.info("[worker] legacy cleanup", cleanup);
    const cleanup2 = await runLegacyCleanupV2Once();
    if (cleanup2.ran) console.info("[worker] legacy cleanup v2", cleanup2);
    const cleanup3 = await runLegacyCleanupV3Once();
    if (cleanup3.ran) console.info("[worker] legacy cleanup v3", cleanup3);
  } catch (error) {
    console.error("[worker] legacy cleanup failed", { error: error instanceof Error ? error.message : String(error) });
  }

  try {
    const snapshotResult = await runPendingRecurringSnapshotJobs(JOBS_PER_TICK);
    console.info("[worker] snapshot jobs", snapshotResult);
  } catch (error) {
    console.error("[worker] snapshot jobs failed", { error: error instanceof Error ? error.message : String(error) });
  }

  // Daily safety net: the recurring-refresh chain re-schedules its own next
  // cycle, so any single failure in that step silently ends it forever for
  // that business. Confirmed this happened system-wide — pending recurring
  // jobs hit 0 with businesses frozen for weeks with no automatic recovery.
  if (!(await hasJobRunToday("recurring_job_backfill"))) {
    try {
      const backfillResult = await backfillMissingRecurringJobs();
      await recordWorkerJob("recurring_job_backfill", backfillResult);
      if (backfillResult.scheduled > 0) {
        console.info("[worker] backfilled missing recurring jobs", backfillResult);
      }
    } catch (error) {
      console.error("[worker] recurring job backfill failed", { error: error instanceof Error ? error.message : String(error) });
    }
  }

  try {
    const autoConfigResult = await runAutoConfigBatch(3);
    if (autoConfigResult.configured > 0) {
      console.info("[worker] auto-config generated", autoConfigResult);
    }
  } catch (error) {
    console.error("[worker] auto-config failed", { error: error instanceof Error ? error.message : String(error) });
  }

  // Safety net for the shared onboarding pipeline kicked off (but not
  // awaited) at checkout — catches anyone whose immediate attempt didn't
  // reach automation_ready (process restart mid-checkout, a transient API
  // failure on one component, etc.) so a paid business is never permanently
  // stuck. Resumable per-component: only retries what's still pending.
  try {
    const pipelineResult = await runOnboardingPipelineBatch(3);
    if (pipelineResult.processed > 0) {
      console.info("[worker] onboarding pipeline batch", pipelineResult);
    }
  } catch (error) {
    console.error("[worker] onboarding pipeline batch failed", { error: error instanceof Error ? error.message : String(error) });
  }

  // ONE-TIME: run house accounts through the SAME shared onboarding pipeline
  // a real paying customer's checkout triggers (not just a recurring-refresh
  // fast-forward) so /proof reflects an account that actually exercised the
  // real customer initialization path. Marker-gated so this never repeats.
  if (!(await hasJobEverRun("house_account_canary_pipeline_done"))) {
    try {
      const houseResult = await runHouseAccountCanaryPipeline();
      await recordWorkerJob("house_account_canary_pipeline_done", houseResult);
      console.info("[worker] house account canary pipeline", houseResult);
    } catch (error) {
      console.error("[worker] house account canary pipeline failed", { error: error instanceof Error ? error.message : String(error) });
    }
  }

  try {
    await ensureSelfBusinessQueued();
  } catch (error) {
    console.error("[worker] self-business failed", { error: error instanceof Error ? error.message : String(error) });
  }

  try {
    await processContentGeneration();
  } catch (error) {
    console.error("[worker] content generation failed", { error: error instanceof Error ? error.message : String(error) });
  }

  try {
    await processContentQueue();
  } catch (error) {
    console.error("[worker] content queue failed", { error: error instanceof Error ? error.message : String(error) });
  }

  await maybeClassifyReporting();
  await maybeSendDailyReport();
  await maybeRunDailySearchIntel();
  await runFollowups().catch((e) => console.error("[worker] search follow-up failed", { error: e instanceof Error ? e.message : String(e) }));
  await maybeProcessGrokbotQueue();
  await maybeGenerateSearchIntel();
  await maybeSendWeeklyHouseReport();
  await maybeSendMonthlyDigest();
  await maybeSendQuarterlyUpsell();
  // maybeSendReviewRequests() retired: it emailed paying customers weekly
  // telling them to manually text their last 5 customers for a review — the
  // exact recurring customer labor the real automatic review-request system
  // (connect a booking/invoicing feed once, GravyBlock asks real completed
  // customers itself) now replaces. Left disabled rather than deleted so the
  // history of why is visible; see src/lib/email/review-request.ts.
  await maybeSendColdOutreach();

  // Defense-in-depth: independently re-verify no real send bypassed the
  // pause in the last 24h, regardless of whether the guard was called.
  try {
    const { checkForPauseIntegrityViolations } = await import("@/lib/outreach/pause-guard");
    const result = await checkForPauseIntegrityViolations();
    if (result.violations > 0) {
      console.error("[worker] OUTREACH PAUSE INTEGRITY CHECK found new violation(s)", result);
    }
  } catch (error) {
    console.error("[worker] pause integrity check failed", { error: error instanceof Error ? error.message : String(error) });
  }

  // Follow-up (#2) and breakup (#3) sequence emails — these must respect the
  // SAME admin pause switch as the initial cold-outreach windows. They did
  // not: maybeSendColdOutreach() above checks settings.paused, but these two
  // blocks ran unconditionally (gated only by time-of-day), so pausing
  // outreach from /admin/outreach never actually stopped already-contacted
  // prospects from receiving real follow-up/breakup emails. Confirmed live:
  // real (isTest=false) sends went out today at 14:14 and 16:14 UTC while
  // outreach was believed fully paused.
  const { getOutreachSettings: getSettingsForSequenceEmails } = await import("@/app/admin/(dashboard)/outreach/actions");
  const sequenceEmailSettings = await getSettingsForSequenceEmails().catch(() => ({
    emailsPerBatch: 25, paused: false, weekdayEnabled: true, weekendRestaurantsEnabled: true,
  }));

  // Follow-up email (#2): free trial offer to prospects who got email #1 3-21 days ago
  // Capped at 20/day, further reduced to whatever's left of the shared
  // 100/day cross-type ceiling (send-budget.ts) — this, breakup, and cold
  // outreach used to each independently cap at their own number with no
  // coordination, meaning all three firing the same day could triple-stack
  // past the real limit regardless of what any single one was set to.
  // Runs at 11:00 UTC — deliberately BEFORE the first new-cold-prospect
  // window (13:00). Priority order for the shared daily budget is
  // suppression/health -> due follow-ups -> due breakup -> new cold
  // prospects with whatever budget remains, so warm existing recipients
  // never get starved by new sends claiming the ceiling first.
  if (!sequenceEmailSettings.paused && new Date().getUTCHours() === 11 && !(await hasJobRunToday("followup_outreach_batch"))) {
    const { checkOutreachHealth } = await import("@/lib/outreach/outreach-health");
    const { getRemainingSharedBudget } = await import("@/lib/outreach/send-budget");
    const health = await checkOutreachHealth();
    const remaining = health.healthy ? await getRemainingSharedBudget() : 0;
    if (!health.healthy) {
      console.error("[worker] followup outreach skipped — health check failed", { reason: health.reason });
    } else if (remaining <= 0) {
      console.info("[worker] followup outreach skipped — shared daily budget exhausted");
    } else {
      try {
        const followupResult = await runFollowupOutreachBatch(Math.min(20, remaining));
        if (followupResult.sent > 0) {
          await recordWorkerJob("followup_outreach_batch", followupResult);
          console.info("[worker] followup outreach emails sent", followupResult);
        }
      } catch (error) {
        console.error("[worker] followup outreach failed", { error: error instanceof Error ? error.message : String(error) });
      }
    }
  }

  // Breakup email (#3): final "closing your file" touch, 5-30 days after email #2
  // Capped at 10/day, further reduced to whatever's left of the shared
  // daily ceiling — see follow-up batch comment above.
  // Runs at 12:00 UTC — after follow-ups (11:00), still before the first
  // new-cold window (13:00). Same priority-order reasoning as above.
  if (!sequenceEmailSettings.paused && new Date().getUTCHours() === 12 && !(await hasJobRunToday("breakup_outreach_batch"))) {
    const { checkOutreachHealth } = await import("@/lib/outreach/outreach-health");
    const { getRemainingSharedBudget } = await import("@/lib/outreach/send-budget");
    const health = await checkOutreachHealth();
    const remaining = health.healthy ? await getRemainingSharedBudget() : 0;
    if (!health.healthy) {
      console.error("[worker] breakup outreach skipped — health check failed", { reason: health.reason });
    } else if (remaining <= 0) {
      console.info("[worker] breakup outreach skipped — shared daily budget exhausted");
    } else {
      try {
        const breakupResult = await runBreakupOutreachBatch(Math.min(10, remaining));
        if (breakupResult.sent > 0) {
          await recordWorkerJob("breakup_outreach_batch", breakupResult);
          console.info("[worker] breakup outreach emails sent", breakupResult);
        }
      } catch (error) {
        console.error("[worker] breakup outreach failed", { error: error instanceof Error ? error.message : String(error) });
      }
    }
  }

  await maybeCitationAudit();

  try {
    const reviewResult = await runMultiPlatformReviewBatch(5);
    if (reviewResult.newReviews > 0) {
      console.info("[worker] multi-platform review sync", reviewResult);
    }
  } catch (error) {
    console.error("[worker] review sync failed", { error: error instanceof Error ? error.message : String(error) });
  }

  try {
    const probeResult = await runLlmProbeBatch(2);
    if (probeResult.ran > 0) {
      console.info("[worker] llm probes", probeResult);
    }
  } catch (error) {
    console.error("[worker] llm probes failed", { error: error instanceof Error ? error.message : String(error) });
  }

  // Business Truth refresh — daily, first-party facts (website/sitemap/GBP/GSC/owner) with provenance.
  if (new Date().getUTCHours() === 5 && !(await hasJobRunToday('truth_refresh_batch'))) {
    try {
      const truthResult = await runTruthRefreshBatch(8);
      await recordWorkerJob('truth_refresh_batch', truthResult);
      console.info('[worker] truth refresh', truthResult);
    } catch (error) {
      console.error('[worker] truth refresh failed', { error: error instanceof Error ? error.message : String(error) });
    }
  }

  // Authority engine — weekdays 15:00 UTC (US business hours): discover, qualify, and VERIFY
  // whether links were actually acquired. Sending is NOT decided here (sendEnabled defaults to
  // false) — the orchestrator's backlink handler (actOnBestAuthorityOpportunity) is the single
  // place that decides whether an authority send is this business's best next action.
  {
    const now = new Date();
    const weekday = now.getUTCDay() >= 1 && now.getUTCDay() <= 5;
    if (weekday && now.getUTCHours() === 15 && !(await hasJobRunToday('authority_batch'))) {
      try {
        const authorityResult = await runAuthorityBatch({ maxBusinesses: 10 });
        console.info('[worker] authority engine', authorityResult);
      } catch (error) {
        console.error('[worker] authority engine failed', { error: error instanceof Error ? error.message : String(error) });
      }
    }
  }

  // Citation engine (monthly per business, internally gated) and site watchdog (weekly).
  if (new Date().getUTCHours() === 9) {
    try {
      const citationResult = await runCitationEngineBatch(5);
      if (citationResult.ran > 0) console.info('[worker] citation engine', citationResult);
    } catch (error) {
      console.error('[worker] citation engine failed', { error: error instanceof Error ? error.message : String(error) });
    }
  }
  if (new Date().getUTCHours() === 8 && !(await hasJobRunToday('site_watchdog_batch'))) {
    try {
      const watchdogSiteResult = await runSiteWatchdogBatch(6);
      await recordWorkerJob('site_watchdog_batch', watchdogSiteResult);
      console.info('[worker] site watchdog', watchdogSiteResult);
    } catch (error) {
      console.error('[worker] site watchdog failed', { error: error instanceof Error ? error.message : String(error) });
    }
  }

  // Growth engines added for the closed loop. Each is isolated: a missing
  // integration or a failure in one never blocks the others.
  {
    const h = new Date().getUTCHours();
    const growthJobs: { name: string; hour: number | null; run: () => Promise<unknown> }[] = [
      // Discovery/observer only (scanOnly) — the universal opportunity queue, via the
      // orchestrator, is the only path that acts on what these find. See
      // docs/orchestration-authority.md for the full scheduler-ownership table.
      { name: 'existing_page_seo_batch', hour: 10, run: () => runExistingPageSeoBatch(5, { scanOnly: true }) },
      { name: 'auto_repair_batch', hour: 8, run: () => runAutoRepairBatch(5) }, // maintenance: fixes an already-broken page, not a channel-priority choice
      { name: 'competitor_gap_batch', hour: 11, run: () => runCompetitorGapBatch(4) },
      { name: 'aeo_action_batch', hour: 12, run: async () => ({ act: await runAeoActionBatch(4), recheck: await runAeoRecheckBatch(4) }) },
      { name: 'connection_readiness_batch', hour: 4, run: () => runConnectionReadinessBatch(10) },
      { name: 'managed_site_connect_batch', hour: 2, run: () => autoConnectManagedSites(20) },
      { name: 'basic_seo_batch', hour: 9, run: () => runBasicSeoBatch(6) },
      { name: 'proof_candidate_batch', hour: 3, run: () => prepareProofCandidates(200) },
      { name: 'case_study_batch', hour: 13, run: () => generateCaseStudies(20) },
      { name: 'opportunity_queue_maintenance', hour: 1, run: async () => ({ expiredStale: await expireStaleOpportunities(), expiredFromSupersededFacts: await invalidateStaleTruthOpportunities() }) },
      { name: 'authority_discovery_loops_batch', hour: 15, run: () => runAuthorityDiscoveryLoopsBatch(8) },
      { name: 'canary_assertions_batch', hour: 14, run: () => runCanaryAssertionsBatch() },
      { name: 'truth_opportunities_batch', hour: 5, run: () => runTruthOpportunitiesBatch(15) },
      { name: 'cross_engine_opportunity_scan', hour: 6, run: () => scanCrossEngineOpportunitiesBatch(15) },
      { name: 'opportunity_measurement_eval', hour: 17, run: () => evaluateMeasurementPlans(20) },
      { name: 'opportunity_orchestrator_batch', hour: 18, run: () => runOrchestratorBatch(10) },
    ];
    try {
      const inb = await ensureInboundReceiving();
      if (inb.state === 'ready' || inb.state.startsWith('domain_') === false) { /* quiet */ }
    } catch (error) {
      console.error('[worker] inbound setup failed', { error: error instanceof Error ? error.message : String(error) });
    }
    // Confirm applied site changes on the live pages every tick (cheap when nothing is pending).
    try {
      const v = await verifyBasicSeoActions();
      if (v.verified || v.reverted) console.info('[worker] basic seo verify', v);
    } catch (error) {
      console.error('[worker] basic seo verify failed', { error: error instanceof Error ? error.message : String(error) });
    }
    for (const g of growthJobs) {
      if (g.hour !== null && h !== g.hour) continue;
      if (await hasJobRunToday(g.name)) continue;
      try {
        const result = await g.run();
        await recordWorkerJob(g.name, (result ?? {}) as Record<string, unknown>);
        console.info(`[worker] ${g.name}`, result);
      } catch (error) {
        console.error(`[worker] ${g.name} failed`, { error: error instanceof Error ? error.message : String(error) });
      }
    }
  }

  // House accounts: per-account light/deep Business Truth refresh, change-triggered discovery and
  // orchestration, self-scheduling so none can sit dormant. Daily watchdog retries anything RED.
  try {
    const house = isConserving() ? { accounts: 0, ran: 0, acted: 0, errors: 0 } : await runHouseFleetTick(3);
    if (house.ran > 0) console.info("[worker] house fleet", house);
  } catch (error) {
    console.error("[worker] house fleet failed", { error: error instanceof Error ? error.message : String(error) });
  }
  if (new Date().getUTCHours() === 16 && !(await hasJobRunToday("house_watchdog"))) {
    try {
      const wd = await runHouseWatchdog();
      console.info("[worker] house watchdog", wd);
    } catch (error) {
      console.error("[worker] house watchdog failed", { error: error instanceof Error ? error.message : String(error) });
    }
  }

  try {
    const repurposeResult = await runRepurposeBatch(5);
    if (repurposeResult.queued > 0) {
      console.info("[worker] content repurpose", repurposeResult);
    }
  } catch (error) {
    console.error("[worker] content repurpose failed", { error: error instanceof Error ? error.message : String(error) });
  }

  try {
    const gbpQaResult = await runGbpQaOptimizerBatch(3);
    if (gbpQaResult.processed > 0) {
      console.info("[worker] gbp qa optimizer", gbpQaResult);
    }
  } catch (error) {
    console.error("[worker] gbp qa optimizer failed", { error: error instanceof Error ? error.message : String(error) });
  }

  try {
    const reviewReplyResult = await runGbpReviewReplyBatch(5);
    if (reviewReplyResult.replied > 0) {
      console.info("[worker] gbp review replies", reviewReplyResult);
    }
  } catch (error) {
    console.error("[worker] gbp review replies failed", { error: error instanceof Error ? error.message : String(error) });
  }

  // GBP posting is decided by the universal queue now (orchestrator -> postGbpForBusiness);
  // runGbpPostBatch (which decided independently) is no longer scheduled here. GBP-eligibility
  // observation happens in scanCrossEngineOpportunitiesBatch.

  try {
    const photoResult = await runGbpPhotoUploadBatch(3);
    if (photoResult.uploaded > 0) {
      console.info("[worker] gbp photos uploaded", photoResult);
    }
  } catch (error) {
    console.error("[worker] gbp photo upload failed", { error: error instanceof Error ? error.message : String(error) });
  }

  // Listing watchdog — weekly per business (internally deduped), diffs the
  // Google listing and alerts owners when Google silently applied edits
  try {
    const watchdogResult = await runListingWatchdogBatch(5);
    if (watchdogResult.changed > 0 || watchdogResult.checked > 0) {
      console.info("[worker] listing watchdog", watchdogResult);
    }
  } catch (error) {
    console.error("[worker] listing watchdog failed", { error: error instanceof Error ? error.message : String(error) });
  }

  // Review spotlight — weekly per business (internally deduped), turns real
  // 4-5 star reviews into FB/IG posts queued for owner approval
  try {
    const spotlightResult = await runReviewSpotlightBatch(3);
    if (spotlightResult.spotlightsQueued > 0) {
      console.info("[worker] review spotlights queued", spotlightResult);
    }
  } catch (error) {
    console.error("[worker] review spotlight failed", { error: error instanceof Error ? error.message : String(error) });
  }

  try {
    const dirResult = await runDirectoryProfileBatch(3);
    if (dirResult.processed > 0) {
      console.info("[worker] directory profiles", dirResult);
    }
  } catch (error) {
    console.error("[worker] directory profiles failed", { error: error instanceof Error ? error.message : String(error) });
  }

  // Customer indexing — submit Scale+ customers' sitemaps to Google (weekly, Wed)
  if (new Date().getUTCDay() === 3 && new Date().getUTCHours() === 7 && !(await hasJobRunToday("customer_sitemap_batch"))) {
    try {
      const { runCustomerSitemapSubmissionBatch } = await import("@/lib/seo/customer-indexing");
      const r = await runCustomerSitemapSubmissionBatch(15);
      if (r.submitted > 0) {
        await recordWorkerJob("customer_sitemap_batch", r);
        console.info("[worker] customer sitemaps submitted", r);
      }
    } catch (error) {
      console.error("[worker] customer sitemap submission failed", { error: error instanceof Error ? error.message : String(error) });
    }
  }

  // IndexNow — notify Bing/Yandex of GravyBlock's content once/day (helps AI search)
  if (new Date().getUTCHours() === 6 && !(await hasJobRunToday("indexnow_gravyblock"))) {
    try {
      const { getAllBlogPosts } = await import("@/lib/blog/posts");
      const { pingIndexNowForGravyblock } = await import("@/lib/integrations/indexnow");
      const site = process.env.NEXT_PUBLIC_SITE_URL ?? "https://gravyblock.com";
      const urls = [
        `${site}/`, `${site}/pricing`, `${site}/scan`, `${site}/tools`,
        `${site}/blog`, `${site}/compare`, `${site}/glossary`, `${site}/guides`,
        `${site}/local-seo-statistics`,
        ...getAllBlogPosts().map((p) => `${site}/blog/${p.slug}`),
      ];
      const ok = await pingIndexNowForGravyblock(urls);
      await recordWorkerJob("indexnow_gravyblock", { urls: urls.length, ok });
      if (ok) console.info("[worker] IndexNow ping sent", { urls: urls.length });
    } catch (error) {
      console.error("[worker] IndexNow ping failed", { error: error instanceof Error ? error.message : String(error) });
    }
  }

  try {
    const dripResult = await runLeadDripBatch();
    if (dripResult.sent > 0) {
      console.info("[worker] lead drip emails sent", dripResult);
    }
  } catch (error) {
    console.error("[worker] lead drip failed", { error: error instanceof Error ? error.message : String(error) });
  }

  try {
    const abandonedResult = await runAbandonedCheckoutBatch();
    if (abandonedResult.sent > 0) {
      console.info("[worker] abandoned checkout emails sent", abandonedResult);
    }
  } catch (error) {
    console.error("[worker] abandoned checkout failed", { error: error instanceof Error ? error.message : String(error) });
  }

  try {
    const reengagementResult = await runLeadReengagementBatch();
    if (reengagementResult.sent > 0) {
      console.info("[worker] lead reengagement emails sent", reengagementResult);
    }
  } catch (error) {
    console.error("[worker] lead reengagement failed", { error: error instanceof Error ? error.message : String(error) });
  }

  try {
    const onboardResult = await runOnboardingBatch();
    if (onboardResult.sent > 0) {
      console.info("[worker] onboarding emails sent", onboardResult);
    }
  } catch (error) {
    console.error("[worker] onboarding batch failed", { error: error instanceof Error ? error.message : String(error) });
  }

  // Testimonial request — once/day, to paid customers ~3 weeks in
  if (new Date().getUTCHours() === 17 && !(await hasJobRunToday("testimonial_request_batch"))) {
    try {
      const tResult = await runTestimonialRequestBatch(10);
      if (tResult.sent > 0) {
        await recordWorkerJob("testimonial_request_batch", tResult);
        console.info("[worker] testimonial requests sent", tResult);
      }
    } catch (error) {
      console.error("[worker] testimonial request failed", { error: error instanceof Error ? error.message : String(error) });
    }
  }

  try {
    const redditResult = await runRedditPostingBatch();
    if (redditResult.posted > 0) {
      console.info("[worker] reddit posts published", redditResult);
    }
  } catch (error) {
    console.error("[worker] reddit posting failed", { error: error instanceof Error ? error.message : String(error) });
  }

  try {
    const fbResult = await runFacebookPostingBatch();
    if (fbResult.posted > 0) {
      console.info("[worker] facebook/instagram posts published", fbResult);
    }
  } catch (error) {
    console.error("[worker] facebook posting failed", { error: error instanceof Error ? error.message : String(error) });
  }

  // GSC rank tracking — runs once per day
  if (!(await hasJobRunToday("rank_tracking_batch"))) {
    try {
      const rankResult = await runRankTrackingBatch(10);
      if (rankResult.synced > 0) {
        await recordWorkerJob("rank_tracking_batch", rankResult);
        console.info("[worker] rank tracking synced", rankResult);
      }
    } catch (error) {
      console.error("[worker] rank tracking failed", { error: error instanceof Error ? error.message : String(error) });
    }
  }

  // DataForSEO local pack tracking — real Maps Pack rank data, runs weekly
  if (new Date().getUTCDay() === 2 && !(await hasJobRunToday("local_pack_tracking_batch"))) { // Tuesday
    try {
      const packResult = await runLocalPackTrackingBatch(5);
      if (packResult.synced > 0) {
        await recordWorkerJob("local_pack_tracking_batch", packResult);
        console.info("[worker] local pack tracking", packResult);
      }
    } catch (error) {
      console.error("[worker] local pack tracking failed", { error: error instanceof Error ? error.message : String(error) });
    }
  }

  // Requests whose wake signal was missed (different temp dir, restart) are still picked up once per tick.
  if (!isConserving()) void drainHouseRequests();

  console.info("[worker] tick done", { durationMs: Date.now() - new Date(startedAt).getTime() });
}

// One-time startup tasks
void ensureResendWebhookRegistered().catch(() => null);

// Never run two ticks at once: a long tick (many house cycles) used to be overlapped by the next interval, doubling database load.
let tickRunning = false;
async function guardedTick() {
  if (tickRunning) {
    console.warn("[worker] previous tick still running, skipping this interval");
    return;
  }
  tickRunning = true;
  try {
    await tick();
  } finally {
    tickRunning = false;
  }
}
void guardedTick();
setInterval(() => void guardedTick(), WORKER_INTERVAL_MS);

// Admin-requested house work (cycle / self-test / watchdog): the admin action drops a wake file, and this loop only
// stats that file (no database access). The database is queried only when the file exists, or once per worker tick.
let requestPollRunning = false;
async function drainHouseRequests() {
  if (requestPollRunning) return;
  requestPollRunning = true;
  try {
    await runRequestedWatchdog().catch((error) => console.error("[worker] house watchdog poll failed", { error: error instanceof Error ? error.message : String(error) }));
    void runRequestedSelfTests().catch((error) => console.error("[worker] house self-test poll failed", { error: error instanceof Error ? error.message : String(error) }));
    // Keep draining until no request is left (bounded), so a 12-account request does not stall for a whole tick after the first batch.
    for (let i = 0; i < 12; i++) {
      const ran = await runRequestedHouseCycles(2).catch((error) => {
        console.error("[worker] house request poll failed", { error: error instanceof Error ? error.message : String(error) });
        return 0;
      });
      if (ran === 0) break;
    }
  } finally {
    requestPollRunning = false;
  }
}
setInterval(() => {
  if (consumeHouseWake()) void drainHouseRequests();
}, 10_000);

// Weekly GrokBot audit: its own 30-second clock (the main tick runs every 30 minutes, too coarse for "Friday 06:00 America/Chicago"). Refresh from 05:00, send at 06:00,
// send paced parts from 06:00 (a few minutes apart) and retry failures every 10 minutes until noon. Idempotency keys make a second pass or a second process harmless.
let auditRunning = false;
setInterval(() => {
  if (auditRunning) return;
  const now = Date.now();
  auditRunning = true;
  void (async () => {
    try {
      const { auditPhase } = await import("@/lib/search-intel/weekly-audit");
      const phase = auditPhase(new Date(now));
      if (phase === "idle") return;
      const r = await weeklyAuditTick(new Date(now));
      if (r.result) console.info("[worker] weekly grokbot audit", JSON.stringify(r).slice(0, 600));
    } catch (error) {
      console.error("[worker] weekly grokbot audit failed", { error: error instanceof Error ? error.message : String(error) });
    } finally {
      auditRunning = false;
    }
  })();
}, 30_000);

// One-time multi-part GrokBot reports: stored parts are delivered from here, a few minutes apart, so a delivery survives restarts and needs no open session.
let outboxRunning = false;
setInterval(() => {
  if (outboxRunning) return;
  outboxRunning = true;
  void (async () => {
    try {
      const { outboxTick } = await import("@/lib/search-intel/outbox");
      for (const r of await outboxTick()) console[r.step.includes("fail") ? "error" : "info"]("[worker] grokbot outbox", JSON.stringify(r));
    } catch (error) {
      console.error("[worker] grokbot outbox failed", { error: error instanceof Error ? error.message : String(error) });
    } finally {
      outboxRunning = false;
    }
  })();
}, 60_000);

console.info("[worker] started", {
  intervalMs: WORKER_INTERVAL_MS,
  jobsPerTick: JOBS_PER_TICK,
  contentPerTick: CONTENT_PER_TICK,
});
