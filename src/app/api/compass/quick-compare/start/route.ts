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
    const body = (await request.json().catch(() => ({}))) as {
      attribution?: Record<string, unknown>;
      entry?: string;
      language?: string;
      referralRef?: string;
    };
    const attribution =
      body.attribution && typeof body.attribution === "object" && !Array.isArray(body.attribution)
        ? Object.fromEntries(
            Object.entries(body.attribution).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
          )
        : undefined;
    const data = await quickCompareService.start({
      attribution,
      entry: typeof body.entry === "string" ? body.entry : undefined,
      language: typeof body.language === "string" ? body.language : undefined,
      referralRef: typeof body.referralRef === "string" ? body.referralRef : undefined,
    });
    return compassGatewaySuccess(data, 201);
  } catch {
    return compassGatewayError(502, "QUICK_COMPARE_START_FAILED", "Unable to start Loan Fitness Check right now.");
  }
}
