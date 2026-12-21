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
    const body = (await request.json().catch(() => ({}))) as { attribution?: Record<string, string> };
    const data = await quickCompareService.start({ attribution: body.attribution });
    return compassGatewaySuccess(data, 201);
  } catch {
    return compassGatewayError(502, "QUICK_COMPARE_START_FAILED", "Unable to start Loan Fitness Check right now.");
  }
}
