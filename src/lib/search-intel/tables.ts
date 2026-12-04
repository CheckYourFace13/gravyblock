/**
 * The Search Console figures a growth decision needs, kept with each report: top queries and pages with their landing pages, movement over 7, 28 and 90 days,
 * and page-one and page-two openings. Built only from rows Google returned. A query or page missing from Google's rows is never turned into a measured zero
 * for a window that could not be read, and query rows are only the part Google does not withhold.
 */
import { expectedCtr, type QueryRow, type Row } from "./analysis";

export type Window = { start: string; end: string };
export type Pair = { clicks: number; impressions: number; prevClicks: number; prevImpressions: number };
export type SearchRow = {
  key: string;
  /** landing page of a query, from the page and query table */
  page?: string;
  /** biggest searches of a page */
  queries?: Array<{ query: string; clicks: number; impressions: number; position: number }>;
  clicks: number;
  impressions: number;
  position: number | null;
  prevClicks: number;
  prevImpressions: number;
  prevPosition: number | null;
  w7: Pair | null;
  w90: Pair | null;
};
export type SearchTables = {
  windows: { d7: Window; d28: Window; d90: Window };
  /** false when stored history does not reach back over the earlier 90-day window: no 90-day comparison is made */
  valid90: boolean;
  queries: SearchRow[];
  pages: SearchRow[];
  strikeOne: SearchRow[];
  strikeTwo: SearchRow[];
};

export type TableInput = {
  windows: SearchTables["windows"];
  valid90: boolean;
  q7: [QueryRow[] | null, QueryRow[] | null];
  q28: [QueryRow[] | null, QueryRow[] | null];
  q90: [QueryRow[] | null, QueryRow[] | null];
  p7: [QueryRow[] | null, QueryRow[] | null];
  p28: [QueryRow[] | null, QueryRow[] | null];
  p90: [QueryRow[] | null, QueryRow[] | null];
  rows: Row[];
};

const index = (r: QueryRow[] | null) => new Map((r ?? []).map((x) => [x.key, x]));

function join(w7: TableInput["q7"], w28: TableInput["q28"], w90: TableInput["q90"], valid90: boolean, max: number): SearchRow[] {
  const [c7, p7, c28, p28, c90, p90] = [index(w7[0]), index(w7[1]), index(w28[0]), index(w28[1]), index(w90[0]), index(w90[1])];
  const pair = (key: string, cur: Map<string, QueryRow>, prev: Map<string, QueryRow>, read: boolean): Pair | null =>
    read ? { clicks: cur.get(key)?.clicks ?? 0, impressions: cur.get(key)?.impressions ?? 0, prevClicks: prev.get(key)?.clicks ?? 0, prevImpressions: prev.get(key)?.impressions ?? 0 } : null;
  const keys = [...new Set([...c28.keys(), ...p28.keys()])];
  const out = keys.map((key): SearchRow => ({
    key,
    clicks: c28.get(key)?.clicks ?? 0,
    impressions: c28.get(key)?.impressions ?? 0,
    position: c28.get(key)?.position ?? null,
    prevClicks: p28.get(key)?.clicks ?? 0,
    prevImpressions: p28.get(key)?.impressions ?? 0,
    prevPosition: p28.get(key)?.position ?? null,
    w7: pair(key, c7, p7, Boolean(w7[0] && w7[1])),
    w90: pair(key, c90, p90, valid90 && Boolean(w90[0] && w90[1])),
  }));
  // what earns visits first, then audience, then what used to (so a lost page or search is not forgotten)
  return out.sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions || b.prevClicks - a.prevClicks || b.prevImpressions - a.prevImpressions).slice(0, max);
}

function keep(all: SearchRow[], max: number): SearchRow[] {
  const by = (f: (r: SearchRow) => number, n: number) => [...all].sort((a, b) => f(b) - f(a)).slice(0, n);
  return [...new Set([...by((r) => r.clicks * 1e6 + r.impressions, max / 3), ...by((r) => r.impressions, max / 3), ...by((r) => Math.abs(r.clicks - r.prevClicks) * 1000 + Math.abs(r.impressions - r.prevImpressions), max / 3)])];
}

export function buildTables(i: TableInput): SearchTables {
  const landing = new Map<string, Row[]>();
  const byPage = new Map<string, Row[]>();
  for (const r of i.rows) {
    (landing.get(r.query) ?? landing.set(r.query, []).get(r.query)!).push(r);
    (byPage.get(r.page) ?? byPage.set(r.page, []).get(r.page)!).push(r);
  }
  const top = (rows: Row[] | undefined) => (rows ?? []).slice().sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions);
  const queries = keep(join(i.q7, i.q28, i.q90, i.valid90, 100_000), 240).map((r) => ({ ...r, page: top(landing.get(r.key))[0]?.page }));
  const pages = keep(join(i.p7, i.p28, i.p90, i.valid90, 100_000), 180).map((r) => ({ ...r, queries: top(byPage.get(r.key)).slice(0, 3).map((q) => ({ query: q.query, clicks: q.clicks, impressions: q.impressions, position: Number(q.position.toFixed(1)) })) }));
  const strike = (lo: number, hi: number) => queries.filter((r) => r.impressions >= 10 && r.position !== null && r.position > lo && r.position <= hi && r.page).sort((a, b) => b.impressions - a.impressions).slice(0, 12);
  return { windows: i.windows, valid90: i.valid90, queries, pages, strikeOne: strike(3, 10.5), strikeTwo: strike(10.5, 20.5) };
}

/** Rows whose click rate is far under what is usual for the position. At the very top this often means Google answers on the results page itself. */
export function underClicked(t: SearchTables, minImpr = 50): Array<SearchRow & { usual: number; caveat: string }> {
  return t.queries
    .filter((r) => r.impressions >= minImpr && r.position !== null && r.position <= 15 && r.clicks / r.impressions < expectedCtr(Math.max(1, r.position)) * 0.4)
    .sort((a, b) => b.impressions - a.impressions)
    .map((r) => ({ ...r, usual: expectedCtr(Math.max(1, r.position!)), caveat: r.position! <= 3.5 ? "low confidence: at the top of the page a low rate often means Google answers there (AI overview, answer box)" : "medium confidence" }));
}
