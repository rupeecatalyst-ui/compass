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
import { getDocumentRequestRef } from "@/lib/document-requests/lod-versioning";
import { deriveLapWcLodContext } from "@/lib/document-requests/lap-wc-lod-context";
import { lodStatusFromDocument } from "@/lib/document-requests/lod-item-received";
import {
  applyQuickLodOverlay,
  nextQuickLodOverlay,
  readQuickLodOverlay,
  type QuickLodOverlay,
} from "@/lib/document-center/quick-lod-decisions";
import {
  buildLendingExtensionWithParticipants,
  readOpportunityParticipantsFromExtension,
} from "@/lib/lead-opportunity-journey/opportunity-loan-structure";
import type { DocumentRequestItemState, DocumentRequestLodItem } from "@/types/document-requests";
import type { LoanParticipant } from "@/types/loan-participant";
import type { Prisma } from "@prisma/client";

export type OpportunityLodSnapshot = {
  opportunityId: string;
  lodVersionId: string | null;
  requestVersion: number;
  items: DocumentRequestItemState[];
  generatedAt: string | null;
  overlay?: QuickLodOverlay;
  participants?: LoanParticipant[];
};

export type OpportunityLodWriteInput = {
  organizationId: string;
  opportunityId: string;
  actorUserId: string;
  regenerate?: boolean;
  preview?: boolean;
  participants?: LoanParticipant[];
  overlay?: Partial<QuickLodOverlay> | null;
};

function asItems(items: DocumentRequestLodItem[]): DocumentRequestItemState[] {
  return items.map((item) => ({ ...item, status: "pending" as const }));
}

function customDocumentsToItems(overlay: QuickLodOverlay): DocumentRequestItemState[] {
  return overlay.customDocuments.map((doc) => ({
    requestRef: doc.requestRef,
    typeRef: doc.typeRef,
    label: doc.period && !doc.label.includes(doc.period) ? `${doc.label} — ${doc.period}` : doc.label,
    category: doc.mandatory ? "critical" : "journey",
    moduleId: "custom_requirement",
    moduleLabel: "Manual Requirement",
    mandatory: doc.mandatory,
    critical: doc.mandatory,
    ownerScope: doc.ownerScope,
    participantId: doc.participantId,
    ownerName: doc.ownerName,
    ownerRoleLabel: doc.ownerRoleLabel,
    ownerTypeLabel: doc.ownerTypeLabel,
    status: "pending",
    custom: true,
    period: doc.period,
  }));
}

export async function loadPersistedOpportunityLod(input: {
  organizationId: string;
  opportunityId: string;
}): Promise<OpportunityLodSnapshot | null> {
  const opportunity = await prisma.enterpriseOpportunity.findFirst({
    where: { id: input.opportunityId, organizationId: input.organizationId, isDeleted: false },
    select: { lendingExtension: true },
  });
  const overlay = readQuickLodOverlay(opportunity?.lendingExtension);
  const participants = readOpportunityParticipantsFromExtension(opportunity?.lendingExtension);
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
  const items = applyQuickLodOverlay(
    request.items.map((row) => {
      const mapped = mapDurableItemToLodState(row);
      const match = documents.find((doc) => {
        if (doc.typeRef !== mapped.typeRef) return false;
        const itemParticipant = mapped.participantId?.trim() || "";
        const docParticipant = doc.participantId?.trim() || "";
        if (itemParticipant && docParticipant && !sameLodParticipant(itemParticipant, docParticipant)) return false;
        return true;
      });
      const status = match
        ? lodStatusFromDocument({ currentStatus: mapped.status, verifiedAt: match.verifiedAt })
        : mapped.status;
      return {
        ...mapped,
        custom: mapped.typeRef.startsWith("custom:"),
        category: mapped.mandatory ? "critical" : "journey",
        status: status as DocumentRequestItemState["status"],
        registryRecordId: mapped.registryRecordId || match?.id,
      };
    }),
    overlay,
  );
  return {
    opportunityId: input.opportunityId,
    lodVersionId: request.lodVersionId,
    requestVersion: request.requestVersion,
    items,
    generatedAt: request.generatedAt?.toISOString() ?? null,
    overlay,
    participants,
  };
}

function sameLodParticipant(left: string, right: string): boolean {
  if (left === right) return true;
  const normalize = (value: string) => value.replace(/^opp-primary-/, "").replace(/^opp-company-/, "");
  return normalize(left) === normalize(right);
}

function findPriorLodItem(
  prior: DocumentRequestItemState[],
  item: DocumentRequestItemState,
): DocumentRequestItemState | undefined {
  const requestRef = item.requestRef || item.typeRef;
  return (
    prior.find((row) => (row.requestRef || row.typeRef) === requestRef) ||
    prior.find(
      (row) =>
        row.typeRef === item.typeRef &&
        sameLodParticipant(row.participantId || "", item.participantId || ""),
    ) ||
    prior.find((row) => row.typeRef === item.typeRef && !row.participantId && Boolean(item.participantId))
  );
}

async function remapDurableLodIdentity(input: {
  organizationId: string;
  opportunityId: string;
  items: DocumentRequestItemState[];
}): Promise<void> {
  const existing = await loadLodChecklistRequest(input);
  if (!existing) return;
  const used = new Set<string>();
  for (const item of input.items) {
    const nextRef = getDocumentRequestRef(item);
    const prior =
      existing.items.find((row) => row.requestRef === nextRef) ||
      existing.items.find(
        (row) =>
          row.typeRef === item.typeRef &&
          sameLodParticipant(row.participantId || "", item.participantId || "") &&
          !used.has(row.id),
      ) ||
      existing.items.find(
        (row) => row.typeRef === item.typeRef && !row.participantId && Boolean(item.participantId) && !used.has(row.id),
      );
    if (!prior) continue;
    used.add(prior.id);
    if (prior.requestRef === nextRef) continue;
    await prisma.enterpriseDocumentCustomerRequestItem.update({
      where: { id: prior.id },
      data: {
        requestRef: nextRef,
        participantId: item.participantId || null,
        ownerLabel: item.ownerName || prior.ownerLabel,
        label: item.label,
        categoryLabel: item.label,
        mandatory: item.mandatory,
      },
    });
  }
}

async function persistOpportunityQuickLodContext(input: {
  opportunityId: string;
  organizationId: string;
  actorUserId: string;
  participants?: LoanParticipant[];
  overlay?: Partial<QuickLodOverlay> | null;
}): Promise<{ participants: LoanParticipant[]; overlay: QuickLodOverlay; lendingExtension: unknown }> {
  const opportunity = await prisma.enterpriseOpportunity.findFirst({
    where: { id: input.opportunityId, organizationId: input.organizationId, isDeleted: false },
  });
  if (!opportunity) throw new Error("Opportunity not found");
  const previousOverlay = readQuickLodOverlay(opportunity.lendingExtension);
  const participants =
    input.participants?.length
      ? input.participants
      : readOpportunityParticipantsFromExtension(opportunity.lendingExtension);
  const overlay = input.overlay
    ? nextQuickLodOverlay(previousOverlay, input.actorUserId, {
        exclusions: input.overlay.exclusions ?? previousOverlay.exclusions,
        periods: input.overlay.periods ?? previousOverlay.periods,
        customDocuments: input.overlay.customDocuments ?? previousOverlay.customDocuments,
      })
    : previousOverlay;
  const lendingExtension = {
    ...buildLendingExtensionWithParticipants(opportunity.lendingExtension, participants),
    quickLod: overlay,
  };
  if (input.participants?.length || input.overlay) {
    await prisma.enterpriseOpportunity.update({
      where: { id: opportunity.id },
      data: { lendingExtension: lendingExtension as Prisma.InputJsonValue },
    });
  }
  return { participants, overlay, lendingExtension };
}

export async function generateAndPersistOpportunityLod(
  input: OpportunityLodWriteInput,
): Promise<OpportunityLodSnapshot> {
  const opportunity = await prisma.enterpriseOpportunity.findFirst({
    where: { id: input.opportunityId, organizationId: input.organizationId, isDeleted: false },
  });
  if (!opportunity) throw new Error("Opportunity not found");

  const existing = await loadPersistedOpportunityLod(input);
  if (existing?.items.length && !input.regenerate && !input.preview && !input.overlay && !input.participants) {
    return existing;
  }

  const context = input.preview
    ? {
        participants:
          input.participants?.length
            ? input.participants
            : readOpportunityParticipantsFromExtension(opportunity.lendingExtension),
        overlay: input.overlay
          ? nextQuickLodOverlay(readQuickLodOverlay(opportunity.lendingExtension), input.actorUserId, {
              exclusions: input.overlay.exclusions ?? [],
              periods: input.overlay.periods ?? [],
              customDocuments: input.overlay.customDocuments ?? [],
            })
          : readQuickLodOverlay(opportunity.lendingExtension),
      }
    : await persistOpportunityQuickLodContext({
        opportunityId: opportunity.id,
        organizationId: input.organizationId,
        actorUserId: input.actorUserId,
        participants: input.participants,
        overlay: input.overlay,
      });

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
    participants: context.participants,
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

  const generatedItems = applyQuickLodOverlay(
    [...asItems(generated), ...customDocumentsToItems(context.overlay)],
    context.overlay,
  );

  if (input.preview) {
    return {
      opportunityId: opportunity.id,
      lodVersionId: existing?.lodVersionId ?? null,
      requestVersion: existing?.requestVersion ?? 0,
      items: generatedItems.map((item) => {
        const prior = existing?.items.find(
          (row) => (row.requestRef || row.typeRef) === (item.requestRef || item.typeRef),
        );
        return prior
          ? { ...item, status: prior.status, registryRecordId: prior.registryRecordId }
          : item;
      }),
      generatedAt: existing?.generatedAt ?? null,
      overlay: context.overlay,
      participants: context.participants,
    };
  }

  const shouldRegen = Boolean(input.regenerate || input.overlay || input.participants || !existing);
  const nextVersion = (existing?.requestVersion ?? 0) + (shouldRegen && existing ? 1 : existing ? 0 : 1) || 1;
  const lodVersionId = `lod:${opportunity.id}:v${Math.max(nextVersion, 1)}`;
  const persistedItems = generatedItems.map((item) => {
    const prior = findPriorLodItem(existing?.items ?? [], item);
    return prior
      ? {
          ...item,
          status: prior.status,
          registryRecordId: prior.registryRecordId,
        }
      : item;
  });
  if (existing) {
    await remapDurableLodIdentity({
      organizationId: input.organizationId,
      opportunityId: opportunity.id,
      items: persistedItems,
    });
  }
  const persisted = await persistLodChecklistItems({
    organizationId: input.organizationId,
    opportunityId: opportunity.id,
    actorUserId: input.actorUserId,
    partyEntityId: opportunity.primaryContactId || opportunity.id,
    lodItems: persistedItems,
    lodVersionId,
    programmeVersionRef: null,
  });

  if (shouldRegen && persisted && existing) {
    await prisma.enterpriseDocumentCustomerRequest.update({
      where: { id: persisted.id },
      data: {
        requestVersion: persisted.requestVersion + 1,
        lodVersionId,
        generatedAt: new Date(),
      },
    });
    await prisma.enterpriseDocumentRequestAudit.create({
      data: {
        organizationId: input.organizationId,
        requestId: persisted.id,
        action: "lod_checklist_revised",
        actorUserId: input.actorUserId,
        detail: JSON.stringify({
          lodVersionId,
          itemCount: persistedItems.length,
          excluded: context.overlay.exclusions.length,
          custom: context.overlay.customDocuments.length,
          periods: context.overlay.periods.length,
        }),
      },
    });
  }

  return (await loadPersistedOpportunityLod(input))!;
}

export { EdieLodCertificationError };
