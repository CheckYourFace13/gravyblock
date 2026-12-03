import type { Metadata } from "next";
import Link from "next/link";
import { GuideShell } from "@/components/guide-shell";

export const metadata: Metadata = {
  title: "32 US Local Citation Sites for 2026, by Priority and Industry",
  description:
    "32 US directories where a local business can list its name, address and phone: the essentials first, then industry and general sites. With a free NAP consistency check.",
  alternates: { canonical: "/guides/local-citation-sites-usa" },
  openGraph: {
    title: "32 US Local Citation Sites for 2026",
    description: "32 US citation directories by priority and industry. Get listed and keep your details consistent.",
  },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "WebPage",
  name: "32 US Local Citation Sites for 2026",
  description: "32 US local citation directories: essential, industry-specific and general sites.",
  url: "https://gravyblock.com/guides/local-citation-sites-usa",
};

const TIER_1 = [
  { name: "Google Business Profile", url: "https://business.google.com", note: "The listing behind your appearance in Google Search and Maps. Do this first." },
  { name: "Yelp", url: "https://biz.yelp.com", note: "High-authority. Critical for restaurants, service businesses, health." },
  { name: "Apple Maps (Apple Business)", url: "https://business.apple.com", note: "Maps on iPhone, iPad and Mac. Apple's listing tools now live in Apple Business." },
  { name: "Bing Places", url: "https://www.bing.com/forbusiness/", note: "Your listing in Bing search and Bing Maps." },
  { name: "Facebook Business", url: "https://www.facebook.com/business", note: "A business Page with your address and hours, which people also search inside Facebook." },
  { name: "Better Business Bureau (BBB)", url: "https://www.bbb.org", note: "Trust signal. Strong for service businesses." },
  { name: "Foursquare", url: "https://business.foursquare.com", note: "A location data provider used by third-party apps." },
  { name: "Yellow Pages (YP.com)", url: "https://www.yellowpages.com", note: "Legacy directory still widely used for local data." },
  { name: "MapQuest", url: "https://www.mapquest.com", note: "Maps and directions; keep the details matching your other listings." },
  { name: "Nextdoor", url: "https://business.nextdoor.com", note: "Neighbourhood recommendations, useful for service businesses." },
];

const TIER_2 = [
  { name: "Angi (formerly Angie's List)", url: "https://www.angi.com", note: "Critical for contractors, plumbers, HVAC, cleaners." },
  { name: "HomeAdvisor", url: "https://www.homeadvisor.com", note: "Part of the same company as Angi. Home services leads." },
  { name: "Thumbtack", url: "https://www.thumbtack.com", note: "Service professionals across all categories." },
  { name: "Houzz", url: "https://www.houzz.com", note: "Home improvement and interior design businesses." },
  { name: "TripAdvisor", url: "https://www.tripadvisor.com", note: "Restaurants, hotels, tourist businesses." },
  { name: "OpenTable", url: "https://www.opentable.com", note: "Restaurants only. Google integrates OpenTable reservation links." },
  { name: "Healthgrades", url: "https://www.healthgrades.com", note: "Doctors, dentists, therapists, and medical practices." },
  { name: "Zocdoc", url: "https://www.zocdoc.com", note: "Medical professionals; patients can book appointments there." },
  { name: "Avvo", url: "https://www.avvo.com", note: "Lawyers and legal professionals." },
  { name: "Lawyers.com", url: "https://www.lawyers.com", note: "Legal directory. Strong for attorney SEO." },
  { name: "Realtor.com", url: "https://www.realtor.com", note: "Real estate agents and brokers." },
  { name: "Zillow Pro", url: "https://www.zillow.com/agent-resources", note: "Real estate professionals." },
];

const TIER_3 = [
  { name: "Merchant Circle", url: "https://www.merchantcircle.com", note: "Local SMB directory. Good citation anchor." },
  { name: "City-Data", url: "https://www.city-data.com", note: "City-specific forums and business listings." },
  { name: "USADirectory.com", url: "https://www.usadirectory.com", note: "National directory with city filtering." },
  { name: "Manta", url: "https://www.manta.com", note: "SMB-focused. Good for service business citations." },
  { name: "DexKnows", url: "https://www.dexknows.com", note: "Regional directory. Feeds several third-party apps." },
  { name: "Superpages", url: "https://www.superpages.com", note: "Yellow Pages affiliate. Good for citation consistency." },
  { name: "CitySquares", url: "https://www.citysquares.com", note: "Local-first business directory." },
  { name: "Whitepages Business", url: "https://www.whitepages.com", note: "Strong trust signal for NAP consistency." },
  { name: "Alignable", url: "https://www.alignable.com", note: "B2B local networking. Good for service businesses." },
  { name: "Chamberofcommerce.com", url: "https://www.chamberofcommerce.com", note: "National chamber directory. Trust signal." },
];

export default function LocalCitationSitesUSAPage() {
  return (
    <>
      <GuideShell
        title="32 US local citation sites for 2026"
        intro="A local citation is any mention of your business name, address, and phone number (NAP) on another website. Accurate, consistent citations help customers reach you and help search engines confirm your details."
        related={[
          { href: "/guides/google-3-pack", label: "What is the Google 3-Pack?" },
          { href: "/guides/how-to-rank-higher-in-google-maps", label: "How to rank higher in Google Maps" },
          { href: "/guides/multi-location-local-seo", label: "Multi-location local SEO" },
          { href: "/scan", label: "Free citation audit for your business" },
        ]}
      >
        <h2>What is a local citation?</h2>
        <p>
          A <strong>local citation</strong> is any place on the internet where your business name, address,
          and phone number (NAP) appears. Citations can be on general directories like Yelp, industry-specific
          sites like Healthgrades or Avvo, local chamber of commerce pages, or even news articles that
          mention your business.
        </p>
        <p>
          Google says local results are based mainly on relevance, distance and prominence, and that information
          about a business from across the web is part of prominence. No number of directory listings guarantees a
          position; what you control is that the listings that exist are accurate and agree with each other.
        </p>
        <p>
          Check your own details first with the free <Link href="/tools/nap-consistency-checker">NAP consistency checker</Link>,
          which compares your Google listing with what your website publishes.
        </p>

        <h2>Tier 1: Essential citation sites (do these first)</h2>
        <p>
          The listings most customers are likely to meet. Claim the ones that fit your business before adding others.
        </p>
        <div className="not-prose mt-4 overflow-hidden rounded-2xl border border-zinc-200">
          {TIER_1.map((site, i) => (
            <div key={site.name} className={`flex items-start gap-4 p-4 ${i < TIER_1.length - 1 ? "border-b border-zinc-100" : ""}`}>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-zinc-900">
                  <a href={site.url} target="_blank" rel="noopener noreferrer" className="text-red-800 hover:underline">
                    {site.name}
                  </a>
                </p>
                <p className="mt-0.5 text-sm text-zinc-500">{site.note}</p>
              </div>
            </div>
          ))}
        </div>

        <h2>Tier 2: Industry-specific citation sites</h2>
        <p>
          After the essential tier, add the sites relevant to your industry. They reach people who are already looking for your kind of business.
        </p>
        <div className="not-prose mt-4 overflow-hidden rounded-2xl border border-zinc-200">
          {TIER_2.map((site, i) => (
            <div key={site.name} className={`flex items-start gap-4 p-4 ${i < TIER_2.length - 1 ? "border-b border-zinc-100" : ""}`}>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-zinc-900">
                  <a href={site.url} target="_blank" rel="noopener noreferrer" className="text-red-800 hover:underline">
                    {site.name}
                  </a>
                </p>
                <p className="mt-0.5 text-sm text-zinc-500">{site.note}</p>
              </div>
            </div>
          ))}
        </div>

        <h2>Tier 3: Additional local directories</h2>
        <p>
          These sites add breadth to your citation footprint. Useful for competitive markets where Tier 1
          and 2 alone aren't enough to separate you from competitors.
        </p>
        <div className="not-prose mt-4 overflow-hidden rounded-2xl border border-zinc-200">
          {TIER_3.map((site, i) => (
            <div key={site.name} className={`flex items-start gap-4 p-4 ${i < TIER_3.length - 1 ? "border-b border-zinc-100" : ""}`}>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-zinc-900">
                  <a href={site.url} target="_blank" rel="noopener noreferrer" className="text-red-800 hover:underline">
                    {site.name}
                  </a>
                </p>
                <p className="mt-0.5 text-sm text-zinc-500">{site.note}</p>
              </div>
            </div>
          ))}
        </div>

        <h2>Citation consistency: the #1 mistake local businesses make</h2>
        <p>
          Building citations is only half the job. The other half is <strong>keeping them consistent</strong>.
          If your business is listed as "Joe's Plumbing LLC" on Google but "Joes Plumbing" on Yelp and
          "Joe's Plumbing" on Facebook — that inconsistency costs you ranking power.
        </p>
        <p>
          Common consistency problems:
        </p>
        <ul>
          <li>Old address from a previous location still live on 20+ directories</li>
          <li>Phone number changed but only updated on Google</li>
          <li>Franchise vs. independently-owned name inconsistencies</li>
          <li>Duplicate listings on the same platform (two Yelp pages for the same business)</li>
        </ul>
        <p>
          GravyBlock audits your citation footprint automatically and builds a fix queue when it finds
          mismatches or missing listings.{" "}
          <Link href="/scan">Run a free citation audit for your business →</Link>
        </p>

        <h2>How many citations do you need?</h2>
        <p>
          There's no magic number, but research from BrightLocal and Whitespark consistently shows that
          businesses in the Google 3-Pack have 50–80+ citations on average, while those ranking in positions
          4–10 have significantly fewer. For competitive industries (legal, medical, home services) in
          large cities, 100+ citations from quality sources is a baseline.
        </p>
        <p>
          More important than volume: <strong>quality and consistency</strong>. a smaller set of consistent, high-authority
          citations is generally worth more than a long list with mismatched data across low-authority directories.
        </p>

        <h2>Automating citation building</h2>
        <p>
          Manually submitting to 50+ directories and keeping them updated is time-consuming. Tools
          automate this in different ways:
        </p>
        <ul>
          <li><strong>Yext / Uberall</strong> — sync your data to their publisher network. Check current plans.</li>
          <li><strong>BrightLocal / Whitespark</strong> — citation building and management services and tools. Check current pricing.</li>
          <li><strong>GravyBlock</strong> — checks that your name, phone and address agree across your website, Google, and where connected Yelp and Facebook, and alerts you when they drift. It does not submit or fix listings on directories.</li>
        </ul>
      </GuideShell>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
    </>
  );
}
