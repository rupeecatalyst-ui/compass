/**
 * Server-authoritative first-cut LOD generation and durable persistence.
 */

import { prisma } from "@server/lib/prisma";
import { loadAuthoritativeLoanDocumentMaster } from "@server/services/enterprise-document-master/document-master.service";
import {
  persistLodChecklistItems,
  loadLodChecklistRequest,
  mapDurableItemToLodState,
} from "@server/services/document-workspace/document-request-ssot.service";
import { generateOpportunityLod, EdieLodCertificationError } from "@/lib/document-requests/generate-lod";
import { deriveLapWcLodContext } from "@/lib/document-requests/lap-wc-lod-context";
import { lodStatusFromDocument } from "@/lib/document-requests/lod-item-received";
import type { DocumentRequestItemState, DocumentRequestLodItem } from "@/types/document-requests";

export type OpportunityLodSnapshot = {
  opportunityId: string;
  lodVersionId: string | null;
  requestVersion: number;
  items: DocumentRequestItemState[];
  generatedAt: string | null;
};

function asItems(items: DocumentRequestLodItem[]): DocumentRequestItemState[] {
  return items.map((item) => ({ ...item, status: "pending" as const }));
}

export async function loadPersistedOpportunityLod(input: {
  organizationId: string;
  opportunityId: string;
}): Promise<OpportunityLodSnapshot | null> {
  const request = await loadLodChecklistRequest({
    organizationId: input.organizationId,
    opportunityId: input.opportunityId,
  });
  if (!request) return null;
  const documents = await prisma.enterpriseTransactionDocument.findMany({
    where: {
      organizationId: input.organizationId,
      opportunityId: input.opportunityId,
      status: "active",
    },
    select: { id: true, typeRef: true, participantId: true, verifiedAt: true },
  });
  return {
    opportunityId: input.opportunityId,
    lodVersionId: request.lodVersionId,
    requestVersion: request.requestVersion,
    items: request.items.map((row) => {
      const mapped = mapDurableItemToLodState(row);
      const match = documents.find((doc) => {
        if (doc.typeRef !== mapped.typeRef) return false;
        const itemParticipant = mapped.participantId?.trim() || "";
        const docParticipant = doc.participantId?.trim() || "";
        if (itemParticipant && docParticipant && itemParticipant !== docParticipant) return false;
        return true;
      });
      const status = match
        ? lodStatusFromDocument({ currentStatus: mapped.status, verifiedAt: match.verifiedAt })
        : mapped.status;
      return {
        ...mapped,
        category: mapped.mandatory ? "critical" : "journey",
        status: status as DocumentRequestItemState["status"],
        registryRecordId: mapped.registryRecordId || match?.id,
      };
    }),
    generatedAt: request.generatedAt?.toISOString() ?? null,
  };
}

export async function generateAndPersistOpportunityLod(input: {
  organizationId: string;
  opportunityId: string;
  actorUserId: string;
  regenerate?: boolean;
}): Promise<OpportunityLodSnapshot> {
  const opportunity = await prisma.enterpriseOpportunity.findFirst({
    where: { id: input.opportunityId, organizationId: input.organizationId, isDeleted: false },
  });
  if (!opportunity) throw new Error("Opportunity not found");

  const existing = await loadPersistedOpportunityLod(input);
  if (existing?.items.length && !input.regenerate) return existing;

  const masterRecords = await loadAuthoritativeLoanDocumentMaster(input.organizationId);
  const lapWc = deriveLapWcLodContext({
    productCode: opportunity.productCode,
    productLabel: opportunity.productLabel,
    constitution: opportunity.borrowerLegalConstitution,
    employmentType: opportunity.employmentTypeCode,
    snapshot: opportunity.snapshot,
  });

  const employmentType = opportunity.employmentTypeCode || lapWc.employmentType;
  const generated = generateOpportunityLod({
    productLabel: opportunity.productCode || opportunity.productLabel || "",
    employmentType,
    borrowerCategory: opportunity.primaryBorrowerKind === "company" ? "company" : null,
    constitution:
      opportunity.borrowerLegalConstitution ||
      lapWc.constitution ||
      (employmentType === "salaried" ? "individual" : null),
    customerName: opportunity.primaryContactName,
    customerMobile: opportunity.primaryContactMobile,
    customerEmail: opportunity.primaryContactEmail,
    transactionType:
      opportunity.transactionType === "balance_transfer" || opportunity.productCode === "HOME_LOAN_BT"
        ? "balance_transfer"
        : "fresh",
    contactChannelPolicy: "compass_public",
    gstApplicable: lapWc.gstApplicable,
    existingFacility: lapWc.existingFacility,
    securedFacility: lapWc.securedFacility,
    masterRecords,
  });
  if (!generated.length) {
    throw new EdieLodCertificationError(
      "No applicable documents are configured for this Opportunity. Review the Enterprise Document Master before generating a List of Documents.",
      [
        {
          field: "edie.applicability",
          label: "Document applicability",
          detail: "An arbitrary checklist was not generated.",
        },
      ],
    );
  }

  const nextVersion = (existing?.requestVersion ?? 0) + (input.regenerate || !existing ? 1 : 0) || 1;
  const lodVersionId = `lod:${opportunity.id}:v${Math.max(nextVersion, 1)}`;
  const persisted = await persistLodChecklistItems({
    organizationId: input.organizationId,
    opportunityId: opportunity.id,
    actorUserId: input.actorUserId,
    partyEntityId: opportunity.primaryContactId || opportunity.id,
    lodItems: asItems(generated),
    lodVersionId,
    programmeVersionRef: null,
  });

  if (input.regenerate && persisted) {
    await prisma.enterpriseDocumentCustomerRequest.update({
      where: { id: persisted.id },
      data: {
        requestVersion: persisted.requestVersion + 1,
        lodVersionId,
        generatedAt: new Date(),
      },
    });
  }

  return (await loadPersistedOpportunityLod(input))!;
}

export { EdieLodCertificationError };
