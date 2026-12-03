import type { Metadata } from "next";
import Link from "next/link";
import { listHouseAccounts } from "@/lib/house";
import { loadReports, summarizePortfolio } from "@/lib/search-intel";
import { weekEndingFor } from "@/lib/search-intel/gather";
import { loadLedger } from "@/lib/search-intel/ledger";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Weekly search and competitor reports" };

export default async function SearchReportsIndex() {
  const week = weekEndingFor(new Date());
  const houses = await listHouseAccounts();
  const reports = await loadReports(week);
  const s = summarizePortfolio(reports, houses.map((h) => h.name), week);
  const done = await Promise.all(houses.map(async (h) => ({ h, l: await loadLedger(h.id).catch(() => null) })));
  return (
    <div className="space-y-4 p-6 text-sm">
      <h1 className="text-xl font-semibold text-zinc-900">Weekly search and competitor reports, week ending {week}</h1>
      <p className="text-zinc-600">Google search clicks and impressions only (not total website visitors). Read only: GravyBlock never edits these sites; each report ends with one prompt for the site&apos;s own developer.</p>
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="border-b border-zinc-300 text-xs uppercase text-zinc-500">
            <th className="py-2">Site</th><th>28-day clicks</th><th>vs before</th><th>7-day clicks</th><th>vs before</th><th>Data</th><th></th>
          </tr>
        </thead>
        <tbody>
          {houses.map((h) => {
            const r = s.rows.find((x) => x.businessId === h.id);
            return (
              <tr key={h.id} className="border-b border-zinc-100">
                <td className="py-2 font-medium">{h.name}</td>
                <td>{r?.clicks28 ?? "n/a"}</td>
                <td>{r && r.clicks28 !== null && r.clicks28Prev !== null ? `${r.clicks28 - r.clicks28Prev >= 0 ? "+" : ""}${r.clicks28 - r.clicks28Prev}` : "n/a"}</td>
                <td>{r?.clicks7 ?? "n/a"}</td>
                <td>{r && r.clicks7 !== null && r.clicks7Prev !== null ? `${r.clicks7 - r.clicks7Prev >= 0 ? "+" : ""}${r.clicks7 - r.clicks7Prev}` : "n/a"}</td>
                <td>{r ? `${r.status}, ${r.sample === "ok" ? "usable sample" : `${r.sample} sample`}` : "not generated yet"}</td>
                <td>{r ? <Link className="font-semibold text-red-800 underline" href={`/admin/house/search-reports/${h.id}`}>Open report and prompt</Link> : null}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="overflow-x-auto">
        <h2 className="mt-4 font-semibold text-zinc-900">What GravyBlock actually did, last 30 days</h2>
        <p className="text-zinc-600">Only published and verified work counts. Drafts, queued items and applications are shown separately. Referral visitors and sign-ups are not measured for any of these sites yet.</p>
        <table className="w-full min-w-[900px] border-collapse text-left">
          <thead>
            <tr className="border-b border-zinc-300 text-xs uppercase text-zinc-500">
              <th className="py-2">Site</th><th>Opportunities found</th><th>Content created</th><th>Actually published</th><th>Directory submissions</th><th>Backlinks verified</th><th>Referral visitors</th><th>Sign-ups</th><th>Failed or blocked</th>
            </tr>
          </thead>
          <tbody>
            {done.map(({ h, l }) => (
              <tr key={h.id} className="border-b border-zinc-100">
                <td className="py-2 font-medium">{h.name}</td>
                <td>{l ? l.discovered.searchOpportunities + l.discovered.linkProspects : "n/a"}</td>
                <td>{l ? `${l.created.videos} videos, ${l.created.contentDrafts} drafts` : "n/a"}</td>
                <td>{l ? `${l.published.publicVideos} public videos, ${l.published.articles} articles${l.published.indexNowUrls ? `, ${l.published.indexNowUrls} IndexNow URLs` : ""}` : "n/a"}</td>
                <td>{l?.directorySubmissions ?? "n/a"}</td>
                <td>{l?.backlinksVerified ?? "n/a"}</td>
                <td>not measured</td>
                <td>not measured</td>
                <td>{l ? `${l.failedOrBlocked.failedVideos} uploads failed, ${l.failedOrBlocked.videosAwaitingApproval} await approval, ${l.failedOrBlocked.contentNeverPublished} unconnected` : "n/a"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div>
        <h2 className="mt-4 font-semibold text-zinc-900">Top five priorities</h2>
        <ol className="list-decimal pl-5 text-zinc-700">{s.priorities.map((p, i) => <li key={i}>{p.site}: {p.title}</li>)}</ol>
      </div>
    </div>
  );
}
