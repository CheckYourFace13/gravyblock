/**
 * Scan funnel definitions, kept compatible with history. Until December 2026 `scan_started` was recorded when the scan page was VIEWED and a submission was
 * `scan_submitted`. Since then: scan_page_viewed (page view), scan_started with metadata v=2 (a scan was submitted), scan_completed (server, report made),
 * tool_used (a free tool actually produced a result). These SQL conditions (table alias e) read both eras correctly.
 */
import { sql } from "drizzle-orm";

export const SCAN_VIEW = sql`(e.event_type = 'scan_page_viewed' or (e.event_type = 'scan_started' and coalesce(e.metadata->>'v', '') <> '2'))`;
export const SCAN_START = sql`(e.event_type = 'scan_submitted' or (e.event_type = 'scan_started' and e.metadata->>'v' = '2'))`;

export const isScanView = (type: string, v?: unknown): boolean => type === "scan_page_viewed" || (type === "scan_started" && v !== 2);
export const isScanStart = (type: string, v?: unknown): boolean => type === "scan_submitted" || (type === "scan_started" && v === 2);
