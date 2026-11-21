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

type RouteContext = { params: Promise<{ caseId: string }> };

export async function POST(request: Request, context: RouteContext) {
  try {
    if (!isEnterprisePersistencePrisma()) {
      throw new Error("Investments requires ENTERPRISE_PERSISTENCE_MODE=prisma");
    }
    configureEcmPersistencePorts();
    const actor = requireAccessToken(request);
    const { caseId } = await context.params;
    const body = (await request.json()) as {
      rationale?: string;
      suitabilityEvidence?: string;
      lines?: Array<{
        schemeReference?: string;
        schemeLabel?: string;
        allocationAmount?: string;
        rationale?: string;
      }>;
    };
    const result = await investmentCaseService.addDraftRecommendation({
      caseId,
      actorUserId: actor.userId,
      rationale: body.rationale?.trim() || "Draft allocation recorded by an authorised user. Not investment advice.",
      suitabilityEvidence: body.suitabilityEvidence,
      lines: (body.lines ?? []).map((line) => ({
        schemeReference: line.schemeReference?.trim() || "unspecified-scheme",
        schemeLabel: line.schemeLabel?.trim() || "Unspecified scheme",
        allocationAmount: line.allocationAmount?.trim() || "0",
        rationale: line.rationale?.trim() || "Draft line. No scheme catalogue or return forecast is attached.",
      })),
    });
    return successResponse(result, 201);
  } catch (err) {
    if (typeof err === "object" && err !== null && "status" in err) {
      return fromAuthError(err as { status: number; body: ApiResponse<unknown> });
    }
    const message = err instanceof Error ? err.message : "Failed to record draft recommendation";
    return errorResponse(400, "INVESTMENT_RECOMMENDATION_FAILED", message);
  }
}
