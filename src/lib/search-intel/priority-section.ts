/**
 * The HIGH PRIORITY SendFable section of the weekly owner report. It stays until SendFable's acquisition materially improves: at least 50 Google clicks in
 * 28 days. Sign-ups are not readable by GravyBlock yet, so they are shown as a dated one-time snapshot and otherwise as not measured, never as zero.
 */
import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { listHouseAccounts } from "@/lib/house";
import { loadLatestReport } from "./index";
import { loadQueue } from "./recommendations";

export const PRIORITY_SITE = "Send Fable";
export const PRIORITY_EXIT_CLICKS_28 = 50;
export const SIGNUP_SNAPSHOT = "one-time read on 2026-12-03 of SendFable's own database, counts only: 22 external accounts, 15 created in 90 days, 2 in 28 days, 0 in 7 days, 0 paying";

export async function sendfablePrioritySection(): Promise<string> {
  const db = getDb();
  if (!db) return "";
  const house = (await listHouseAccounts()).find((h) => h.name === PRIORITY_SITE);
  if (!house) return "";
  const report = await loadLatestReport(house.id);
  const d = report?.data;
  const w28 = d?.w28;
  if (w28 && w28.cur.clicks >= PRIORITY_EXIT_CLICKS_28) return "";
  const queue = await loadQueue(house.id);
  const open = queue.filter((r) => (r.status === "new" || r.status === "opened" || r.status === "in_progress") && r.lastReportWeek === report?.weekEnding).sort((a, b) => b.priority - a.priority).slice(0, 5);
  const done = queue.filter((r) => r.status === "verified").length;
  const sent = (await db.execute(sql`select max(sent_at) at from grokbot_deliveries where business_id = ${house.id}::uuid and status = 'sent' and kind in ('new', 'reopened')`)) as unknown as Array<{ at: string | null }>;
  const L = ["HIGH PRIORITY: SENDFABLE ACQUISITION"];
  L.push(w28 ? `  Google, 28 days to ${w28.cur.end}: ${w28.cur.clicks} clicks (before: ${w28.prev.clicks}), ${w28.cur.impressions} impressions (before: ${w28.prev.impressions}).` : "  Google data: unavailable this week (not zero).");
  if (d?.deep?.indexCoverage) L.push(`  Google index: ${d.deep.indexCoverage.indexed} of ${d.deep.indexCoverage.inspected} inspected sitemap pages indexed.`);
  L.push(`  Sign-ups: not measured continuously (GravyBlock cannot read them yet). Last known: ${SIGNUP_SNAPSHOT}.`);
  const p = d?.deep?.placements;
  if (p) L.push(`  Verified external placements: ${p.live.length} publicly reachable (${p.live.filter((x) => x.kind === "youtube video").length} videos). ${p.flags.join("; ")}${p.blocked.length ? `; blocked and never published: ${p.blocked.map((b) => `${b.count} (${b.reason})`).join("; ")}` : ""}`);
  L.push(`  Handed to SendFable's developer: ${sent[0]?.at ? `last sent to GrokBot ${new Date(sent[0].at).toISOString().slice(0, 10)}` : "nothing sent yet"}. Open items:`);
  for (const r of open) L.push(`    - [${r.ref}] ${r.title}`);
  L.push(`  Items verified done on record: ${done}. This section stays until SendFable reaches ${PRIORITY_EXIT_CLICKS_28} Google clicks in 28 days.`);
  return L.join("\n");
}
