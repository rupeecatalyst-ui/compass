import {
  errorResponse,
  fromAuthError,
  requireAccessToken,
  successResponse,
} from "@/lib/api/auth-route-utils";
import { isEnterprisePersistencePrisma } from "@/constants/enterprise-persistence";
import { configureEcmPersistencePorts } from "@/lib/enterprise-persistence/server";
import { InvestmentAccessError, investmentCaseService } from "@server/services/enterprise-investments/investment-case.service";
import type { ApiResponse } from "@/types/api";

/** Moves a draft to pending review. The scheme stays unapproved and inactive. */
export async function POST(request: Request) {
  try {
    if (!isEnterprisePersistencePrisma()) {
      throw new Error("Investments requires ENTERPRISE_PERSISTENCE_MODE=prisma");
    }
    configureEcmPersistencePorts();
    const actor = requireAccessToken(request);
    const body = (await request.json()) as { schemeCode?: string };
    const scheme = await investmentCaseService.requestSchemeReview({ actor, schemeCode: body.schemeCode ?? "" });
    return successResponse({
      schemeCode: scheme.schemeCode,
      governanceStatus: scheme.governanceStatus,
      approvalStatus: scheme.approvalStatus,
      schemeStatus: scheme.schemeStatus,
    });
  } catch (err) {
    if (err instanceof InvestmentAccessError) return errorResponse(403, "INVESTMENT_SCHEME_FORBIDDEN", err.message);
    if (typeof err === "object" && err !== null && "status" in err && "body" in err) {
      return fromAuthError(err as { status: number; body: ApiResponse<unknown> });
    }
    const message = err instanceof Error ? err.message : "Failed to submit the scheme for review";
    return errorResponse(400, "INVESTMENT_SCHEME_REVIEW_FAILED", message);
  }
}
