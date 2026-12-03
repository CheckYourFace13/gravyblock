import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "GravyBlock on Product Hunt — Local SEO That Runs Itself",
  description:
    "GravyBlock automates local SEO for small businesses. Website content, Google Business Profile posts, personalized local outreach, review monitoring and Google review replies, and Google ranking tracking. Free scan. Product Hunt exclusive: 50% off your first 2 months.",
  robots: { index: false }, // PH page shouldn't compete with homepage in search
};

const features = [
  {
    icon: "✍️",
    title: "Weekly content published to your site",
    desc: "Articles written from your own website's facts are published to your connected WordPress, Webflow or Shopify site and checked live. No login needed.",
  },
  {
    icon: "📣",
    title: "Google Business Profile on autopilot",
    desc: "A weekly Google Business Profile post and your own website images keep your listing active, once Google is connected.",
  },
  {
    icon: "🔗",
    title: "Local outreach",
    desc: "We find relevant local organizations and pitch one useful page from your website to a real published contact, with one follow-up. A link only counts once verified live. Links are never guaranteed.",
  },
  {
    icon: "⭐",
    title: "Review monitoring + automatic Google replies",
    desc: "New Google, Yelp and TripAdvisor reviews are monitored and you are alerted. Replies to Google reviews are posted automatically once Google is connected; Yelp and TripAdvisor are monitored and flagged since their APIs don't allow automatic replies.",
  },
  {
    icon: "🤖",
    title: "AI search visibility check",
    desc: "Each month we check whether AI assistants mention your business. Results are reported over time.",
  },
  {
    icon: "📊",
    title: "Competitor gap analysis",
    desc: "See who outranks you and how many more reviews they have in your free scan.",
  },
];

const faqs = [
  {
    q: "Does this actually publish to my site automatically?",
    a: "Yes, for WordPress, Webflow and Shopify sites. Connect your site once and GravyBlock publishes automatically from then on. Other platforms aren't supported for automatic publishing yet — content publishing waits for a supported connection, but everything else keeps running.",
  },
  {
    q: "What if I don't have a Google Business Profile?",
    a: "You can still run a scan using your website URL. GravyBlock will audit your site and give you a fix queue. GBP features activate when you claim your profile.",
  },
  {
    q: "Is the free scan actually free?",
    a: "Yes. No credit card, no account and no email needed. Search your business and the full report opens when the scan finishes, usually in under a minute. Emailing yourself a copy is optional.",
  },
  {
    q: "How is this different from BrightLocal or Semrush?",
    a: "BrightLocal and Semrush are established platforms with broad toolsets. GravyBlock is a single-price option that decides what will help and does it automatically: publishing website content, posting to Google, replying to Google reviews, running local outreach, and monitoring reviews and rankings.",
  },
  {
    q: "Who is this for?",
    a: "Any local business that gets customers through Google: restaurants, dentists, HVAC, plumbers, salons, lawyers, contractors. If you have a Google Business Profile, GravyBlock can help.",
  },
];

export default function LaunchPage() {
  return (
    <div className="bg-white">
      {/* PH Banner */}
      <div className="bg-gradient-to-r from-orange-500 to-red-600 px-4 py-3 text-center text-sm font-semibold text-white">
        👋 Hey Product Hunt — GravyBlock is $29.99/month, with a free scan first and a 30-day money-back guarantee after your first payment
      </div>

      {/* Hero */}
      <section className="bg-gradient-to-b from-red-50 to-white px-4 pt-14 pb-12 sm:px-6 text-center">
        <div className="mx-auto max-w-3xl space-y-5">
          <div className="inline-flex items-center gap-2 rounded-full border border-orange-200 bg-orange-50 px-4 py-1.5">
            <span className="text-base">🚀</span>
            <span className="text-xs font-bold uppercase tracking-widest text-orange-700">Launching on Product Hunt today</span>
          </div>
          <h1 className="text-4xl font-bold tracking-tight text-zinc-900 sm:text-5xl lg:text-6xl leading-[1.08]">
            More customers find you.<br className="hidden sm:block" /> You do not lift a finger.
          </h1>
          <p className="mx-auto max-w-xl text-lg text-zinc-600">
            GravyBlock reads your real website and Google profile, figures out what will help, and does it automatically — website content, Google Business Profile posts, local outreach, review requests, and rank tracking. <strong className="text-zinc-800">Set up once. It takes it from there.</strong>
          </p>
          <p className="text-sm text-zinc-500">
            Built for restaurants, dentists, contractors, salons, lawyers, and any local business that gets customers through Google.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <Link
              href="/scan"
              className="rounded-full bg-red-600 px-8 py-3.5 text-sm font-bold text-white hover:bg-red-500 shadow-sm"
            >
              Get my free visibility score
            </Link>
            <Link
              href="/start"
              className="rounded-full bg-zinc-900 px-8 py-3.5 text-sm font-bold text-white hover:bg-zinc-800 shadow-sm"
            >
              Start your 14-day free trial
            </Link>
          </div>
          <div className="flex flex-wrap justify-center gap-x-5 gap-y-1 pt-1 text-xs text-zinc-500">
            <span>✓ Free scan, no credit card</span>
            <span>✓ 60-second results</span>
            <span>✓ 30-day money-back guarantee after your first payment</span>
            <span>✓ Cancel anytime</span>
          </div>
        </div>
      </section>

      {/* Problem */}
      <section className="border-y border-zinc-100 bg-zinc-900 px-4 py-10 sm:px-6 text-center">
        <div className="mx-auto max-w-3xl space-y-3">
          <p className="text-xs font-bold uppercase tracking-widest text-zinc-400">The problem</p>
          <p className="text-2xl font-bold text-white">
            Local SEO agencies charge $1,000–$3,000/month.<br className="hidden sm:block" /> Most of it is work a machine can do better.
          </p>
          <p className="text-zinc-400 text-sm max-w-xl mx-auto">
            GravyBlock decides which of these will actually help your business and does them automatically — publishing content, sending outreach, monitoring reviews, tracking rankings — so you do not have to hire an agency or remember to log in.
          </p>
        </div>
      </section>

      {/* Features */}
      <section className="px-4 py-14 sm:px-6">
        <div className="mx-auto max-w-5xl">
          <p className="mb-8 text-center text-xs font-bold uppercase tracking-widest text-zinc-400">What GravyBlock does automatically</p>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((f) => (
              <div key={f.title} className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
                <div className="text-2xl mb-3">{f.icon}</div>
                <p className="font-semibold text-zinc-900">{f.title}</p>
                <p className="mt-2 text-sm text-zinc-500 leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section className="border-y border-zinc-100 bg-zinc-50 px-4 py-14 sm:px-6">
        <div className="mx-auto max-w-4xl">
          <p className="mb-2 text-center text-xs font-bold uppercase tracking-widest text-zinc-400">Pricing</p>
          <p className="mb-2 text-center text-2xl font-bold text-zinc-900">GravyBlock — $29.99/month</p>
          <p className="mb-6 text-center text-sm text-zinc-600">One plan. Free scan first. Cancel anytime · 30-day money-back guarantee after your first payment.</p>
          <div className="text-center">
            <a href="/scan" className="inline-block rounded-full bg-red-600 px-8 py-3.5 text-sm font-bold text-white hover:bg-red-500">
              Scan my business free →
            </a>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="px-4 py-14 sm:px-6">
        <div className="mx-auto max-w-3xl">
          <p className="mb-8 text-center text-xs font-bold uppercase tracking-widest text-zinc-400">Quick answers</p>
          <div className="space-y-4">
            {faqs.map((f) => (
              <div key={f.q} className="rounded-2xl border border-zinc-200 bg-zinc-50 p-5">
                <p className="font-semibold text-zinc-900">{f.q}</p>
                <p className="mt-2 text-sm text-zinc-600 leading-relaxed">{f.a}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="border-t border-zinc-200 bg-zinc-900 px-4 py-16 sm:px-6 text-center">
        <div className="mx-auto max-w-2xl space-y-5">
          <p className="text-xs font-bold uppercase tracking-widest text-zinc-400">Product Hunt exclusive</p>
          <h2 className="text-3xl font-bold text-white">
            Run your free scan. See where you stand.
          </h2>
          <p className="text-zinc-400 text-sm">
            Usually under a minute. No credit card. If you decide to start GravyBlock, it is $29.99/month with a 30-day money-back guarantee after your first payment.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <Link href="/scan" className="rounded-full bg-white px-8 py-3.5 text-sm font-bold text-zinc-900 hover:bg-zinc-100">
              Get my free score
            </Link>
            <Link href="/start" className="rounded-full bg-red-600 px-8 py-3.5 text-sm font-bold text-white hover:bg-red-500">
              Start your 14-day free trial
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
