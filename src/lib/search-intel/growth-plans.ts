/**
 * Owner-prioritised growth plans: one complete, evidence-backed implementation handoff for a site's own developer, kept as a persistent recommendation until
 * read-only checks of the live site show it is done. Every product claim below was read from the live site on the stated date; numbers are dated snapshots.
 * GravyBlock never edits the site.
 */
import { SPECIAL_AUDIT_FIXES } from "./fixes-2026-12-04";
import type { Improvement } from "./types";

export type GrowthPlan = Omit<Improvement, "priority"> & { site: string; /** ranking weight; high (default) leads the list, small items sit below real growth work */ rank?: number };

const SF = "https://sendfable.com";

export const GROWTH_PLANS: GrowthPlan[] = [
  ...SPECIAL_AUDIT_FIXES,
  {
    site: "Send Fable",
    kind: "growth_plan",
    category: "ranking improvement",
    issue: "growth_plan:sendfable-acquisition-1",
    identityUrls: [],
    title: "SendFable acquisition sprint: get the free tools indexed and used, surface Text and Scribe, fix thin and unindexed commercial pages, and measure real sign-ups",
    urls: [`${SF}/tools/email-pricing-calculator`, `${SF}/sms`, `${SF}/automated-email-marketing`, `${SF}/mailchimp-alternative-for-small-business`, `${SF}/mailerlite-alternative`, `${SF}/tools`],
    evidence: [
      "Search Console, 28 days to 2026-11-30: 0 clicks, 826 impressions, average position 44. 90 days: 5 clicks, 1967 impressions.",
      "Sign-ups (aggregate counts from SendFable's own database, read once on 2026-12-03): 22 external accounts in total, 15 created in 90 days, 2 in 28 days, none in 7 days, none paying.",
      "The first-party funnel is polluted by automation: on 22 and 23 November most /signup traffic came from one fixed Chrome build and from HeadlessChrome, so signup_start counts overstate real visitors and drop-off cannot be read from them yet.",
      "URL Inspection of all 124 sitemap pages on 2026-12-03: 103 indexed, 21 not. All free tools are missing: /tools, /tools/email-pricing-calculator, /tools/subject-line-tester, /tools/spam-word-checker and /tools/send-time-planner are 'Discovered - currently not indexed'.",
      "Internal links across the 124 pages: /sms is linked from 1 page (only the home page, not /pricing), /automated-email-marketing (Scribe) from 6, /mailchimp-alternative-for-small-business from 1 (about 232 words), each pricing tier page under /email-marketing-cost from 1.",
      "Six pages are 'Duplicate without user-selected canonical' from crawls dated September and October; they now declare a self canonical, so they need re-crawling rather than rewriting.",
    ],
    competitorUrls: [],
    actions: [
      "1. FREE TOOLS (highest value, a reason to visit and to link): give each tool page a useful explanation of its result, link all four from the home page, /pricing, /email-marketing-pricing-comparison and the related guides with descriptive anchor text, keep them in the sitemap with a current lastmod, and end each result with one clear Start free step. Do not add a sign-up wall before the result.",
      "2. TEXT AND SCRIBE (the clearest differences from other tools): link /sms and /automated-email-marketing from the main navigation and home page, from the solutions pages and from the pricing page. State on /sms, in the page title and opening, that it is email and text marketing for small businesses, with the real Text plan prices and the activation fee as shown on /pricing.",
      "3. SWITCHING PAGES: expand /mailchimp-alternative-for-small-business with a concrete, dated comparison (price at 500, 2,500 and 10,000 contacts from the vendors' public pricing pages, what moving over involves using the existing Mailchimp import guide, who should not switch), or consolidate it into /mailchimp-alternative with a redirect if it cannot be made distinct. Do the same review for /mailerlite-alternative, which Google has not indexed cleanly.",
      "4. UNINDEXED PAGES: link /guides, /contact, /compare/flodesk, /compare/sender, /compare/mailjet, /integrations/squarespace, /integrations/webflow and the /email-marketing-cost tier pages from relevant indexed pages. Do not create new tier or comparison pages until these are indexed.",
      "5. MEASUREMENT: exclude headless and internal or test traffic from the first-party funnel (by user agent and an internal flag), separate bot-like signup_start events, and add a read-only aggregate endpoint (counts only, no personal data, authenticated with a server secret) for visits by source, sign-ups, activated workspaces and paid conversions by day, so acquisition can be measured weekly.",
      "6. SIGN-UP PATH: once the funnel is clean, walk the sign-up on a phone and a desktop and report where real visitors stop; the 28-day numbers are too polluted to say today.",
    ],
    acceptance: [
      "The home page links to the email pricing calculator, and /pricing links to /sms and /automated-email-marketing.",
      "Each of the four tools is linked from at least three indexed pages and passes URL Inspection live test.",
      "/mailchimp-alternative-for-small-business is either at least 600 words of original comparison or redirects to /mailchimp-alternative.",
      "The funnel excludes automated traffic and an aggregate counts endpoint is available.",
    ],
    potentialClicks28: 0,
    horizon: "medium term",
    confidence: "medium",
    scope: "site",
    why: "SendFable's problem is that almost nobody arrives: 826 impressions and no clicks in 28 days, and 2 new accounts. The free tools and the Text and Scribe features are what can earn visits and links that a generic comparison page will not, and without clean measurement no tactic can be judged.",
    uncertainty: "A young domain ranks slowly; indexing and links improve the odds but Google decides, and autocomplete demand carries no volume figure.",
    measure: "Indexed sitemap pages (103 of 124 today), clicks and impressions to /tools and /sms, and external sign-ups per 28 days (2 today).",
    targetQueries: ["email pricing calculator", "email and sms marketing for small business", "mailchimp alternative for small business"],
    liveChecks: [
      { url: `${SF}/`, linksTo: ["/tools/email-pricing-calculator"] },
      { url: `${SF}/pricing`, linksTo: ["/sms", "/automated-email-marketing"] },
      { url: `${SF}/mailchimp-alternative-for-small-business`, minWords: 600, orRedirect: true },
    ],
  },
];

export const plansFor = (site: string): GrowthPlan[] => GROWTH_PLANS.filter((p) => p.site === site);
