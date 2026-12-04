import { gatherPortfolioReport, renderPortfolioReport } from "@/lib/reporting/portfolio-report";
import { buildSearchSection, generateMissingSearchIntel, markEmailed } from "@/lib/search-intel";
import { followupSection } from "@/lib/search-intel/followup";
import { markSitemapsSurfaced, sitemapSection } from "@/lib/search-intel/sitemap-watch";
import { unreadReplySection } from "@/lib/search-intel/lifecycle";
import { portfolioLedgerSection, sendfablePrioritySection } from "@/lib/search-intel/priority-section";
import type { EmailItem } from "@/lib/search-intel/recommendations";
import { senderHealthSection } from "@/lib/email/sender-health";

const OWNER_EMAIL = "chris@gravyblock.com";

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The one consolidated Friday report for every House Account. Read-only; goes to the owner only. */
export async function buildWeeklyHouseReport(): Promise<{ subject: string; html: string; text: string; included: EmailItem[]; sitemapKeys: string[] }> {
  // The weekly search and competitor reports are normally generated before the send; any still missing are generated here (a few at a time) so the one email is complete.
  await generateMissingSearchIntel(new Date(), 3).catch(() => null);
  const search = await buildSearchSection().catch((err) => ({ text: `WEEKLY SEARCH AND COMPETITOR INTELLIGENCE: unavailable (${err instanceof Error ? err.message : "error"})`, html: "", included: [] as EmailItem[] }));
  const health = await senderHealthSection().catch((err) => `SENDER HEALTH: unavailable (${err instanceof Error ? err.message : "error"})`);
  const priority = await sendfablePrioritySection().catch((err) => `HIGH PRIORITY: SENDFABLE ACQUISITION: unavailable (${err instanceof Error ? err.message : "error"})`);
  const did = await portfolioLedgerSection().catch((err) => `WHAT GRAVYBLOCK ACTUALLY DID: unavailable (${err instanceof Error ? err.message : "error"})`);
  const sitemaps = await sitemapSection().catch(() => ({ text: "", keys: [] as string[] }));
  const follow = [await followupSection().catch(() => ""), sitemaps.text, await unreadReplySection().catch(() => "")].filter(Boolean).join("\n\n");
  const text = `${priority ? `${priority}\n\n` : ""}${follow ? `${follow}\n\n` : ""}${did}\n\n${search.text}\n\n${health}\n\n${renderPortfolioReport(await gatherPortfolioReport(7))}`;
  const day = new Date().toISOString().slice(0, 10);
  return {
    subject: `GravyBlock House Accounts: weekly growth report ${day}`,
    text,
    included: search.included,
    sitemapKeys: sitemaps.keys,
    html: `${priority ? `<pre style="font-family:ui-monospace,Consolas,monospace;font-size:12px;white-space:pre-wrap;border:2px solid #b91c1c;border-radius:10px;padding:12px;max-width:760px;margin:0 auto 14px">${escapeHtml(priority)}</pre>` : ""}${search.html}<div style="font-family:system-ui,sans-serif;max-width:760px;margin:0 auto"><pre style="font-family:ui-monospace,Consolas,monospace;font-size:12px;line-height:1.5;white-space:pre-wrap;color:#18181b">${escapeHtml(text)}</pre><p style="font-size:11px;color:#71717a">Numbers marked "not measured" or "unavailable" are unknown, not zero. Nothing in this report is estimated.</p></div>`,
  };
}

/** Returns true only when Resend accepted the message (so the caller records exactly one send for the week). */
export async function sendWeeklyHouseReport(): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL ?? "GravyBlock <hello@gravyblock.com>";
  if (!apiKey) return false;
  const report = await buildWeeklyHouseReport();
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [OWNER_EMAIL], subject: report.subject, html: report.html, text: report.text }),
    });
    if (res.ok) await markSitemapsSurfaced(report.sitemapKeys).catch((err) => console.error("[weekly-house-report] could not record the sitemap checklist", err));
    if (res.ok) await markEmailed(report.included).catch((err) => console.error("[weekly-house-report] could not record what was emailed", err));
    return res.ok;
  } catch (err) {
    console.error("[weekly-house-report] send failed", err);
    return false;
  }
}
