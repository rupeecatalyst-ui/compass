import type { NextRequest } from "next/server";
import {
  assertCompassGatewayAuthorized,
  compassGatewayError,
  compassGatewaySuccess,
  readBearerJourneyToken,
} from "@/lib/compass-customer-gateway/route-utils";
import { quickCompareService } from "@server/services/compass-quick-compare/quick-compare.service";

export async function POST(request: NextRequest) {
  const auth = assertCompassGatewayAuthorized(request);
  if (auth instanceof Response) return auth;
  const token = readBearerJourneyToken(request);
  if (!token) return compassGatewayError(401, "MISSING_SESSION", "Loan Fitness Check session token is required.");
  try {
    const body = (await request.json()) as { productCode?: string };
    const data = await quickCompareService.recordHandoff(token, body.productCode?.trim() || "");
    return compassGatewaySuccess(data);
  } catch (error) {
    const code = error instanceof Error ? error.message : "HANDOFF_FAILED";
    return compassGatewayError(400, code, "Unable to record this product selection.");
  }
}
