/**
 * Verified search and discoverability fixes from the special audit of 2026-12-04. Every fact below was read that day from Google Search Console, URL
 * Inspection, the live sites and their robots.txt. Each item stays a tracked recommendation until its concrete checks pass on the live site; passing them
 * means the repair is live, never that rankings or traffic improved. GravyBlock never edits these sites.
 */
import type { GrowthPlan } from "./growth-plans";

const OBS = "2026-12-04";
const SF = "https://sendfable.com";
const TDP = "https://thedrinkplace.com";
const DK = "https://drinkknird.com";
const LP = "https://leaguepour.com";
const HL = "https://hourlantern.com";
const MS = "https://micstage.com";

/** The five parts of SendFable sprint 2, each tracked on its own. */
const STEP = {
  tools: "1. Free tool pages given substance",
  pricing: "2. Pricing comparison by list size and an email blast section (a dated, source-linked price table already existed before the request)",
  titles: "3. Page-one pages with no clicks retitled",
  realEstate: "4. Real estate page expanded",
  links: "5. Weakly linked pages linked",
};
/** Titles read from the live pages on 2026-12-04, before any change. */
const SF_TITLES_2026_12_04: Array<[string, string]> = [
  ["/compare", "Compare email marketing tools · SendFable"],
  ["/compare/mailchimp", "SendFable vs Mailchimp (2026)"],
  ["/compare/brevo", "SendFable vs Brevo (2026)"],
  ["/compare/emailoctopus", "SendFable vs EmailOctopus (2026)"],
  ["/compare/mailchimp-vs-brevo", "Mailchimp vs Brevo vs SendFable (2026)"],
  ["/pricing", "Pricing: Free to Pro Plus · SendFable"],
];
/** Pages with at most one internal link on 2026-12-04. */
const SF_WEAK_PAGES = ["/compare/moosend", "/compare/mailchimp-vs-brevo", "/compare/mailchimp-vs-constant-contact", "/compare/mailchimp-vs-klaviyo", "/compare/mailchimp-vs-mailerlite", "/email-marketing-without-gmail", "/email-newsletter-software", "/simple-email-marketing-software", "/mailchimp-pricing-alternative", "/guides/spf-dkim-dmarc-explained", "/solutions/contractors", "/solutions/salons", "/templates/platform-grand-opening", "/templates/platform-holiday-hours", "/templates/platform-review-request", "/templates/platform-win-back"];

const common = { competitorUrls: [] as string[], potentialClicks28: 0, identityUrls: [] as string[], scope: "site" as const };

const indexNow = (site: string, origin: string, key: string): GrowthPlan => ({
  ...common,
  site,
  rank: 2,
  kind: "technical_fix",
  category: "technical recovery",
  issue: `technical_fix:indexnow-key:${origin}`,
  title: `Publish an IndexNow key at the site root so Bing and other IndexNow engines hear about new and changed pages`,
  urls: [`${origin}/${key}.txt`],
  evidence: [`${OBS}: no IndexNow key file or IndexNow code was found for ${origin} (known key addresses answered with no key). IndexNow serves Bing, Yandex, Seznam and Naver. It is not a Google submission method and does not guarantee indexing.`],
  actions: [
    `If the site already has an IndexNow key somewhere GravyBlock could not see, do not add a second one: reply with that key file's address instead.`,
    `Otherwise add a plain-text file at ${origin}/${key}.txt whose entire content is exactly: ${key}`,
    "Serve it with HTTP 200 and content type text/plain, not redirected, not behind authentication, and allowed by robots.txt. For Next.js put it in the public folder.",
    "Do not add any submission code or cron: GravyBlock already sends new and changed sitemap URLs once a day as soon as this file is live.",
  ],
  acceptance: [`curl -i ${origin}/${key}.txt returns 200, text/plain, and a body of exactly the key.`],
  horizon: "quick win",
  confidence: "high",
  why: "Pages are announced to Bing and other IndexNow engines within a day of changing, instead of waiting to be rediscovered.",
  uncertainty: "An accepted notice is not indexing, ranking or a visit, and has no effect on Google.",
  measure: "GravyBlock records the first accepted submission after the file is live.",
  liveChecks: [{ url: `${origin}/${key}.txt`, keyBody: key }],
});

export const SPECIAL_AUDIT_FIXES: GrowthPlan[] = [
  {
    ...common,
    site: "Send Fable",
    kind: "growth_plan",
    category: "ranking improvement",
    issue: "growth_plan:sendfable-search-2026-12-04",
    title: "SendFable search sprint 2: get the free tools indexed, win the pricing comparison, earn clicks from page-one pages, deepen the real-estate page, and measure sign-ups",
    urls: [`${SF}/tools`, `${SF}/tools/subject-line-tester`, `${SF}/tools/spam-word-checker`, `${SF}/tools/send-time-planner`, `${SF}/tools/email-pricing-calculator`, `${SF}/email-marketing-pricing-comparison`, `${SF}/solutions/real-estate`, `${SF}/compare`],
    evidence: [
      `Search Console, 2026-11-04 to 2026-12-01: 0 clicks, 833 impressions, average position 43.4. Previous 28 days: 2 clicks, 531 impressions, position 67.0.`,
      `URL Inspection ${OBS}: 98 of 119 sitemap pages indexed. 'Discovered, currently not indexed': /tools, /tools/email-pricing-calculator, /tools/subject-line-tester, /tools/spam-word-checker, /integrations/webflow, /integrations/squarespace and others; /tools/send-time-planner is unknown to Google. Six pages still show 'Duplicate without user-selected canonical' from older crawls.`,
      `Thin pages (words in the main content on ${OBS}): /tools 157, /tools/subject-line-tester 152, /tools/spam-word-checker 241, /tools/send-time-planner 249, /solutions/real-estate 233. The tools are now linked from 117 pages, so discovery is no longer the problem.`,
      `Pricing searches, 90 days: "compare email marketing pricing plans for 2026." position 4.8 with 24 impressions and 0 clicks; "email marketing pricing comparison" position 26.6; "email blast pricing" position 29.6. /email-marketing-pricing-comparison: 119 impressions at position 31.2 in 28 days.`,
      `Page-one pages with no clicks, 28 days: /compare (position 3.4, 95 impressions), / (4.2, 81), /compare/mailchimp (7.5, 80), /compare/emailoctopus (6.8, 56), /pricing (9.5, 44), /compare/mailchimp-vs-brevo (2.7, 42), /compare/brevo (3.6, 40). Google withholds most of the queries behind these, so the cause cannot be read from query data.`,
      `Real-estate searches, 90 days: 19 queries, 183 impressions, 0 clicks, average position 81.5 (for example "real estate transaction email deliverability", "multifamily email marketing"). "Best / software" searches are the largest group (73 queries, 739 impressions) but average position 75, so they are a long-term target, not a quick one.`,
      `Accounts (aggregate counts, read once 2026-12-03): 22 external accounts, 2 new in 28 days, 0 in 7 days, 0 paying.`,
    ],
    actions: [
      "1. FREE TOOLS: give /tools, the subject-line tester, spam-word checker and send-time planner real substance on the page itself: what the tool checks and why, how to read the result, a worked example from the tool's actual behaviour, limits, and 3 to 5 questions people ask. No filler and no copied text. Keep the tool usable without an account, with one clear Start free step after the result.",
      "2. PRICING COMPARISON: on /email-marketing-pricing-comparison put a dated table near the top comparing real monthly prices at 500, 2,500 and 10,000 contacts (each competitor figure linked to its public pricing page with the date checked), SendFable's own prices exactly as /pricing shows them, and a prominent link to the pricing calculator. Answer 'email blast pricing' in a clearly headed section.",
      "3. PAGE-ONE PAGES: for /compare, /compare/mailchimp, /compare/brevo, /compare/emailoctopus, /compare/mailchimp-vs-brevo and /pricing, make the title and first screen state the concrete difference or price a searcher wants (verified and dated). Do not change URLs or canonicals.",
      "4. REAL ESTATE: expand /solutions/real-estate into a page an agent or property manager would use: deliverability for transaction and listing email (SPF, DKIM, DMARC steps linked to the existing guide), consent for buyer and tenant lists, example campaigns from the existing realtor template. Claim only features that exist.",
      "5. LINKS AND MEASUREMENT: add contextual links to the pages that have only one internal link (/compare/moosend, /compare/mailchimp-vs-*, /email-marketing-without-gmail, /email-newsletter-software, /simple-email-marketing-software, /mailchimp-pricing-alternative, /guides/spf-dkim-dmarc-explained, /solutions/contractors, /solutions/salons and four template pages). Provide a read-only aggregate endpoint (counts only, no personal data, protected by a server secret) with daily human visits by source, sign-ups, activated workspaces and paid conversions, and tell the owner the secret out of band.",
      "After deploying, use URL Inspection to request indexing for the changed pages and the six 'duplicate' pages (their canonicals are now correct).",
    ],
    acceptance: [
      "The four tool pages carry substantive original guidance and still work without sign-up.",
      "/solutions/real-estate has at least 600 words of specific, accurate content.",
      "The pricing comparison shows a dated table with source links.",
    ],
    horizon: "medium term",
    confidence: "medium",
    why: "SendFable gets no search visitors today. The tools can earn visits and links once indexed, the pricing page is the closest commercial search to page one, and real-estate searches already show demand the current page cannot satisfy.",
    uncertainty: "A young domain ranks slowly, Google decides what to index, and page-one pages without visible queries may be sitelinks or navigational impressions.",
    measure: "Indexed tool pages, clicks on /tools, /email-marketing-pricing-comparison and /solutions/real-estate, and sign-ups, at 7, 28 and 90 days.",
    targetQueries: ["email marketing pricing comparison", "compare email marketing pricing plans", "email blast pricing", "real estate email deliverability"],
    liveChecks: [
      ...["/tools/subject-line-tester", "/tools/spam-word-checker", "/tools/send-time-planner"].map((p) => ({ url: `${SF}${p}`, minWords: 450, step: STEP.tools })),
      { url: `${SF}/tools`, minWords: 350, step: STEP.tools },
      { url: `${SF}/email-marketing-pricing-comparison`, headingHas: "blast", tableColumns: ["500", "2,500", "10,000"], step: STEP.pricing },
      ...SF_TITLES_2026_12_04.map(([p, titleWas]) => ({ url: `${SF}${p}`, titleWas, step: STEP.titles })),
      { url: `${SF}/solutions/real-estate`, minWords: 600, step: STEP.realEstate },
      { url: `${SF}/sitemap.xml`, minInbound: { paths: SF_WEAK_PAGES, min: 2 }, step: STEP.links },
    ],
  },
  {
    ...common,
    site: "Mic Stage",
    kind: "technical_fix",
    category: "technical recovery",
    issue: "technical_fix:micstage-robots-prefix",
    title: "robots.txt blocks the public venue and artist pages: Disallow /venue and /artist also match /venues and /artists",
    urls: [`${MS}/robots.txt`, `${MS}/venues`, `${MS}/artists`],
    evidence: [
      `${OBS}: robots.txt contains "Disallow: /venue" and "Disallow: /artist". Robots rules match by prefix, so 7 pages listed in the sitemap are blocked from crawling, including /venues, /artists, /venues/the-fox-and-hounds and /venues/93-octane-brewery.`,
      `URL Inspection: /venues is reported "Blocked by robots.txt" (last crawl 2026-08-15). 27 of 93 sitemap pages are indexed.`,
    ],
    actions: [
      "Replace the two rules with ones that match only the private areas, for example Disallow: /venue/ with Disallow: /venue$ , and Disallow: /artist/ with Disallow: /artist$ . First list the real private routes under /venue and /artist and keep every one of them blocked.",
      "Keep /dashboard, /api, /login, /reset, /logout and /internal blocked.",
      "After deploy, request indexing for /venues, /artists and the venue pages in Search Console.",
    ],
    acceptance: ["robots.txt allows /venues, /artists and every public /venues/ page, and still blocks each private venue and artist route."],
    horizon: "quick win",
    confidence: "high",
    why: "Venue and artist pages are what searchers for open mics need, and Google currently is not allowed to read them.",
    uncertainty: "Unblocking lets Google crawl; it does not guarantee indexing or ranking.",
    measure: "URL Inspection state of the 7 pages and their impressions at 7, 28 and 90 days.",
    liveChecks: [{ url: `${MS}/robots.txt`, allows: ["/venues", "/artists", "/venues/the-fox-and-hounds", "/venues/93-octane-brewery"] }],
  },
  {
    ...common,
    site: "The Drink Place",
    kind: "technical_fix",
    category: "technical recovery",
    issue: "technical_fix:tdp-orphaned-drinks",
    title: "47 sitemap pages, mostly drink pages and /barware, have no internal link at all",
    urls: [`${TDP}/drinks`, `${TDP}/barware`, `${TDP}/drink/aviation`, `${TDP}/drink/last-word`],
    evidence: [
      `Crawl of all 326 sitemap pages on ${OBS}: 47 pages receive no link from any other sitemap page in the served HTML, including /barware, /drink/aviation, /drink/last-word, /drink/vieux-carre, /drink/white-lady, /drink/bronx, /drink/salty-dog, /drink/hurricane, /drink/bramble, /drink/greyhound and /drink/gin-fizz.`,
      "URL Inspection of 210 sitemap pages: only 5 indexed, 146 unknown to Google and 59 crawled but not indexed. Orphaned and near-identical pages are the likeliest to stay out.",
    ],
    actions: [
      "Make the drinks hub list every published drink page with a plain server-rendered link (grouped by spirit or style), and link each drink page to a few related drinks and the matching spirit page.",
      "Link /barware from the home page or the drinks hub.",
      "Only keep a page in the sitemap if it has its own useful content; thin or unverified pages should stay out rather than be linked.",
    ],
    acceptance: ["Each listed page is reachable through a server-rendered link from /drinks, /spirits, /cocktails or the home page."],
    horizon: "medium term",
    confidence: "high",
    why: "Google cannot weigh a page that nothing on the site points to; the drink pages are the site's largest body of searchable content.",
    uncertainty: "Linking is necessary but not sufficient: thin pages may still not be indexed.",
    measure: "Indexed share of sitemap pages and drink-page impressions at 7, 28 and 90 days.",
    liveChecks: [{ url: `${TDP}/drinks`, eachLinkedFrom: { paths: ["/barware", "/drink/aviation", "/drink/last-word", "/drink/vieux-carre", "/drink/white-lady", "/drink/bronx", "/drink/salty-dog", "/drink/hurricane", "/drink/bramble", "/drink/greyhound", "/drink/gin-fizz"], hubs: [`${TDP}/`, `${TDP}/spirits`, `${TDP}/cocktails`] } }],
  },
  {
    ...common,
    site: "Drink Knird",
    rank: 40,
    kind: "technical_fix",
    category: "technical recovery",
    issue: "technical_fix:drinkknird-orphaned-events",
    title: "Upcoming event pages have no internal link, and a redirecting address is in the sitemap",
    urls: [`${DK}/events`, `${DK}/search`],
    evidence: [
      `Crawl of 174 sitemap pages on ${OBS}: 17 receive no internal link, including /events/chicago-restaurant-week-2027, /events/seattle-christmas-market-2026, /events/paella-week-miami-miami-beach-2027 and /events/kanda-curry-grand-prix-tokyo-2026. /search is in the sitemap but redirects to /explore.`,
      "URL Inspection: 123 of 174 indexed, 49 unknown to Google (including /tools and /tools/measurement-converter). Search Console still holds a sitemap last read on 2025-10-22 with 18 addresses.",
    ],
    actions: ["List every upcoming event on /events with a plain server-rendered link, and link past events from /food-events/archive.", "Remove /search from the sitemap.", "Link /tools from the main navigation or footer."],
    acceptance: ["The listed event pages are linked from /events or /explore, and /search is no longer in the sitemap."],
    horizon: "quick win",
    confidence: "high",
    why: "Event searches peak before the event; a page Google cannot reach misses its window.",
    uncertainty: "Google still decides what to index.",
    measure: "Impressions for the event pages at 7 and 28 days.",
    liveChecks: [{ url: `${DK}/events`, eachLinkedFrom: { paths: ["/events/chicago-restaurant-week-2027", "/events/seattle-christmas-market-2026", "/events/paella-week-miami-miami-beach-2027", "/events/kanda-curry-grand-prix-tokyo-2026"], hubs: [`${DK}/explore`, `${DK}/`] } }],
  },
  {
    ...common,
    site: "League Pour",
    rank: 30,
    kind: "technical_fix",
    category: "technical recovery",
    issue: "technical_fix:leaguepour-orphaned-compare",
    title: "Four comparison pages are orphaned and key commercial pages are unknown to Google",
    urls: [`${LP}/features`, `${LP}/compare/spreadsheets`, `${LP}/compare/eventbrite`],
    evidence: [
      `Crawl of 59 sitemap pages on ${OBS}: /compare/spreadsheets, /compare/facebook-events, /compare/eventbrite and /compare/tournament-software receive no internal link.`,
      "URL Inspection: 42 of 59 indexed; unknown to Google include /about, /for-venues, /features/tournaments, /integrations, /bar-league-standings and /poker-tournament-software. Search Console's sitemap was last read on 2026-05-29 and listed 436 addresses; the live sitemap has 59.",
    ],
    actions: ["Link the four comparison pages from /features and the footer with descriptive anchor text.", "Link /for-venues, /features/tournaments, /bar-league-standings and /poker-tournament-software from the home page or features hub in server-rendered HTML."],
    acceptance: ["The four comparison pages are linked from the home page or /features."],
    horizon: "quick win",
    confidence: "high",
    why: "Comparison and use-case pages are what a venue owner searches before choosing software.",
    uncertainty: "Google still decides what to index.",
    measure: "Index state and impressions of these pages at 7, 28 and 90 days.",
    liveChecks: [{ url: `${LP}/features`, eachLinkedFrom: { paths: ["/compare/spreadsheets", "/compare/facebook-events", "/compare/eventbrite", "/compare/tournament-software"], hubs: [`${LP}/`] } }],
  },
  {
    ...common,
    site: "HourLantern",
    rank: 35,
    kind: "technical_fix",
    category: "technical recovery",
    issue: "technical_fix:hourlantern-canonicals",
    title: "Add self-referencing canonicals to pages without one, and drop the duplicate Toggl Track address from the sitemap",
    urls: [`${HL}/beta`, `${HL}/contact`, `${HL}/docs/getting-started`, `${HL}/docs/import`, `${HL}/compare/toggl-track`],
    evidence: [
      `Crawl of 51 sitemap pages on ${OBS}: /beta, /contact, /pricing/changelog, /docs/getting-started, /docs/import, /docs/invoicing, /docs/approvals and /docs/api declare no canonical. /compare/toggl-track names /compare/toggl as canonical but is still in the sitemap, and its title duplicates it. /beta, the sign-up page, receives no plain link in the served HTML.`,
      "URL Inspection: 47 of 51 indexed; /compare/toggl, /compare/hubstaff, /alternatives/harvest and /alternatives/toggl-track are not yet indexed. Search Console is connected and the sitemap was read 2026-12-03.",
    ],
    actions: ["Add a self-referencing canonical to each page listed.", "Remove /compare/toggl-track (and its alternatives twin if it duplicates) from the sitemap, keeping the redirect or canonical.", "Link /beta with an ordinary anchor from the header and the home page."],
    acceptance: ["Each listed page has a canonical pointing to itself, and the home page links to /beta."],
    horizon: "quick win",
    confidence: "high",
    why: "A new site gets indexed faster when every page states which address is the real one and the sign-up page is reachable.",
    uncertainty: "Indexing of a new domain still takes weeks.",
    measure: "Indexed pages and first impressions at 7, 28 and 90 days.",
    liveChecks: [
      { url: `${HL}/contact`, selfCanonical: true },
      { url: `${HL}/beta`, selfCanonical: true },
      { url: `${HL}/docs/getting-started`, selfCanonical: true },
      { url: `${HL}/docs/import`, selfCanonical: true },
      { url: `${HL}/`, linksTo: ["/beta"] },
    ],
  },
  indexNow("Drink Knird", DK, "a8e38c0b9a8dc0d33b89a19fce6e0cbe"),
  indexNow("Venue Sprocket", "https://venuesprocket.com", "d05a31bc21df603b01702710404ff505"),
  indexNow("HourLantern", HL, "2513cf92d72af014de65989c5077edf2"),
];
