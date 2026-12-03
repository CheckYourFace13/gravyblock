/**
 * Real content-modification dates for pages that are not dated by their own data (blog posts carry theirs). A date is added or changed ONLY when a page's
 * visible content is actually edited, in the same commit as the edit. Pages without a known date carry none: a deploy never changes any of these.
 */
export const CONTENT_UPDATED: Record<string, string> = {
  "": "2026-12-03",
  "/scan": "2026-12-03",
  "/tools": "2026-12-03",
  "/tools/ai-visibility-test": "2026-12-03",
  "/faq": "2026-12-03",
  "/privacy": "2026-12-03",
  "/compare": "2026-12-03",
  "/blog": "2026-12-03",
  "/glossary": "2026-12-03",
  "/glossary/google-business-profile": "2026-12-03",
  "/industries": "2026-12-03",
  "/industries/auto-trade": "2026-12-03",
  "/industries/health-wellness": "2026-12-03",
  "/industries/home-services": "2026-12-03",
  "/industries/hospitality": "2026-12-03",
  "/industries/local-retail": "2026-12-03",
  "/industries/property-venues": "2026-12-03",
  "/tools/google-business-profile-checker": "2026-12-03",
  "/tools/nap-consistency-checker": "2026-12-03",
  "/guides/local-citation-sites-usa": "2026-12-03",
  "/guides/google-3-pack": "2026-12-03",
  "/guides/how-to-rank-higher-in-google-maps": "2026-12-03",
};
