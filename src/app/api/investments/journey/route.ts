import {
  errorResponse,
  fromAuthError,
  requireAccessToken,
  successResponse,
} from "@/lib/api/auth-route-utils";
import { MUTUAL_FUND_JOURNEY } from "@/lib/enterprise-investments/journey";
import type { ApiResponse } from "@/types/api";

/**
 * Authenticated preview of the governed Mutual Fund journey.
 * COMPASS public config still serves only published product journeys.
 * This route does not publish or activate the journey.
 */
export async function GET(request: Request) {
  try {
    requireAccessToken(request);
    return successResponse({
      journey: MUTUAL_FUND_JOURNEY,
      published: MUTUAL_FUND_JOURNEY.published,
      renderer: "catalyst_one",
    });
  } catch (err) {
    if (typeof err === "object" && err !== null && "status" in err && "body" in err) {
      return fromAuthError(err as { status: number; body: ApiResponse<unknown> });
    }
    const message = err instanceof Error ? err.message : "Failed to load the investment journey";
    return errorResponse(500, "INVESTMENT_JOURNEY_FAILED", message);
  }
}
