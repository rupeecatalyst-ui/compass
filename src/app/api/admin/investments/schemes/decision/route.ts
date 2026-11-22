import {
  errorResponse,
  fromAuthError,
  requireAccessToken,
} from "@/lib/api/auth-route-utils";
import { isEnterprisePersistencePrisma } from "@/constants/enterprise-persistence";
import { configureEcmPersistencePorts } from "@/lib/enterprise-persistence/server";
import { SCHEME_GOVERNANCE_BLOCK } from "@/lib/enterprise-investments/scheme-governance";
import { InvestmentAccessError, investmentCaseService } from "@server/services/enterprise-investments/investment-case.service";
import type { ApiResponse } from "@/types/api";

/**
 * Scheme approval, rejection, activation, and revocation.
 * Every call is denied. No scheme-approval capability is assigned.
 */
export async function POST(request: Request) {
  try {
    if (!isEnterprisePersistencePrisma()) {
      throw new Error("Investments requires ENTERPRISE_PERSISTENCE_MODE=prisma");
    }
    configureEcmPersistencePorts();
    const actor = requireAccessToken(request);
    const body = (await request.json()) as { schemeCode?: string; attempted?: "approve" | "reject" | "activate" | "revoke" };
    const attempted = body.attempted ?? "approve";
    if (!["approve", "reject", "activate", "revoke"].includes(attempted)) {
      return errorResponse(400, "INVESTMENT_SCHEME_DECISION_FAILED", "Unknown scheme decision.");
    }
    await investmentCaseService.decideSchemeGovernance({
      actor,
      schemeCode: body.schemeCode ?? "",
      attempted,
    });
    return errorResponse(409, "INVESTMENT_SCHEME_GOVERNANCE_BLOCK", SCHEME_GOVERNANCE_BLOCK);
  } catch (err) {
    if (err instanceof InvestmentAccessError) return errorResponse(403, "INVESTMENT_SCHEME_FORBIDDEN", err.message);
    if (err instanceof Error && err.message === SCHEME_GOVERNANCE_BLOCK) {
      return errorResponse(409, "INVESTMENT_SCHEME_GOVERNANCE_BLOCK", err.message);
    }
    if (typeof err === "object" && err !== null && "status" in err && "body" in err) {
      return fromAuthError(err as { status: number; body: ApiResponse<unknown> });
    }
    const message = err instanceof Error ? err.message : "Failed to decide the scheme";
    return errorResponse(400, "INVESTMENT_SCHEME_DECISION_FAILED", message);
  }
}
