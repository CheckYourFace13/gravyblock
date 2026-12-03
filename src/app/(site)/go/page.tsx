import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Automated Local SEO for Small Businesses",
  description:
    "Stop paying an agency. GravyBlock decides what will help and does it automatically: website content, Google Business Profile posts, Google review replies, and rank tracking. Free scan, no credit card.",
  robots: { index: false }, // Paid traffic page — keep SEO equity on homepage
};

const wins = [
  { icon: "✍️", text: "Articles written from your own website and published to your connected site" },
  { icon: "🔗", text: "Personalized outreach to relevant local organizations; links counted only once verified live" },
  { icon: "⭐", text: "Google review replies posted automatically once Google is connected" },
  { icon: "📍", text: "Weekly Google Business Profile posts, using your own website images" },
  { icon: "🤖", text: "ChatGPT, Perplexity, Gemini checked for your business" },
  { icon: "📊", text: "Competitor comparison with review gap in every scan report" },
];

export default function GoPage() {
  return (
    <div className="min-h-screen bg-white">
      {/* Urgency bar */}
      <div className="bg-red-600 px-4 py-2.5 text-center text-xs font-bold text-white tracking-wide">
        GravyBlock: $29.99/month. Free scan first, cancel anytime, 30-day money-back guarantee after your first payment
      </div>

      <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6">
        <div className="grid gap-12 lg:grid-cols-2 lg:gap-16 items-start">

          {/* Left: value prop */}
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-red-700 mb-3">Local SEO autopilot</p>
            <h1 className="text-4xl font-bold tracking-tight text-zinc-900 sm:text-5xl leading-tight">
              Stop doing SEO.<br />GravyBlock does it for you.
            </h1>
            <p className="mt-5 text-lg text-zinc-600 leading-relaxed">
              GravyBlock is $29.99/month. It decides what will help and does it automatically — publishing website content, posting to Google, replying to Google reviews, running local outreach, and tracking your Google rankings.
            </p>

            <ul className="mt-8 space-y-3">
              {wins.map((w) => (
                <li key={w.text} className="flex items-center gap-3 text-sm text-zinc-700">
                  <span className="text-lg shrink-0">{w.icon}</span>
                  {w.text}
                </li>
              ))}
            </ul>

            <div className="mt-8 rounded-2xl border border-zinc-200 bg-zinc-50 p-5 space-y-2">
              <div className="flex justify-between text-sm">
                <span className="font-semibold text-red-700">GravyBlock</span>
                <span className="font-bold text-emerald-700">$29.99/mo</span>
              </div>
            </div>
          </div>

          {/* Right: scan CTA card */}
          <div className="lg:sticky lg:top-8">
            <div className="rounded-3xl border border-zinc-200 bg-white p-8 shadow-lg">
              <p className="text-xs font-bold uppercase tracking-widest text-red-700 mb-1">Free visibility scan</p>
              <h2 className="text-2xl font-bold text-zinc-900">See your Google score, usually in under a minute</h2>
              <p className="mt-2 text-sm text-zinc-500">
                Find out exactly why competitors outrank you. No credit card, no signup required to run your scan.
              </p>

              <div className="mt-6 space-y-3">
                <Link
                  href="/scan"
                  className="flex w-full items-center justify-center rounded-full bg-red-600 px-6 py-3.5 text-sm font-bold text-white hover:bg-red-500 shadow-sm transition"
                >
                  Get my free visibility score
                </Link>
                <Link
                  href="/start"
                  className="flex w-full items-center justify-center rounded-full border border-zinc-300 bg-white px-6 py-3.5 text-sm font-bold text-zinc-900 hover:bg-zinc-50 transition"
                >
                  Start your 14-day free trial
                </Link>
              </div>

              <div className="mt-5 space-y-2 text-xs text-zinc-400">
                <p className="flex items-center gap-1.5">
                  <span className="text-emerald-500 font-bold">✓</span>
                  Free scan, no credit card required
                </p>
                <p className="flex items-center gap-1.5">
                  <span className="text-emerald-500 font-bold">✓</span>
                  30-day money-back guarantee after your first payment
                </p>
                <p className="flex items-center gap-1.5">
                  <span className="text-emerald-500 font-bold">✓</span>
                  Cancel anytime, no contracts
                </p>
              </div>
            </div>

            <div className="mt-4 rounded-2xl border border-zinc-100 bg-zinc-50 p-4 text-xs text-zinc-500">
              <p className="font-semibold text-zinc-700 mb-1">Works for any local business</p>
              Restaurants · Dentists · HVAC · Plumbers · Salons · Lawyers · Chiropractors · Real estate agents · Contractors · And more
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
