import {
  errorResponse,
  fromAuthError,
  requireAccessToken,
  successResponse,
} from "@/lib/api/auth-route-utils";
import type { CommercialScoringContract } from "@/lib/commercial-intelligence/scoring-configuration";
import type { ApiResponse } from "@/types/api";
import { resolvePilotOrganizationId } from "@server/repositories/ecm/organization.repository";
import {
  listCommercialScoringAdministration,
  saveCommercialScoringDraft,
  transitionCommercialScoringAdministration,
} from "@server/services/commercial-scoring-configuration/commercial-scoring-configuration.service";

const WRITE_ROLES = new Set(["SUPER_ADMIN", "ADMIN"]);

export async function GET(request: Request) {
  try {
    const actor = requireAccessToken(request);
    if (!WRITE_ROLES.has(actor.role)) {
      return errorResponse(403, "FORBIDDEN", "Administrator access is required.");
    }
    const organizationId = await resolvePilotOrganizationId();
    return successResponse(await listCommercialScoringAdministration(organizationId));
  } catch (err) {
    if (typeof err === "object" && err !== null && "status" in err) {
      return fromAuthError(err as { status: number; body: ApiResponse<unknown> });
    }
    return errorResponse(503, "SCORING_STORE_UNAVAILABLE", "Commercial scoring configuration storage is unavailable.");
  }
}

export async function POST(request: Request) {
  try {
    const actor = requireAccessToken(request);
    if (!WRITE_ROLES.has(actor.role)) {
      return errorResponse(403, "FORBIDDEN", "Administrator access is required.");
    }
    const organizationId = await resolvePilotOrganizationId();
    const body = (await request.json().catch(() => ({}))) as {
      intent?: string;
      productCode?: string;
      securityProfile?: string;
      contract?: CommercialScoringContract;
      effectiveFrom?: string;
      seedApproved?: boolean;
      id?: string;
      action?: "submit_review" | "approve" | "reject" | "activate";
    };
    if (body.intent === "create_draft") {
      if (!body.productCode || !body.securityProfile || !body.effectiveFrom) {
        return errorResponse(400, "SCORING_INPUT_REQUIRED", "Product, profile, and an effective date are required.");
      }
      const saved = await saveCommercialScoringDraft({
        organizationId,
        makerUserId: actor.userId,
        productCode: body.productCode,
        securityProfile: body.securityProfile,
        contract: body.contract,
        effectiveFrom: body.effectiveFrom,
        seedApproved: body.seedApproved === true,
      });
      if (!saved.ok) return errorResponse(400, saved.reason, saved.reason);
      return successResponse(saved.row);
    }
    if (body.intent === "transition" && body.id && body.action) {
      const transitioned = await transitionCommercialScoringAdministration({
        organizationId,
        rowId: body.id,
        action: body.action,
        actorUserId: actor.userId,
      });
      if (!transitioned.ok) return errorResponse(400, transitioned.reason, transitioned.reason);
      return successResponse({ rows: transitioned.rows });
    }
    return errorResponse(400, "SCORING_INTENT_INVALID", "The configuration action is not recognised.");
  } catch (err) {
    if (typeof err === "object" && err !== null && "status" in err) {
      return fromAuthError(err as { status: number; body: ApiResponse<unknown> });
    }
    return errorResponse(503, "SCORING_STORE_UNAVAILABLE", "Commercial scoring configuration storage is unavailable.");
  }
}
