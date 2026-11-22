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

type RouteContext = { params: Promise<{ caseId: string }> };

export async function POST(request: Request, context?: RouteContext) {
  try {
    if (!isEnterprisePersistencePrisma()) {
      throw new Error("Investments requires ENTERPRISE_PERSISTENCE_MODE=prisma");
    }
    configureEcmPersistencePorts();
    const actor = requireAccessToken(request);
    const body = (await request.json().catch(() => ({}))) as {
      recommendationId?: string;
      decision?: string;
      note?: string;
    };
    const caseId = context?.params ? (await context.params).caseId : "";
    if (!caseId || !body.recommendationId) {
      await investmentCaseService.approveRecommendation();
    }
    const decision = body.decision === "returned" || body.decision === "rejected" ? body.decision : "approved";
    const decided = await investmentCaseService.decideRecommendation({
      caseId,
      recommendationId: body.recommendationId ?? "",
      decision,
      note: body.note,
      actor,
    });
    return successResponse(decided);
  } catch (err) {
    if (err instanceof InvestmentAccessError) return errorResponse(403, "INVESTMENT_CASE_FORBIDDEN", err.message);
    if (typeof err === "object" && err !== null && "status" in err && "body" in err) {
      return fromAuthError(err as { status: number; body: ApiResponse<unknown> });
    }
    const message = err instanceof Error ? err.message : "Recommendation approval is disabled.";
    return errorResponse(409, "INVESTMENT_APPROVAL_DISABLED", message);
  }
}
