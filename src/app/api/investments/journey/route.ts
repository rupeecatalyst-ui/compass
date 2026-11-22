import {
  errorResponse,
  fromAuthError,
  requireAccessToken,
  successResponse,
} from "@/lib/api/auth-route-utils";
import { isEnterprisePersistencePrisma } from "@/constants/enterprise-persistence";
import { configureEcmPersistencePorts } from "@/lib/enterprise-persistence/server";
import { investmentCaseService } from "@server/services/enterprise-investments/investment-case.service";
import type { ApiResponse } from "@/types/api";

/**
 * Authenticated preview of the governed Mutual Fund journey draft.
 * The Product Journey registry is the runtime authority.
 * This route does not publish or enable the journey on COMPASS.
 */
export async function GET(request: Request) {
  try {
    if (!isEnterprisePersistencePrisma()) {
      throw new Error("Investments requires ENTERPRISE_PERSISTENCE_MODE=prisma");
    }
    configureEcmPersistencePorts();
    const actor = requireAccessToken(request);
    const preview = await investmentCaseService.previewGovernedJourney(actor);
    return successResponse(preview);
  } catch (err) {
    if (typeof err === "object" && err !== null && "status" in err && "body" in err) {
      return fromAuthError(err as { status: number; body: ApiResponse<unknown> });
    }
    const message = err instanceof Error ? err.message : "Failed to load the investment journey";
    return errorResponse(500, "INVESTMENT_JOURNEY_FAILED", message);
  }
}
