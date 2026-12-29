import { NextResponse } from "next/server";
import { catalystOneGateway } from "@/lib/catalyst-one-gateway/server";
import { customerSafeError, rejectCrossOrigin } from "@/lib/public-request-guard";

/**
 * Forwards only the opaque campaign token. Decoded campaign metadata is ignored
 * so the Catalyst One start service can verify the token again before persistence.
 */
function governedJourneyStartBody(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object") return {};
  const body = raw as Record<string, unknown>;
  const campaignToken = typeof body.campaignToken === "string" ? body.campaignToken.trim() : "";
  return {
    productCode: body.productCode,
    mobile: body.mobile,
    ...(typeof body.displayName === "string" ? { displayName: body.displayName } : {}),
    ...(typeof body.city === "string" ? { city: body.city } : {}),
    ...(typeof body.otpVerificationToken === "string"
      ? { otpVerificationToken: body.otpVerificationToken }
      : {}),
    ...(campaignToken ? { campaignToken } : {}),
    ...(typeof body.utmSource === "string" && body.utmSource.trim() ? { utmSource: body.utmSource.trim() } : {}),
    ...(typeof body.utmMedium === "string" && body.utmMedium.trim() ? { utmMedium: body.utmMedium.trim() } : {}),
    ...(typeof body.utmCampaign === "string" && body.utmCampaign.trim() ? { utmCampaign: body.utmCampaign.trim() } : {}),
    ...(typeof body.utmContent === "string" && body.utmContent.trim() ? { utmContent: body.utmContent.trim() } : {}),
    ...(typeof body.utmTerm === "string" && body.utmTerm.trim() ? { utmTerm: body.utmTerm.trim() } : {}),
    ...(typeof body.gclid === "string" && body.gclid.trim() ? { gclid: body.gclid.trim() } : {}),
    ...(typeof body.fbclid === "string" && body.fbclid.trim() ? { fbclid: body.fbclid.trim() } : {}),
    ...(typeof body.landingPath === "string" && body.landingPath.trim() ? { landingPath: body.landingPath.trim() } : {}),
    ...(typeof body.entryPath === "string" && body.entryPath.trim() ? { entryPath: body.entryPath.trim() } : {}),
    ...(typeof body.sarthiSessionToken === "string" && body.sarthiSessionToken.trim()
      ? { sarthiSessionToken: body.sarthiSessionToken.trim() }
      : {}),
    ...(typeof body.referralRef === "string" && /^[A-Za-z0-9_-]{4,64}$/.test(body.referralRef.trim())
      ? { referralRef: body.referralRef.trim() }
      : {}),
  };
}

export async function POST(request: Request) {
  const blocked = rejectCrossOrigin(request);
  if (blocked) return blocked;
  try {
    const data = await catalystOneGateway.startJourney(governedJourneyStartBody(await request.json()));
    return NextResponse.json(data, { status: 201 });
  } catch (error) {
    const message = customerSafeError(error, "Unable to start journey.");
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
