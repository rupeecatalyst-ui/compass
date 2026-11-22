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

export async function GET(request: Request) {
  try {
    if (!isEnterprisePersistencePrisma()) {
      throw new Error("Investments requires ENTERPRISE_PERSISTENCE_MODE=prisma");
    }
    configureEcmPersistencePorts();
    const actor = requireAccessToken(request);
    const queue = await investmentCaseService.listApprovalQueue({ actor });
    return successResponse({ queue });
  } catch (err) {
    if (typeof err === "object" && err !== null && "status" in err && "body" in err) {
      return fromAuthError(err as { status: number; body: ApiResponse<unknown> });
    }
    const message = err instanceof Error ? err.message : "Failed to load the approval queue";
    return errorResponse(400, "INVESTMENT_APPROVAL_QUEUE_FAILED", message);
  }
}
