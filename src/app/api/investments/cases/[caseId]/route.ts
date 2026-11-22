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

function guard() {
  if (!isEnterprisePersistencePrisma()) {
    throw new Error("Investments requires ENTERPRISE_PERSISTENCE_MODE=prisma");
  }
  configureEcmPersistencePorts();
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    guard();
    const actor = requireAccessToken(_request);
    const { caseId } = await context.params;
    const row = await investmentCaseService.get({ actor, id: caseId });
    if (!row) return errorResponse(404, "INVESTMENT_CASE_NOT_FOUND", "Investment case not found.");
    return successResponse(row);
  } catch (err) {
    if (err instanceof InvestmentAccessError) return errorResponse(403, "INVESTMENT_CASE_FORBIDDEN", err.message);
    if (typeof err === "object" && err !== null && "status" in err && "body" in err) {
      return fromAuthError(err as { status: number; body: ApiResponse<unknown> });
    }
    const message = err instanceof Error ? err.message : "Failed to load investment case";
    return errorResponse(500, "INVESTMENT_CASE_READ_FAILED", message);
  }
}

export async function POST(request: Request, context: RouteContext) {
  try {
    guard();
    const actor = requireAccessToken(request);
    const { caseId } = await context.params;
    const body = (await request.json()) as { action?: string };
    if (body.action === "prepare_presentation") {
      const result = await investmentCaseService.preparePresentation({
        caseId,
        actor,
      });
      return successResponse(result);
    }
    return errorResponse(400, "INVESTMENT_ACTION_UNKNOWN", "Unknown investment case action.");
  } catch (err) {
    if (err instanceof InvestmentAccessError) return errorResponse(403, "INVESTMENT_CASE_FORBIDDEN", err.message);
    if (typeof err === "object" && err !== null && "status" in err && "body" in err) {
      return fromAuthError(err as { status: number; body: ApiResponse<unknown> });
    }
    const message = err instanceof Error ? err.message : "Failed to update investment case";
    return errorResponse(400, "INVESTMENT_CASE_ACTION_FAILED", message);
  }
}
