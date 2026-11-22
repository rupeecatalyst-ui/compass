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

/**
 * Registers an inactive, unapproved scheme. It does not approve or import a catalogue.
 */
export async function POST(request: Request) {
  try {
    if (!isEnterprisePersistencePrisma()) {
      throw new Error("Investments requires ENTERPRISE_PERSISTENCE_MODE=prisma");
    }
    configureEcmPersistencePorts();
    const actor = requireAccessToken(request);
    const body = (await request.json()) as { schemeCode?: string; schemeName?: string; amcName?: string };
    const scheme = await investmentCaseService.registerInactiveScheme({
      actor,
      schemeCode: body.schemeCode ?? "",
      schemeName: body.schemeName ?? "",
      amcName: body.amcName,
    });
    return successResponse({
      schemeCode: scheme.schemeCode,
      schemeName: scheme.schemeName,
      approvalStatus: scheme.approvalStatus,
      schemeStatus: scheme.schemeStatus,
    }, 201);
  } catch (err) {
    if (err instanceof InvestmentAccessError) return errorResponse(403, "INVESTMENT_SCHEME_FORBIDDEN", err.message);
    if (typeof err === "object" && err !== null && "status" in err && "body" in err) {
      return fromAuthError(err as { status: number; body: ApiResponse<unknown> });
    }
    const message = err instanceof Error ? err.message : "Failed to register the scheme";
    return errorResponse(400, "INVESTMENT_SCHEME_REGISTER_FAILED", message);
  }
}
