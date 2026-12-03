import { applySelfManagedMetadata } from "@/lib/site-publish/self-managed";
import type { Metadata } from "next";
import Link from "next/link";

const baseMetadata: Metadata = {
  alternates: { canonical: "/faq" },
  title: "FAQ",
  description:
    "Answers to the most common questions about GravyBlock: how it works, what's included in each plan, billing, cancellation, and more.",
};

// Re-render at most every 5 minutes so an approved metadata override reaches the live page.
export const revalidate = 300;

export async function generateMetadata(): Promise<Metadata> {
  return applySelfManagedMetadata("/faq", baseMetadata);
}

const faqs = [
  {
    section: "Getting started",
    items: [
      {
        q: "What is GravyBlock?",
        a: "GravyBlock is an automated local SEO platform for small and local businesses. It writes articles and service pages from your own website's facts and publishes them to your connected website, posts weekly to your Google Business Profile, replies to your Google reviews, sends personalized outreach to relevant local organizations, and tracks your Google rankings. It decides what will help and does it automatically, after a one-time setup.",
      },
      {
        q: "How does the free scan work?",
        a: "Enter your business name and location and we'll generate a visibility score, usually in under a minute (slower websites can take longer). You'll see how your Google listing, reviews, website and estimated map visibility compare with nearby competitors, and what GravyBlock would do about it. The free scan does not run the AI search check; that starts after you sign up. No credit card required.",
      },
      {
        q: "Do I need to install anything?",
        a: "No. GravyBlock is fully web-based. For content publishing you connect your WordPress, Webflow or Shopify website once, and to post to Google and Facebook you authorize those accounts once. We walk you through it during onboarding in a few clicks.",
      },
      {
        q: "What access does GravyBlock need, and can I take it back?",
        a: "Only what the work needs, and only when you grant it: your website (WordPress, Webflow or Shopify) to publish content, your Google account to post to your Google Business Profile and reply to reviews, your Facebook Page to post, and a booking or invoicing system to ask real customers for reviews. You grant each once, and you can revoke any of them at any time from that account's own settings or by emailing support. See our Privacy Policy for how information is handled.",
      },
      {
        q: "What does GravyBlock not do?",
        a: "It does not guarantee rankings, links or traffic. It does not rewrite your existing pages from Search Console data, change your Google profile's hours or categories, watch competitors continuously, build listings on hundreds of directories, or post to Reddit or forums. The features page sorts everything into automatic, automatic after a connection, monitoring only, and not offered.",
      },
      {
        q: "How long before I see results?",
        a: "There is no fixed timeline, and no one can honestly promise one. Rankings depend on your market, your competitors and where you start, and search engines take time to re-crawl and re-evaluate a site. We don't publish a results statistic we can't back with real data. What you can see: your workspace lists the work GravyBlock has completed and verified, and your visibility score refreshes so you can watch it change.",
      },
    ],
  },
  {
    section: "Plans and pricing",
    items: [
      {
        q: "How much does GravyBlock cost?",
        a: "GravyBlock starts with a 14-day free trial, then it is $29.99 a month or $299 a year: one plan, no setup fee, no contract. Nothing is charged during the trial, and you can cancel anytime. The 30-day money-back guarantee starts from your first payment, after the trial. The scan and report are free.",
      },
      {
        q: "Is there a free version?",
        a: "The scan and report are free, with no credit card: a full visibility score, a prioritized list of what we found, and a one-time competitor snapshot. There is no ongoing free subscription. The ongoing, automatic work (publishing, posting, review replies, outreach and monitoring) requires a paid plan.",
      },
      {
        q: "Does GravyBlock cover multiple locations?",
        a: "Each subscription covers one business and one location. If you run several locations, you can start a separate subscription for each one.",
      },
    ],
  },
  {
    section: "Billing and cancellation",
    items: [
      {
        q: "Is there a contract or commitment?",
        a: "No contracts. GravyBlock is month-to-month. Cancel any time from your dashboard and you won't be charged again.",
      },
      {
        q: "What is your refund policy?",
        a: "GravyBlock includes a 30-day money-back guarantee after your first payment. If you're not happy in the first 30 days, send a billing or refund request through the contact form at gravyblock.com/contact and we'll refund you in full. No questions.",
      },
      {
        q: "What payment methods do you accept?",
        a: "We accept all major credit and debit cards (Visa, Mastercard, Amex, Discover) via Stripe. We do not store card details. Stripe handles all payment processing.",
      },
      {
        q: "Will I be charged if I cancel?",
        a: "No. Cancel before your next renewal date and you won't be charged. You keep access through the end of the period you paid for.",
      },
    ],
  },
  {
    section: "Content and automation",
    items: [
      {
        q: "Who writes the content GravyBlock publishes?",
        a: "Our AI writes articles and service pages using facts taken from your own website, so nothing is written about details your site does not state. They are published to your connected WordPress, Webflow or Shopify site and checked to confirm the page is live.",
      },
      {
        q: "How does GravyBlock know what my business actually offers?",
        a: "GravyBlock keeps learning from your current website so its marketing stays based on what your business actually offers, not a stale snapshot from signup day. It checks for changes daily and does a deeper re-read at least once a week, so if you add a service, change your hours, or run a new offer, that shows up in what GravyBlock writes and posts without you telling it.",
      },
      {
        q: "Will the content hurt my site if Google detects it's AI?",
        a: "Google's guidance says it rewards helpful content however it is produced. GravyBlock writes articles from facts on your own website and checks that each page is live, so it does not invent details about your business. We can't promise how any page will rank.",
      },
      {
        q: "What does 'local outreach' mean?",
        a: "GravyBlock finds relevant local organizations, pitches one useful page from your website to a real published contact, follows up once, and only counts a link once it is verified live on their site. Links are never guaranteed, and replies go to you. Outreach is limited to a small number of relevant, real contacts per month, and links are never guaranteed.",
      },
      {
        q: "What is the AI search check?",
        a: "We prompt ChatGPT, Perplexity, and Gemini with queries like 'best [service] in [city]' and check whether your business is mentioned. This tracks your visibility in AI-generated answers, a growing share of how people find local businesses.",
      },
    ],
  },
  {
    section: "Reviews and reputation",
    items: [
      {
        q: "How does the review inbox work?",
        a: "GravyBlock monitors your Google, Yelp and TripAdvisor reviews and alerts you when a new one arrives. Replies to Google reviews are posted automatically once your Google account is connected. Yelp and TripAdvisor do not allow replies through their API, so those are monitored and flagged for you instead — not a task added to your plate. Negative reviews are flagged.",
      },
      {
        q: "Does GravyBlock fake reviews?",
        a: "No. Never. Fake reviews violate Google's terms of service and can get your Business Profile suspended. Once you connect your booking or invoicing system, GravyBlock automatically emails every real completed customer the same neutral request to leave a Google review — no picking who gets asked, no sending anything yourself. All reviews stay genuine, public, and unselected by you.",
      },
    ],
  },
];

const faqSchema = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faqs.flatMap((section) =>
    section.items.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.a,
      },
    }))
  ),
};

export default function FaqPage() {
  return (
    <div className="bg-white">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
      />
      <section className="border-b border-zinc-100 bg-zinc-50 px-4 py-12 sm:px-6 text-center">
        <div className="mx-auto max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-widest text-red-700 mb-2">Help center</p>
          <h1 className="text-3xl font-bold text-zinc-900 sm:text-4xl">Frequently asked questions</h1>
          <p className="mt-3 text-zinc-500">
            Can't find your answer?{" "}
            <Link href="/support" className="font-semibold text-red-600 hover:underline">
              Contact support →
            </Link>
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-4 py-14 sm:px-6 space-y-12">
        {faqs.map((section) => (
          <div key={section.section}>
            <h2 className="text-xs font-bold uppercase tracking-widest text-zinc-400 mb-5">{section.section}</h2>
            <div className="space-y-5">
              {section.items.map((item) => (
                <div key={item.q} className="rounded-2xl border border-zinc-200 bg-zinc-50 p-5">
                  <p className="font-semibold text-zinc-900">{item.q}</p>
                  <p className="mt-2 text-sm text-zinc-600 leading-relaxed">{item.a}</p>
                </div>
              ))}
            </div>
          </div>
        ))}
      </section>

      <p className="mx-auto max-w-3xl px-4 pb-10 text-sm text-zinc-600 sm:px-6">
        Can't find your business on Google at all? Work through the{" "}
        <a href="/blog/google-business-profile-not-showing-up" className="font-medium text-red-800 underline">Business Profile not showing up checklist</a>.
      </p>

      <section className="border-t border-zinc-200 bg-zinc-900 px-4 py-14 sm:px-6 text-center">
        <div className="mx-auto max-w-xl space-y-4">
          <h2 className="text-2xl font-bold text-white">Ready to let it run itself?</h2>
          <p className="text-zinc-400 text-sm">Free visibility score, usually in under a minute. No email or credit card required.</p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <Link href="/scan" className="rounded-full bg-white px-7 py-3 text-sm font-bold text-zinc-900 hover:bg-zinc-100">
              Get my free score
            </Link>
            <Link href="/start" className="rounded-full bg-red-600 px-7 py-3 text-sm font-bold text-white hover:bg-red-500">
              Start your 14-day free trial
            </Link>
          </div>
          <p className="text-xs text-zinc-600">14-day free trial, then $29.99/month · Cancel anytime</p>
        </div>
      </section>
    </div>
  );
}
