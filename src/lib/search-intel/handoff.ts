/**
 * One development request per piece of work. Once a recommendation has been handed to a site's developer (GrokBot email, Friday audit instruction or the special
 * audit) it stays tracked under its ID and is listed as already requested; it is not issued again unless the work genuinely reopens, which starts a new occurrence.
 */
import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { normalizeUrl, sameWork } from "./recommendation-model";
import type { RecRecord } from "./recommendations";
import type { Improvement } from "./types";

export const REPORTING_NOTE = "TO RECORD PROGRESS (optional, only what really happened): reply to this email with one line per request: its ID, then acknowledged, assigned, started, deployed (add the live URL) or blocked (add the reason). Put the ID in the developer's commit message too. A reply never marks anything complete; only the live-site check does.";

export type Handed = Map<string, string>;
export type HandoffMark = { recommendationId: string; at: Date };

type Rec = Pick<RecRecord, "id" | "ref" | "status" | "occurrence" | "firstSeenAt" | "reopenedAt" | "improvement" | "title">;

const OPEN = ["new", "opened", "in_progress", "completed"];
const DEMAND_KINDS = ["new_demand", "seasonal", "emerging"];
/** a site developer's multi-part hand-off already covers further content work on the pages it names */
const PLAN_KINDS = ["growth_plan", "technical_fix"];
const CONTENT_KINDS = [...DEMAND_KINDS, "topic_ranking", "low_ctr", "near_page_one", "page_two", "competitor_gap"];

/** The latest request for each record's CURRENT occurrence: anything sent before a reopening belongs to the earlier occurrence. */
export function currentHandoffs(queue: Rec[], marks: HandoffMark[]): Handed {
  const out: Handed = new Map();
  for (const m of marks) {
    const r = queue.find((q) => q.id === m.recommendationId);
    if (!r) continue;
    const began = r.occurrence > 1 ? r.reopenedAt : r.firstSeenAt;
    if (began && m.at < began) continue;
    const at = m.at.toISOString();
    if ((out.get(r.id) ?? "") < at) out.set(r.id, at);
  }
  return out;
}

/** The open, already requested record that asks for the same work as this one (same work, or another search for a page whose visibility work is already requested). */
export function repeatOf(imp: Improvement, self: string, queue: Rec[], handed: Handed): Rec | null {
  const page = imp.urls[0] ? normalizeUrl(imp.urls[0]) : null;
  return (
    queue.find((q) => {
      if (q.id === self || !handed.has(q.id) || !OPEN.includes(q.status)) return false;
      if (sameWork(imp, q.improvement)) return true;
      if (page && PLAN_KINDS.includes(q.improvement.kind) && CONTENT_KINDS.includes(imp.kind) && q.improvement.urls.some((u) => normalizeUrl(u) === page)) return true;
      return Boolean(page) && DEMAND_KINDS.includes(imp.kind) && DEMAND_KINDS.includes(q.improvement.kind) && normalizeUrl(q.improvement.urls[0] ?? "") === page;
    }) ?? null
  );
}

/** A requested item keeps the task as it was sent: title, pages, steps, acceptance and the checks that decide completion. Newer evidence is taken. */
export function asRequested(sent: Improvement, latest: Improvement): Improvement {
  return { ...latest, kind: sent.kind, title: sent.title, urls: sent.urls, actions: sent.actions, acceptance: sent.acceptance, targetQueries: sent.targetQueries, demandMode: sent.demandMode, liveChecks: sent.liveChecks };
}

export type Standing = { ref: string; title: string; requestedAt: string; coveredBy?: string };

/** Splits this week's unresolved work into new development requests and work that has already been requested. */
export function splitRequests(candidates: Improvement[], queue: Rec[], handed: Handed): { fresh: Improvement[]; standing: Standing[] } {
  const fresh: Improvement[] = [];
  const standing: Standing[] = [];
  for (const imp of candidates) {
    const rec = queue.find((q) => q.ref === imp.ref);
    if (!rec) { fresh.push(imp); continue; }
    const own = handed.get(rec.id);
    if (own) { standing.push({ ref: rec.ref, title: rec.title, requestedAt: own }); continue; }
    const other = repeatOf(imp, rec.id, queue, handed);
    if (other) standing.push({ ref: rec.ref, title: rec.title, requestedAt: handed.get(other.id)!, coveredBy: other.ref });
    else fresh.push(imp);
  }
  return { fresh, standing };
}

/** Every request on record for a business: explicit hand-offs and GrokBot recommendation emails that were accepted. */
export async function loadHandoffMarks(businessId: string, before?: Date): Promise<HandoffMark[]> {
  const db = getDb();
  if (!db) return [];
  const cut = (before ?? new Date(Date.now() + 60_000)).toISOString();
  const rows = (await db.execute(sql`
    select recommendation_id id, at from search_recommendation_events where business_id = ${businessId} and type = 'sent_to_grokbot' and at < ${cut}::timestamptz
    union all
    select recommendation_id id, sent_at at from grokbot_deliveries where business_id = ${businessId}::uuid and status = 'sent' and kind in ('new', 'reopened') and recommendation_id is not null and sent_at < ${cut}::timestamptz`)) as unknown as Array<{ id: string; at: string }>;
  return rows.map((r) => ({ recommendationId: r.id, at: new Date(r.at) }));
}
