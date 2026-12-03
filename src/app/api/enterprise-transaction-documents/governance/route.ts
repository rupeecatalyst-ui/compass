/**
 * R07 — Server-authoritative document governance.
 * Rename, classify, reassign, LOD map, and review. Does not return storage keys.
 */
import {
  errorResponse,
  fromAuthError,
  requireAccessToken,
  successResponse,
} from "@/lib/api/auth-route-utils";
import { isEnterprisePersistencePrisma } from "@/constants/enterprise-persistence";
import {
  enterpriseTransactionDocumentService,
  toPublicDurableDocumentDto,
} from "@server/services/enterprise-transaction-documents/enterprise-transaction-document.service";
import { applyDocumentGovernance } from "@server/services/enterprise-transaction-documents/document-governance";
import { resolveDocumentWorkspaceAccess } from "@server/services/document-workspace/document-workspace-access.service";
import {
  documentWorkspaceHttpError,
  isTokenAuthFailure,
} from "@/lib/document-workspace/access-decision";

function guard() {
  if (!isEnterprisePersistencePrisma()) {
    throw Object.assign(new Error("Requires ENTERPRISE_PERSISTENCE_MODE=prisma"), {
      statusCode: 503,
      code: "PERSISTENCE_REQUIRED",
    });
  }
}

function wrap(err: unknown) {
  if (isTokenAuthFailure(err)) return fromAuthError(err);
  const mapped = documentWorkspaceHttpError(err);
  return errorResponse(mapped.status, mapped.code, mapped.message);
}

export async function POST(request: Request) {
  try {
    guard();
    const actor = requireAccessToken(request);
    const body = (await request.json()) as {
      action?: string;
      opportunityId?: string;
      dealId?: string | null;
      documentId?: string;
      expectedContentVersion?: number;
      displayName?: string;
      typeRef?: string;
      participantId?: string | null;
      documentScope?: string | null;
      participantRole?: string | null;
      lodRequestRef?: string;
      reviewStatus?: string;
      reviewRemarks?: string;
      validityUntil?: string | null;
    };
    const action = String(body.action || "");
    if (!["rename", "classify", "reassign", "map_lod", "review"].includes(action)) {
      return errorResponse(422, "VALIDATION", "That document action is not supported.");
    }
    if (!body.documentId?.trim() || !body.opportunityId?.trim()) {
      return errorResponse(400, "VALIDATION", "documentId and opportunityId are required");
    }
    if (typeof body.expectedContentVersion !== "number") {
      return errorResponse(409, "VERSION_REQUIRED", "Refresh this document before changing it.");
    }
    const authorised = await resolveDocumentWorkspaceAccess({
      userId: actor.userId,
      capability: "review",
      opportunityId: body.opportunityId,
      dealId: body.dealId,
      documentId: body.documentId,
    });
    const updated = await applyDocumentGovernance({
      organizationId: authorised.organizationId,
      opportunityId: authorised.opportunityId,
      dealId: authorised.dealId,
      documentId: authorised.documentId || body.documentId,
      actorId: authorised.actor.userId,
      expectedContentVersion: body.expectedContentVersion,
      action: action as "rename" | "classify" | "reassign" | "map_lod" | "review",
      displayName: body.displayName,
      typeRef: body.typeRef,
      participantId: body.participantId,
      documentScope: body.documentScope,
      participantRole: body.participantRole,
      lodRequestRef: body.lodRequestRef,
      reviewStatus: body.reviewStatus,
      reviewRemarks: body.reviewRemarks,
      validityUntil: body.validityUntil,
    });
    const fresh = await enterpriseTransactionDocumentService.listByOpportunityForOrganization(
      authorised.organizationId,
      authorised.opportunityId,
    );
    const dto = fresh.find((row) => row.id === updated.id);
    return successResponse(dto ? toPublicDurableDocumentDto(dto) : { id: updated.id });
  } catch (err) {
    return wrap(err);
  }
}
