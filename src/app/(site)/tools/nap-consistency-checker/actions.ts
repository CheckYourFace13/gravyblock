"use server";

import { getGooglePlaceDetails } from "@/lib/integrations/google-places";
import { safeFetchText } from "@/lib/net/safe-fetch";
import { factsFromHtml } from "@/lib/truth/extract";
import { digits, nameKey } from "@/lib/citations/engine";
import { addressesMatch } from "@/lib/tools/address";
import { allow, clientKey } from "@/lib/tools/rate-limit";

export type NapRow = {
  field: "Business name" | "Address" | "Phone";
  google: string | null;
  website: string | null;
  status: "match" | "different" | "not_on_website" | "not_on_google" | "couldnt_check";
};

export type NapResult =
  | { ok: true; businessName: string; website: string | null; websiteChecked: boolean; rows: NapRow[] }
  | { ok: false; error: string };

function compare(google: string | null, sites: string[], same: (a: string, b: string) => boolean, checked: boolean): { website: string | null; status: NapRow["status"] } {
  // an unreadable website is unknown, never "missing"
  if (!checked) return { website: null, status: "couldnt_check" };
  if (!google) return { website: sites[0] ?? null, status: "not_on_google" };
  if (!sites.length) return { website: null, status: "not_on_website" };
  const hit = sites.find((s) => same(google, s));
  return hit ? { website: hit, status: "match" } : { website: sites[0], status: "different" };
}

const loose = (norm: (s: string) => string) => (a: string, b: string) => {
  const x = norm(a);
  const y = norm(b);
  return Boolean(x && y) && (x === y || x.includes(y) || y.includes(x));
};

/** Compares a business's Google listing with what its own website publishes, using the same normalization as the paid citation engine. */
export async function checkNapAction(placeId: string): Promise<NapResult> {
  if (!allow("nap", await clientKey(), { perHour: 8, perDay: 400 })) {
    return { ok: false, error: "Too many checks right now. Please try again in a little while." };
  }
  if (!placeId || placeId.length > 200) return { ok: false, error: "Choose your business from the list first." };
  try {
    const place = await getGooglePlaceDetails(placeId);
    let sites = { name: [] as string[], address: [] as string[], phone: [] as string[] };
    let websiteChecked = false;
    if (place.website) {
      const res = await safeFetchText(place.website, { timeoutMs: 8000, maxBytes: 600_000, accept: "text/html" });
      if (res.ok) {
        websiteChecked = true;
        const facts = factsFromHtml(res.body, res.finalUrl, { isHomepage: true });
        const vals = (k: string) => [...new Set(facts.filter((f) => f.key === k).map((f) => f.value.trim()).filter(Boolean))];
        sites = { name: vals("name"), address: vals("address"), phone: vals("phone") };
      }
    }
    const rows: NapRow[] = [
      { field: "Business name", google: place.displayName || null, ...compare(place.displayName || null, sites.name, loose(nameKey), websiteChecked) },
      { field: "Address", google: place.formattedAddress || null, ...compare(place.formattedAddress || null, sites.address, addressesMatch, websiteChecked) },
      { field: "Phone", google: place.phone || null, ...compare(place.phone || null, sites.phone, (a, b) => digits(a).slice(-10) === digits(b).slice(-10) && digits(a).length >= 7, websiteChecked) },
    ];
    return { ok: true, businessName: place.displayName, website: place.website ?? null, websiteChecked, rows };
  } catch {
    return { ok: false, error: "We could not check that business right now. Please try again." };
  }
}
