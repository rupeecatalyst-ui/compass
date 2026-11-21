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

type RouteContext = { params: Promise<{ caseId: string; transactionId: string }> };

export async function POST(request: Request, context: RouteContext) {
  try {
    if (!isEnterprisePersistencePrisma()) {
      throw new Error("Investments requires ENTERPRISE_PERSISTENCE_MODE=prisma");
    }
    configureEcmPersistencePorts();
    const actor = requireAccessToken(request);
    const { caseId, transactionId } = await context.params;
    const body = (await request.json()) as { status?: string; confirmationEvidence?: string };
    const updated = await investmentCaseService.updateTransaction({
      caseId,
      transactionId,
      status: body.status ?? "",
      confirmationEvidence: body.confirmationEvidence,
      actorUserId: actor.userId,
    });
    return successResponse(updated);
  } catch (err) {
    if (typeof err === "object" && err !== null && "status" in err) {
      return fromAuthError(err as { status: number; body: ApiResponse<unknown> });
    }
    const message = err instanceof Error ? err.message : "Failed to update investment transaction";
    return errorResponse(400, "INVESTMENT_TRANSACTION_FAILED", message);
  }
}
