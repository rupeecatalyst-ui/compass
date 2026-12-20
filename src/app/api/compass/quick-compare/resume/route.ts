import type { NextRequest } from "next/server";
import {
  assertCompassGatewayAuthorized,
  compassGatewayError,
  compassGatewaySuccess,
} from "@/lib/compass-customer-gateway/route-utils";
import { quickCompareService } from "@server/services/compass-quick-compare/quick-compare.service";

export async function POST(request: NextRequest) {
  const auth = assertCompassGatewayAuthorized(request);
  if (auth instanceof Response) return auth;
  try {
    const body = (await request.json()) as { mobile?: string; otp?: string; action?: string };
    if (body.action === "request") {
      return compassGatewaySuccess(await quickCompareService.requestResumeOtp(body.mobile || ""));
    }
    const data = await quickCompareService.resumeByMobile({ mobile: body.mobile || "", otp: body.otp || "" });
    return compassGatewaySuccess(data);
  } catch {
    return compassGatewayError(400, "RESUME_FAILED", "Unable to resume this comparison.");
  }
}
