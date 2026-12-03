/**
 * R07 — Server-authoritative rename, classification, party correction,
 * LOD mapping, and review. Uses the existing document row and checklist.
 */
import { prisma } from "@server/lib/prisma";
import type { Prisma } from "@prisma/client";
import {
  DOCUMENT_WORKSPACE_AUDIT_ACTIONS,
  DOCUMENT_WORKSPACE_AUDIT_ACTOR_EMPLOYEE,
} from "@/constants/document-workspace-audit";
import {
  DOCUMENT_WORKSPACE_STATUS_ACTIVE,
  DOCUMENT_WORKSPACE_STATUS_UPLOAD_PENDING,
} from "@/constants/document-workspace-lifecycle";
import { isUnclassifiedDocumentTypeRef } from "@/constants/document-intake";
import { listEdieDocumentTypeOptions } from "@/lib/document-requests/resolve-program-lod";
import { appendDocumentWorkspaceAuditRequired } from "@server/services/document-workspace/document-workspace-audit.service";
import { loadLodChecklistRequest } from "@server/services/document-workspace/document-request-ssot.service";

const REVIEW_STATUSES = new Set([
  "received",
  "under_review",
  "accepted",
  "rejected",
  "replacement_requested",
]);

function httpError(statusCode: number, code: string, message: string): Error {
  return Object.assign(new Error(message), { statusCode, code });
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? { ...(value as Record<string, unknown>) }
    : {};
}

export function readWorkspaceGovernance(value: unknown): {
  reviewStatus: string | null;
  reviewRemarks: string | null;
  validityUntil: string | null;
  lodRequestRef: string | null;
} {
  const gov = asRecord(asRecord(value).workspaceGovernance);
  return {
    reviewStatus: typeof gov.reviewStatus === "string" ? gov.reviewStatus : null,
    reviewRemarks: typeof gov.reviewRemarks === "string" ? gov.reviewRemarks : null,
    validityUntil: typeof gov.validityUntil === "string" ? gov.validityUntil : null,
    lodRequestRef: typeof gov.lodRequestRef === "string" ? gov.lodRequestRef : null,
  };
}

function mergeGovernance(
  current: unknown,
  patch: Record<string, unknown>,
): Prisma.InputJsonValue {
  const base = asRecord(current);
  const prev = asRecord(base.workspaceGovernance);
  base.workspaceGovernance = { ...prev, ...patch };
  return base as Prisma.InputJsonValue;
}

async function lockVersion(input: {
  organizationId: string;
  opportunityId: string;
  documentId: string;
  expectedContentVersion: number;
}) {
  const row = await prisma.enterpriseTransactionDocument.findFirst({
    where: {
      id: input.documentId,
      organizationId: input.organizationId,
      opportunityId: input.opportunityId,
    },
  });
  if (!row) throw httpError(404, "DOCUMENT_NOT_FOUND", "Document not found for opportunity");
  if ((row.contentVersion ?? 1) !== input.expectedContentVersion) {
    throw httpError(409, "STALE_VERSION", "This document changed. Refresh and try again.");
  }
  if (row.status !== DOCUMENT_WORKSPACE_STATUS_ACTIVE && row.status !== DOCUMENT_WORKSPACE_STATUS_UPLOAD_PENDING) {
    throw httpError(409, "NOT_AVAILABLE", "This document cannot be changed.");
  }
  return row;
}

export async function applyDocumentGovernance(input: {
  organizationId: string;
  opportunityId: string;
  dealId?: string | null;
  documentId: string;
  actorId: string;
  expectedContentVersion: number;
  action: "rename" | "classify" | "reassign" | "map_lod" | "review";
  displayName?: string | null;
  typeRef?: string | null;
  participantId?: string | null;
  documentScope?: string | null;
  participantRole?: string | null;
  lodRequestRef?: string | null;
  reviewStatus?: string | null;
  reviewRemarks?: string | null;
  validityUntil?: string | null;
}) {
  const row = await lockVersion(input);
  const now = new Date();

  if (input.action === "rename") {
    const displayName = String(input.displayName || "").trim();
    if (!displayName) throw httpError(422, "VALIDATION", "A display name is required.");
    const updated = await prisma.enterpriseTransactionDocument.update({
      where: { id: row.id },
      data: { displayName },
    });
    await appendDocumentWorkspaceAuditRequired({
      organizationId: input.organizationId,
      actorType: DOCUMENT_WORKSPACE_AUDIT_ACTOR_EMPLOYEE,
      actorId: input.actorId,
      action: DOCUMENT_WORKSPACE_AUDIT_ACTIONS.DOCUMENT_STATUS_CHANGED,
      documentId: row.id,
      contentVersion: updated.contentVersion,
      opportunityId: input.opportunityId,
      metadata: { change: "rename" },
    });
    return updated;
  }

  if (input.action === "classify") {
    const typeRef = String(input.typeRef || "").trim();
    const selected = listEdieDocumentTypeOptions().find((item) => item.typeRef === typeRef);
    if (!selected || isUnclassifiedDocumentTypeRef(typeRef)) {
      throw httpError(422, "CLASSIFICATION_REQUIRED", "Choose a document type from the enterprise list.");
    }
    const updated = await prisma.enterpriseTransactionDocument.update({
      where: { id: row.id },
      data: {
        typeRef,
        categoryLabel: selected.label,
        verifiedAt: null,
        verifiedBy: null,
        inboundClassificationJson: mergeGovernance(row.inboundClassificationJson, {
          reviewStatus: "received",
          classifiedBy: input.actorId,
          classifiedAt: now.toISOString(),
        }),
      },
    });
    await appendDocumentWorkspaceAuditRequired({
      organizationId: input.organizationId,
      actorType: DOCUMENT_WORKSPACE_AUDIT_ACTOR_EMPLOYEE,
      actorId: input.actorId,
      action: DOCUMENT_WORKSPACE_AUDIT_ACTIONS.DOCUMENT_STATUS_CHANGED,
      documentId: row.id,
      contentVersion: updated.contentVersion,
      opportunityId: input.opportunityId,
      metadata: { change: "classify", previousTypeRef: row.typeRef, typeRef },
    });
    return updated;
  }

  if (input.action === "reassign") {
    const scope = String(input.documentScope || row.documentScope || "applicant");
    if (scope !== "applicant" && scope !== "shared" && scope !== "lender") {
      throw httpError(422, "VALIDATION", "That document scope is not supported.");
    }
    if (scope === "lender" && input.dealId && row.dealId && row.dealId !== input.dealId) {
      throw httpError(404, "CROSS_TRANSACTION", "This document belongs to another transaction.");
    }
    let participantId: string | null = row.participantId;
    let participantRole = input.participantRole ?? row.participantRole;
    if (scope === "shared") {
      participantId = null;
      participantRole = null;
    } else if (scope === "applicant") {
      const requested = String(input.participantId || "").trim();
      if (!requested) throw httpError(422, "VALIDATION", "Choose a linked party.");
      const opportunity = await prisma.enterpriseOpportunity.findFirst({
        where: { id: input.opportunityId, organizationId: input.organizationId, isDeleted: false },
        select: { primaryContactId: true, companyId: true },
      });
      const participants = row.dealId
        ? await prisma.enterpriseDealParticipant.findMany({
            where: { organizationId: input.organizationId, dealId: row.dealId, isDeleted: false },
            select: { ecmContactId: true, role: true },
          })
        : [];
      const allowed = new Set(
        [opportunity?.primaryContactId, opportunity?.companyId, ...participants.map((item) => item.ecmContactId)]
          .map((item) => String(item || "").trim())
          .filter(Boolean),
      );
      if (!allowed.has(requested)) {
        throw httpError(404, "PARTICIPANT_MISMATCH", "That party is not linked to this transaction.");
      }
      participantId = requested;
      const match = participants.find((item) => item.ecmContactId === requested);
      if (match) participantRole = match.role;
    }
    const updated = await prisma.enterpriseTransactionDocument.update({
      where: { id: row.id },
      data: {
        documentScope: scope,
        participantId,
        participantRole,
        ownerEntityId: participantId,
        contactId: scope === "applicant" ? participantId : row.contactId,
        verifiedAt: null,
        verifiedBy: null,
        inboundClassificationJson: mergeGovernance(row.inboundClassificationJson, {
          reviewStatus: "received",
        }),
      },
    });
    await appendDocumentWorkspaceAuditRequired({
      organizationId: input.organizationId,
      actorType: DOCUMENT_WORKSPACE_AUDIT_ACTOR_EMPLOYEE,
      actorId: input.actorId,
      action: DOCUMENT_WORKSPACE_AUDIT_ACTIONS.DOCUMENT_STATUS_CHANGED,
      documentId: row.id,
      contentVersion: updated.contentVersion,
      opportunityId: input.opportunityId,
      dealId: row.dealId,
      metadata: { change: "reassign", documentScope: scope },
    });
    return updated;
  }

  if (input.action === "map_lod") {
    const requestRef = String(input.lodRequestRef || "").trim();
    if (!requestRef) throw httpError(422, "VALIDATION", "Choose a checklist item.");
    if (row.status !== DOCUMENT_WORKSPACE_STATUS_ACTIVE) {
      throw httpError(422, "DOCUMENT_CONTENT_UNAVAILABLE", "The document is not available to map.");
    }
    const hasBinary = Boolean((row.contentBytes && row.contentBytes.length > 0) || row.storageKey);
    if (!hasBinary) throw httpError(422, "DOCUMENT_CONTENT_UNAVAILABLE", "The document file is not available.");
    const request =
      (await loadLodChecklistRequest({
        organizationId: input.organizationId,
        opportunityId: input.opportunityId,
        dealId: input.dealId ?? row.dealId,
      })) ||
      (await loadLodChecklistRequest({
        organizationId: input.organizationId,
        opportunityId: input.opportunityId,
        dealId: null,
      }));
    const item = request?.items.find((entry) => entry.requestRef === requestRef);
    if (!item) throw httpError(404, "LOD_NOT_FOUND", "That checklist item is not on this transaction.");
    if (item.typeRef !== row.typeRef) {
      throw httpError(422, "LOD_TYPE_MISMATCH", "Classify the document to this checklist type before mapping it.");
    }
    const nextStatus = item.status === "verified" && item.registryRecordId === row.id ? item.status : "uploaded";
    await prisma.enterpriseDocumentCustomerRequestItem.updateMany({
      where: { id: item.id, organizationId: input.organizationId, requestId: request!.id },
      data: { status: nextStatus, registryRecordId: row.id },
    });
    const clearAcceptance = nextStatus !== "verified";
    const updated = await prisma.enterpriseTransactionDocument.update({
      where: { id: row.id },
      data: {
        ...(clearAcceptance ? { verifiedAt: null, verifiedBy: null } : {}),
        inboundClassificationJson: mergeGovernance(row.inboundClassificationJson, {
          lodRequestRef: requestRef,
          reviewStatus: clearAcceptance ? "received" : "accepted",
        }),
      },
    });
    await appendDocumentWorkspaceAuditRequired({
      organizationId: input.organizationId,
      actorType: DOCUMENT_WORKSPACE_AUDIT_ACTOR_EMPLOYEE,
      actorId: input.actorId,
      action: DOCUMENT_WORKSPACE_AUDIT_ACTIONS.REQUEST_ITEM_CHANGED,
      documentId: row.id,
      contentVersion: updated.contentVersion,
      opportunityId: input.opportunityId,
      metadata: { change: "map_lod", requestRef, checklistStatus: nextStatus },
    });
    return updated;
  }

  const reviewStatus = String(input.reviewStatus || "").trim();
  if (!REVIEW_STATUSES.has(reviewStatus)) {
    throw httpError(422, "VALIDATION", "That review action is not supported.");
  }
  if ((reviewStatus === "rejected" || reviewStatus === "replacement_requested") && !String(input.reviewRemarks || "").trim()) {
    throw httpError(422, "VALIDATION", "A reason is required.");
  }
  const accepted = reviewStatus === "accepted";
  const updated = await prisma.enterpriseTransactionDocument.update({
    where: { id: row.id },
    data: {
      verifiedAt: accepted ? now : null,
      verifiedBy: accepted ? input.actorId : null,
      inboundClassificationJson: mergeGovernance(row.inboundClassificationJson, {
        reviewStatus,
        reviewRemarks: String(input.reviewRemarks || "").trim() || null,
        validityUntil: input.validityUntil?.trim() || null,
        reviewedBy: input.actorId,
        reviewedAt: now.toISOString(),
      }),
    },
  });
  await appendDocumentWorkspaceAuditRequired({
    organizationId: input.organizationId,
    actorType: DOCUMENT_WORKSPACE_AUDIT_ACTOR_EMPLOYEE,
    actorId: input.actorId,
    action: accepted
      ? DOCUMENT_WORKSPACE_AUDIT_ACTIONS.DOCUMENT_ACCEPTED
      : reviewStatus === "rejected"
        ? DOCUMENT_WORKSPACE_AUDIT_ACTIONS.DOCUMENT_REJECTED
        : DOCUMENT_WORKSPACE_AUDIT_ACTIONS.DOCUMENT_REVIEWED,
    documentId: row.id,
    contentVersion: updated.contentVersion,
    opportunityId: input.opportunityId,
    metadata: { reviewStatus },
  });
  return updated;
}
