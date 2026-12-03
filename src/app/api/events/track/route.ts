import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { trackFunnelEvent, type FunnelEventType } from "@/lib/events/track";
import { getAttributionToken, setAttributionToken } from "@/lib/events/attribution";
import { trafficExclusion } from "@/lib/events/internal-traffic";

export const dynamic = "force-dynamic";

const SESSION_COOKIE = "gb_visitor";
const VALID_TYPES = new Set<FunnelEventType>([
  "report_landed",
  "scan_page_viewed",
  "scan_started",
  "tool_used",
  "scan_completed",
  "report_unlocked",
  "pricing_viewed",
  "checkout_started",
  "checkout_completed",
  "lead_form_submitted",
  "scale_cta_clicked",
  "start_page_viewed",
  "scan_form_interacted",
  "scan_submitted",
  "scan_submit_failed",
  "page_engaged",
]);

/**
 * Lightweight first-party funnel beacon for steps with no dedicated server
 * action (pricing view, scan start on the client). Never blocks the page —
 * client callers should fire-and-forget this.
 */
export async function POST(req: NextRequest): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  const p = body as Record<string, unknown>;
  const eventType = typeof p.eventType === "string" ? p.eventType : "";
  if (!VALID_TYPES.has(eventType as FunnelEventType)) {
    return NextResponse.json({ ok: false, error: "Unknown event type" }, { status: 400 });
  }

  const jar = await cookies();
  const excluded = trafficExclusion(jar, req.headers.get("user-agent"));
  let sessionId = jar.get(SESSION_COOKIE)?.value;
  if (!sessionId) {
    sessionId = randomUUID();
    jar.set(SESSION_COOKIE, sessionId, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 90,
    });
  }

  // A token arriving in the body (from ?src= on a fresh outreach-link
  // landing) establishes attribution for the rest of this visitor's
  // session; otherwise inherit whatever the cookie already carries, so
  // later steps (pricing view, checkout) stay attributed without every
  // caller needing to know about the token.
  const incomingToken = typeof p.attributionToken === "string" ? p.attributionToken.slice(0, 200) : null;
  if (incomingToken) await setAttributionToken(incomingToken);
  const attributionToken = incomingToken ?? (await getAttributionToken());

  await trackFunnelEvent({
    eventType: eventType as FunnelEventType,
    sessionId,
    businessId: typeof p.businessId === "string" ? p.businessId : null,
    reportPublicId: typeof p.reportPublicId === "string" ? p.reportPublicId : null,
    utmSource: typeof p.utmSource === "string" ? p.utmSource.slice(0, 120) : (attributionToken ? "cold_outreach" : null),
    utmMedium: typeof p.utmMedium === "string" ? p.utmMedium.slice(0, 120) : null,
    utmCampaign: typeof p.utmCampaign === "string" ? p.utmCampaign.slice(0, 120) : null,
    referrer: typeof p.referrer === "string" ? p.referrer.slice(0, 500) : null,
    path: typeof p.path === "string" ? p.path.slice(0, 300) : null,
    metadata: {
      ...(attributionToken ? { attributionToken } : {}),
      ...(excluded ? { excluded } : {}),
      ...(typeof p.proofType === "string" ? { proofType: p.proofType.slice(0, 40) } : {}),
      // marks events recorded under the 2026-12 definitions: scan_started now means a scan was submitted (older rows meant the scan page was viewed)
      ...(p.v === 2 ? { v: 2 } : {}),
      // short category only (a mode or a generic error text), never anything the visitor typed
      ...(typeof p.detail === "string" ? { detail: p.detail.slice(0, 80) } : {}),
    },
  });

  return NextResponse.json({ ok: true });
}
