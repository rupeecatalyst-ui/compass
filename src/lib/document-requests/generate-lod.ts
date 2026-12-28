/**
 * Dynamic LOD generation — three dimensions only:
 * Borrower Type · Loan Product · Business Constitution.
 * Reuses EDIE Certified Checklist SSOT; deduplicates by typeRef.
 * Classification: Critical vs Journey (two categories only).
 *
 * Never silently maps unknown product → Home Loan or unknown employment → Salaried.
 */

import {
  resolveEdieConstitution,
  resolveEdieTransactionType,
  tryResolveEdieConstitutionKind,
  tryResolveEdieCustomerCategory,
  tryResolveEdieProductRef,
} from "@/lib/edie-certified/resolve-context";
import {
  canonicalProductCodeFromEdieRef,
  productIsSecured,
  resolveCanonicalProductCode,
} from "@/constants/enterprise-document-master";
import { normalizeBorrowerProfile } from "@/lib/enterprise-document-master/applicability";
import {
  masterChecklistToLodItems,
  resolveMasterChecklistItems,
} from "@/lib/enterprise-document-master/resolve-checklist";
import type { EnterpriseDocumentMasterRecord } from "@/types/enterprise-document-master";
import { evaluateDocumentRequestLodReadiness, buildDocumentRequestLodContext } from "@/lib/document-requests/lod-readiness";
import type { LoanFile } from "@/types/catalyst-one";
import {
  mergeEdieAndProgrammeLod,
  type ProgrammeLodOverlayLike,
} from "@/lib/product-programme-operations/lod-merge";
import {
  resolveDocumentScopeForModule,
  resolveDocumentScopeForTypeRef,
} from "@/constants/opportunity-document-center";
import {
  LOAN_PARTICIPANT_ROLE_LABELS,
  type LoanParticipant,
} from "@/types/loan-participant";
import type {
  EdieCustomerCategory,
  EdieProductRef,
  EdieTransactionType,
  EdieWorkflowStage,
} from "@/types/edie-certified-rules";
import type {
  DocumentRequestLodItem,
  DocumentRequestLodReadinessGap,
} from "@/types/document-requests";

export class EdieLodCertificationError extends Error {
  readonly gaps: DocumentRequestLodReadinessGap[];

  constructor(message: string, gaps: DocumentRequestLodReadinessGap[]) {
    super(message);
    this.name = "EdieLodCertificationError";
    this.gaps = gaps;
  }
}

export type GenerateOpportunityLodInput = {
  productLabel: string;
  employmentType?: string | null;
  borrowerCategory?: string | null;
  customerName?: string | null;
  customerMobile?: string | null;
  customerEmail?: string | null;
  constitution?: string | null;
  transactionType?: "fresh" | "balance_transfer" | null;
  /** Optional runtime case for EDIE helpers that expect LoanFile shapes */
  runtimeFile?: LoanFile | null;
  /** COMPASS public LOD — skip Document Center email/name gates. Default full. */
  contactChannelPolicy?: "full" | "compass_public";
  publishedProgramme?: ProgrammeLodOverlayLike | null;
  gstApplicable?: boolean;
  existingFacility?: boolean;
  securedFacility?: boolean;
  /** Persisted Enterprise Document Master. Runtime server paths must pass this. */
  masterRecords?: EnterpriseDocumentMasterRecord[];
  /** Opportunity participants used for independent applicant applicability. */
  participants?: LoanParticipant[];
};

export const DOCUMENT_MASTER_UNAVAILABLE =
  "Enterprise Document Master configuration is missing. Document requirements cannot be generated.";

function participantRoleLabel(participant: LoanParticipant): string {
  if (participant.role === "primary_applicant") return "Applicant";
  return participant.role
    ? LOAN_PARTICIPANT_ROLE_LABELS[participant.role]
    : participant.entityType === "company"
      ? "Entity"
      : "Participant";
}

function participantTypeLabel(participant: LoanParticipant): string {
  if (participant.entityType === "individual") return "Individual";
  return participant.constitution?.trim() || "Company";
}

function isSecurityRequirement(item: DocumentRequestLodItem): boolean {
  const moduleId = item.moduleId.toLowerCase();
  return (
    moduleId.includes("property") ||
    moduleId.includes("security") ||
    moduleId.includes("collateral")
  );
}

function isSharedRequirement(item: DocumentRequestLodItem): boolean {
  return (
    isSecurityRequirement(item) ||
    resolveDocumentScopeForModule(item.moduleId) === "shared" ||
    resolveDocumentScopeForTypeRef(item.typeRef) === "shared"
  );
}

function participantEmploymentType(
  participant: LoanParticipant,
  input: GenerateOpportunityLodInput,
): string | null {
  if (participant.entityType === "company") return "company";
  const own = participant.employmentType?.trim();
  if (own) return own;
  if (participant.role === "primary_applicant") return input.employmentType ?? null;
  return null;
}

function assertCertifiedLodContext(input: GenerateOpportunityLodInput): {
  productRef: EdieProductRef;
  customerCategory: EdieCustomerCategory;
  constitution?: string;
  transactionType: EdieTransactionType;
} {
  const entityHint =
    input.runtimeFile?.participants?.find((p) => p.entityType === "company")
      ? "company"
      : undefined;

  let constitution = input.constitution?.trim() || undefined;
  let transactionType: EdieTransactionType = input.transactionType ?? "fresh";
  if (input.runtimeFile) {
    constitution = constitution || resolveEdieConstitution(input.runtimeFile);
    transactionType = resolveEdieTransactionType(input.runtimeFile);
  }

  const product = tryResolveEdieProductRef(input.productLabel);
  const employmentType = input.employmentType;

  const gate = evaluateDocumentRequestLodReadiness({
    ...buildDocumentRequestLodContext({
      runtimeFile: input.runtimeFile,
      productLabel: input.productLabel,
      employmentType,
      borrowerCategory: input.borrowerCategory,
      constitution,
      customerName: input.customerName,
      customerMobile: input.customerMobile,
      customerEmail: input.customerEmail,
    }),
    skipContactChannelGaps: input.contactChannelPolicy === "compass_public",
    skipUnknownConstitutionGap: Boolean(input.masterRecords?.length),
  });

  const category = tryResolveEdieCustomerCategory(
    employmentType,
    entityHint,
    input.borrowerCategory,
  );

  if (!product.ok || !category.ok || !gate.canGenerate) {
    const message =
      gate.chanakyaMessage ||
      (!product.ok
        ? product.message
        : !category.ok
          ? category.message
          : "EDIE certified checklist validation failed. LOD was not generated.");
    throw new EdieLodCertificationError(message, gate.gaps);
  }

  if (
    (category.customerCategory === "self_employed" || category.customerCategory === "company") &&
    !input.masterRecords?.length
  ) {
    const constitutionKind = tryResolveEdieConstitutionKind(constitution);
    if (!constitutionKind.ok) {
      throw new EdieLodCertificationError(constitutionKind.message, [
        {
          field: "edie.constitution",
          label: "Certified Business Constitution (EDIE)",
          detail: constitutionKind.message,
        },
      ]);
    }
  }

  return {
    productRef: product.productRef,
    customerCategory: category.customerCategory,
    constitution,
    transactionType,
  };
}

function resolveMasterLod(
  input: GenerateOpportunityLodInput,
  workflowStage: EdieWorkflowStage = "before_lender_login",
): DocumentRequestLodItem[] {
  if (!input.masterRecords?.length) {
    throw new EdieLodCertificationError(DOCUMENT_MASTER_UNAVAILABLE, [
      {
        field: "edie.documentMaster",
        label: "Enterprise Document Master",
        detail: DOCUMENT_MASTER_UNAVAILABLE,
      },
    ]);
  }
  const resolved = assertCertifiedLodContext(input);

  const productCode =
    resolveCanonicalProductCode(input.productLabel) ||
    canonicalProductCodeFromEdieRef(resolved.productRef) ||
    resolved.productRef;
  const borrowerProfile =
    normalizeBorrowerProfile(input.employmentType) ||
    (resolved.customerCategory === "self_employed"
      ? "self-employed-business"
      : resolved.customerCategory);
  const checklistItems = resolveMasterChecklistItems(input.masterRecords, {
    productCode,
    productSecured: productIsSecured(productCode),
    borrowerProfile,
    constitution:
      resolved.constitution ||
      (resolved.customerCategory === "salaried" ? "individual" : resolved.constitution),
    transactionType: resolved.transactionType,
    workflowStage,
    gstApplicable: input.gstApplicable,
    existingFacility: input.existingFacility,
    securedFacility: input.securedFacility ?? productIsSecured(productCode),
  });
  const byRef = new Map<string, DocumentRequestLodItem>();
  for (const item of masterChecklistToLodItems(checklistItems)) {
    byRef.set(item.typeRef, item);
  }

  for (const overlay of mergeEdieAndProgrammeLod({
    edieTypeRefs: [...byRef.keys()],
    program: input.publishedProgramme ?? null,
  })) {
    const existing = byRef.get(overlay.typeRef);
    if (!existing) {
      byRef.set(overlay.typeRef, {
        typeRef: overlay.typeRef,
        label: overlay.label,
        category: overlay.mandatory ? "critical" : "journey",
        moduleId: "programme_overlay",
        moduleLabel: "Programme overlay",
        mandatory: overlay.mandatory,
        critical: overlay.mandatory,
      });
      continue;
    }
    if (overlay.source === "programme_overlay") {
      existing.mandatory = overlay.mandatory;
      existing.critical = overlay.mandatory;
    }
  }

  const items = Array.from(byRef.values()).sort((a, b) => {
    if (a.category !== b.category) return a.category === "critical" ? -1 : 1;
    return a.label.localeCompare(b.label);
  });
  if (!items.length) {
    throw new EdieLodCertificationError(
      "No applicable documents are configured for this product, borrower profile and constitution. Review the Enterprise Document Master before generating a List of Documents.",
      [
        {
          field: "edie.applicability",
          label: "Document applicability",
          detail:
            "The governed Document Master returned no documents for this transaction context. An arbitrary checklist was not generated.",
        },
      ],
    );
  }
  return items;
}

export function generateOpportunityLod(input: GenerateOpportunityLodInput): DocumentRequestLodItem[] {
  const participants = (input.participants ?? input.runtimeFile?.participants ?? []).filter(
    (participant) => participant.status !== "inactive",
  );

  // Preserve the certified opportunity-level path when Loan Structure participants
  // have not been captured yet.
  if (!participants.length) return resolveMasterLod(input);

  const participantItems = participants.flatMap((participant) => {
    const company = participant.entityType === "company";
    const employmentType = participantEmploymentType(participant, input);
    if (!company && !employmentType) {
      throw new EdieLodCertificationError(
        `${participant.name} needs an employment or business profile before documents can be generated.`,
        [
          {
            field: "edie.applicantProfile",
            label: "Applicant profile",
            detail: "Each applicant must have an independent profile. The primary applicant profile is not applied to other applicants.",
          },
        ],
      );
    }
    const resolved = resolveMasterLod({
      ...input,
      runtimeFile: null,
      participants: undefined,
      employmentType,
      borrowerCategory: company ? "company" : employmentType,
      constitution: company
        ? participant.constitution
        : participant.role === "primary_applicant"
          ? participant.constitution || input.constitution
          : participant.constitution ||
            (employmentType === "salaried" ? "individual" : null),
    }).filter((item) => !isSharedRequirement(item));

    return resolved.map((item) => ({
      ...item,
      requestRef: `participant:${participant.id}:${item.typeRef}`,
      ownerScope: "participant" as const,
      participantId: participant.id,
      ownerName: participant.name,
      ownerRoleLabel: participantRoleLabel(participant),
      ownerTypeLabel: participantTypeLabel(participant),
    }));
  });

  const sharedItems = resolveMasterLod(input, input.runtimeFile?.lendingType === "secured" ? "soft_approval" : "before_lender_login")
    .filter(isSharedRequirement)
    .map((item) => ({
      ...item,
      requestRef: `security:${item.typeRef}`,
      ownerScope: "security" as const,
      ownerName: isSecurityRequirement(item)
        ? "COLLATERAL / SECURITY DOCUMENTS"
        : "SHARED OPPORTUNITY DOCUMENTS",
      ownerRoleLabel: "Shared",
      ownerTypeLabel: "Opportunity",
    }));

  return [...participantItems, ...sharedItems];
}
