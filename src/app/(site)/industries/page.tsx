import type { Metadata } from "next";
import Link from "next/link";
import { INDUSTRY_PAGES, INDUSTRY_SLUGS } from "@/lib/content/industries/registry";

export const metadata: Metadata = {
  title: "Local SEO by industry — restaurants, dentists, contractors, salons & more",
  description:
    "GravyBlock industry guides for local businesses: restaurants, dentists, contractors, salons, lawyers, plumbers, real estate agents, and more. Free scan for any business type.",
  alternates: { canonical: "https://gravyblock.com/industries" },
};

const cards = INDUSTRY_SLUGS.map((slug) => {
  const p = INDUSTRY_PAGES[slug];
  return {
    slug,
    title: p.eyebrow,
    description: p.metaDescription,
    href: `/industries/${slug}`,
  };
});

export default function IndustriesIndexPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6">
      <p className="text-xs font-semibold uppercase tracking-[0.25em] text-red-800">By industry</p>
      <h1 className="mt-3 text-4xl font-semibold tracking-tight text-zinc-900">Local SEO for your industry: specific playbooks, free scan</h1>
      <p className="mt-4 text-lg text-zinc-600">
        Every industry has different ranking signals. Pick yours to see the specific GBP fields, review platforms, content types, and search terms that matter most for your business, plus what GravyBlock automates.
      </p>

      <ul className="mt-10 space-y-4">
        {cards.map((c) => (
          <li key={c.slug}>
            <Link
              href={c.href}
              className="block rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm transition hover:border-red-200"
            >
              <h2 className="text-lg font-semibold text-zinc-900">{c.title}</h2>
              <p className="mt-2 text-sm text-zinc-600">{c.description}</p>
              <p className="mt-3 text-sm font-semibold text-red-800">Read industry guide</p>
            </Link>
          </li>
        ))}
      </ul>

      <section className="mt-12 rounded-2xl border border-zinc-200 bg-zinc-50/80 p-6">
        <h2 className="text-lg font-semibold text-zinc-900">Hospitality deep dives</h2>
        <p className="mt-2 text-sm text-zinc-600">
          Focused landing pages for operators who want a tighter narrative on top of the hospitality index above.
        </p>
        <ul className="mt-4 space-y-2 text-sm font-medium">
          <li>
            <Link href="/for-restaurants" className="text-red-800 hover:underline">
              Restaurants
            </Link>
          </li>
          <li>
            <Link href="/for-bars" className="text-red-800 hover:underline">
              Bars
            </Link>
          </li>
          <li>
            <Link href="/for-breweries" className="text-red-800 hover:underline">
              Breweries and taprooms
            </Link>
          </li>
        </ul>
      </section>

      <section className="mt-6 rounded-2xl border border-zinc-200 bg-white p-6">
        <h2 className="text-lg font-semibold text-zinc-900">Looking for your trade?</h2>
        <p className="mt-2 text-sm leading-relaxed text-zinc-600">
          See what GravyBlock does for <Link href="/for-plumbers" className="text-red-800 underline">plumbers</Link> and{" "}
          <Link href="/for-contractors" className="text-red-800 underline">contractors</Link>, for{" "}
          <Link href="/for-dentists" className="text-red-800 underline">dental practices</Link>,{" "}
          <Link href="/for-chiropractors" className="text-red-800 underline">chiropractors</Link>,{" "}
          <Link href="/for-salons" className="text-red-800 underline">salons and spas</Link> and other{" "}
          <Link href="/for-health-wellness" className="text-red-800 underline">health and wellness businesses</Link>, for{" "}
          <Link href="/for-lawyers" className="text-red-800 underline">law firms</Link> and for{" "}
          <Link href="/for-real-estate-agents" className="text-red-800 underline">real estate agents</Link>.
        </p>
      </section>

      <div className="mt-10 flex flex-wrap gap-3">
        <Link
          href="/scan"
          className="inline-flex rounded-full bg-zinc-900 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-zinc-800"
        >
          Run the free scan
        </Link>
        <Link href="/guides" className="inline-flex rounded-full border border-zinc-300 px-6 py-3 text-sm font-semibold text-zinc-900 hover:border-zinc-400">
          Browse guides
        </Link>
      </div>
    </div>
  );
}
