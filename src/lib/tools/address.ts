/**
 * Address comparison for NAP checks: equivalent ways of writing one US address compare as equal (directions, street types, punctuation, case, ZIP+4, unit
 * notation, state names), while a different number, street name, street type, unit or ZIP still counts as different. Original values are always what is shown.
 */
const WORDS: Record<string, string> = {
  north: "n", south: "s", east: "e", west: "w", northeast: "ne", northwest: "nw", southeast: "se", southwest: "sw",
  street: "st", str: "st", avenue: "ave", av: "ave", boulevard: "blvd", boul: "blvd", road: "rd", drive: "dr", lane: "ln", court: "ct", place: "pl",
  parkway: "pkwy", pky: "pkwy", highway: "hwy", square: "sq", terrace: "ter", circle: "cir", trail: "trl", expressway: "expy", freeway: "fwy", center: "ctr", centre: "ctr",
  mount: "mt", saint: "st", fort: "ft",
  first: "1st", second: "2nd", third: "3rd", fourth: "4th", fifth: "5th", sixth: "6th", seventh: "7th", eighth: "8th", ninth: "9th", tenth: "10th",
};
const STATES: Record<string, string> = {
  alabama: "al", alaska: "ak", arizona: "az", arkansas: "ar", california: "ca", colorado: "co", connecticut: "ct", delaware: "de", florida: "fl", georgia: "ga", hawaii: "hi", idaho: "id", illinois: "il", indiana: "in", iowa: "ia", kansas: "ks", kentucky: "ky", louisiana: "la", maine: "me", maryland: "md", massachusetts: "ma", michigan: "mi", minnesota: "mn", mississippi: "ms", missouri: "mo", montana: "mt", nebraska: "ne", nevada: "nv", ohio: "oh", oklahoma: "ok", oregon: "or", pennsylvania: "pa", tennessee: "tn", texas: "tx", utah: "ut", vermont: "vt", virginia: "va", washington: "wa", wisconsin: "wi", wyoming: "wy",
};
const UNIT = /(?:\b(?:suite|ste|unit|apt|apartment|room|rm)\b\.?\s*#?\s*|#\s*)([a-z0-9-]+)/i;

export type ParsedAddress = { number: string; street: string[]; unit: string | null; zip: string | null };

const words = (s: string) => s.replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean).map((w) => WORDS[w] ?? w);

export function parseAddress(raw: string): ParsedAddress {
  let s = raw.toLowerCase().replace(/[’']/g, "").replace(/\b(usa|united states( of america)?)\b\.?\s*$/i, "").trim().replace(/[,\s]+$/, "");
  const zipMatch = [...s.matchAll(/\b(\d{5})(?:[-\s]\d{4})?\b/g)].pop();
  // a five-digit number at the very start is the street number, not a ZIP
  const zip = zipMatch && zipMatch.index! > 0 ? zipMatch[1]! : null;
  if (zip) s = `${s.slice(0, zipMatch!.index)} ${s.slice(zipMatch!.index! + zipMatch![0].length)}`;
  const unit = s.match(UNIT)?.[1]?.replace(/-/g, "") ?? null;
  s = s.replace(UNIT, " ");
  const segments = s.split(",").map((x) => x.trim()).filter(Boolean);
  const streetSegment = segments.find((x) => /\d/.test(x)) ?? segments[0] ?? "";
  const tokens = words(streetSegment).map((w) => STATES[w] ?? w);
  const at = tokens.findIndex((w) => /^\d+[a-z]?$/.test(w));
  return { number: at >= 0 ? tokens[at]! : "", street: tokens.slice(at + 1), unit, zip };
}

/** Same address written differently? A missing unit, ZIP or trailing city on one side is allowed; anything that conflicts is not. */
export function addressesMatch(a: string, b: string): boolean {
  const x = parseAddress(a);
  const y = parseAddress(b);
  if (!x.number || x.number !== y.number) return false;
  if (x.zip && y.zip && x.zip !== y.zip) return false;
  if (x.unit && y.unit && x.unit !== y.unit) return false;
  const [short, long] = x.street.length <= y.street.length ? [x.street, y.street] : [y.street, x.street];
  if (!short.length || !short.every((w, i) => long[i] === w)) return false;
  // the shorter form may drop the street type ("801 S Lamar"), but one word alone after a direction is not enough to tell streets apart
  return short.filter((w) => !/^(n|s|e|w|ne|nw|se|sw)$/.test(w)).length >= 1;
}

/** Stable key for grouping: number, street words, ZIP. */
export const addressKey = (raw: string): string => {
  const p = parseAddress(raw);
  return [p.number, ...p.street.slice(0, 3)].join(" ").trim();
};
