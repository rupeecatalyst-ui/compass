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

export async function POST(request: Request) {
  try {
    if (!isEnterprisePersistencePrisma()) {
      throw new Error("Investments requires ENTERPRISE_PERSISTENCE_MODE=prisma");
    }
    configureEcmPersistencePorts();
    const actor = requireAccessToken(request);
    const body = (await request.json()) as { userId?: string; organizationId?: string };
    const grant = await investmentCaseService.grantRecommendationApprover({
      actor,
      userId: body.userId ?? "",
      organizationId: body.organizationId ?? "",
    });
    return successResponse({
      userId: grant.userId,
      organizationId: grant.organizationId,
      capability: grant.capability,
      active: grant.revokedAt == null,
    }, 201);
  } catch (err) {
    if (err instanceof InvestmentAccessError) return errorResponse(403, "INVESTMENT_APPROVER_FORBIDDEN", err.message);
    if (typeof err === "object" && err !== null && "status" in err && "body" in err) {
      return fromAuthError(err as { status: number; body: ApiResponse<unknown> });
    }
    const message = err instanceof Error ? err.message : "Failed to grant investment approval authority";
    return errorResponse(400, "INVESTMENT_APPROVER_GRANT_FAILED", message);
  }
}

export async function DELETE(request: Request) {
  try {
    if (!isEnterprisePersistencePrisma()) {
      throw new Error("Investments requires ENTERPRISE_PERSISTENCE_MODE=prisma");
    }
    configureEcmPersistencePorts();
    const actor = requireAccessToken(request);
    const body = (await request.json()) as { userId?: string; organizationId?: string };
    const grant = await investmentCaseService.revokeRecommendationApprover({
      actor,
      userId: body.userId ?? "",
      organizationId: body.organizationId ?? "",
    });
    return successResponse({ revoked: Boolean(grant?.revokedAt) });
  } catch (err) {
    if (err instanceof InvestmentAccessError) return errorResponse(403, "INVESTMENT_APPROVER_FORBIDDEN", err.message);
    if (typeof err === "object" && err !== null && "status" in err && "body" in err) {
      return fromAuthError(err as { status: number; body: ApiResponse<unknown> });
    }
    const message = err instanceof Error ? err.message : "Failed to revoke investment approval authority";
    return errorResponse(400, "INVESTMENT_APPROVER_REVOKE_FAILED", message);
  }
}
