/**
 * CO-CHANAKYA-CREDIT-WORKBENCH-004 / CO-CHANAKYA-CREDIT-INTELLIGENCE-005
 * Gather authorized context + honest document reading (no invented figures).
 */

import "server-only";

import { enterpriseOpportunityService } from "@server/services/enterprise-opportunity";
import {
  CHANAKYA_CREDIT_PROPOSAL_NO_EXTRACTION_NOTICE,
  CHANAKYA_CREDIT_PROPOSAL_UNAVAILABLE,
} from "@/constants/chanakya-credit-proposal";
import { buildChanakyaDocumentIntelligencePack } from "@/lib/chanakya-document-intelligence";
import type { ChanakyaDocumentIntelligencePack } from "@/types/chanakya-document-intelligence";
import { formatINR } from "@/lib/format-currency";
import type {
  ChanakyaCreditProposalEvidenceItem,
  ChanakyaCreditProposalInternalIntelligence,
  ChanakyaCreditProposalStreamRequest,
} from "@/types/chanakya-credit-proposal";
import { deriveChanakyaProposalEvidenceReadiness } from "./derive-evidence-readiness";
import { buildInternalStrengtheningRecommendations } from "./internal-recommendations";
import { redactCustomerContactPiiForAiContext } from "@/lib/chanakya-enterprise-read-context/redact-pii";
import { projectProductLenderIntelligence } from "@/lib/chanakya-enterprise-read-context/product-lender-intelligence";
import { projectCreditIntelligence } from "@/lib/chanakya-credit-intelligence/project-credit-intelligence";
import { assembleCreditIntelligence } from "@/lib/chanakya-credit-intelligence/credit-intelligence-core";
import type { ChanakyaCreditIntelligenceContext } from "@/types/chanakya-credit-intelligence";
import { resolvePilotOrganizationId } from "@server/repositories/ecm/organization.repository";
import { readDealProgrammeStamp } from "@/lib/product-programme-operations/deal-stamp";
import { resolveOpportunityLoanPurpose } from "@/lib/enterprise-opportunity/resolve-loan-purpose";
import {
  detectEnterpriseSourceConflicts,
  loadEnterpriseProposalSources,
  type EnterpriseProposalContext,
  type EnterpriseSourceConflict,
} from "@/lib/credit-proposal-workspace/enterprise-proposal-context";

function displayOrUnavailable(value: unknown): { text: string; available: boolean } {
  if (value == null) return { text: CHANAKYA_CREDIT_PROPOSAL_UNAVAILABLE, available: false };
  const s = String(value).trim();
  if (!s) return { text: CHANAKYA_CREDIT_PROPOSAL_UNAVAILABLE, available: false };
  return { text: s, available: true };
}

export interface ChanakyaCreditProposalContextPack {
  opportunityId: string;
  opportunityNumber: string | null;
  productName: string;
  productCode?: string | null;
  lendingType?: string | null;
  loanAmount: number;
  borrowerName: string;
  employmentType: string | null;
  city: string | null;
  companyName: string | null;
  purpose: string | null;
  transactionType: string | null;
  relationshipManagerName: string | null;
  lenderName: string | null;
  /** User-provided RM note — never document evidence. */
  rmNote: string | null;
  stated: NonNullable<ChanakyaCreditProposalStreamRequest["stated"]>;
  /** Captured Contact / Opportunity / Saarathi / Workbench facts with source class. */
  enterpriseContext: EnterpriseProposalContext;
  sourceConflicts: EnterpriseSourceConflict[];
  documents: Array<{
    name: string;
    status: string;
    typeRef: string;
    verified: boolean;
  }>;
  /** Server-side document intelligence (may include truncated text excerpts). */
  documentIntelligence: ChanakyaDocumentIntelligencePack;
  evidence: ChanakyaCreditProposalEvidenceItem[];
  /** Lender-facing limitation statements (no upload CTAs). */
  gaps: string[];
  intelligence: ChanakyaCreditProposalInternalIntelligence;
  /** CO-CHANAKYA-003E — internal product/lender fit intelligence for proposal engine. */
  productLenderIntelligence: Record<string, unknown>;
  /** CO-CHANAKYA-CREDIT-INTELLIGENCE-010 — evidence-first credit analysis for proposal engine. */
  creditIntelligence: ChanakyaCreditIntelligenceContext;
  programmeCitation?: {
    lenderId: string;
    programmeId: string;
    programmeCode: string;
    programmeVersion: number;
    roiRange: string | null;
    eligibilityBasis: string;
    requiredDocuments: string[];
    effectiveFrom: string | null;
  } | null;
}

export async function gatherChanakyaCreditProposalContext(
  input: ChanakyaCreditProposalStreamRequest,
): Promise<ChanakyaCreditProposalContextPack> {
  const opportunityId = String(input.opportunityId || "").trim();
  if (!opportunityId) {
    throw Object.assign(new Error("opportunityId is required"), {
      code: "OPPORTUNITY_REQUIRED",
      status: 400,
    });
  }

  const oppRaw = (await enterpriseOpportunityService.getOpportunity(
    opportunityId,
  )) as Record<string, unknown>;
  // Hard privacy: strip customer mobile/email before any AI / proposal context use.
  const opp = redactCustomerContactPiiForAiContext(oppRaw) as Record<string, unknown>;

  const productName =
    String(opp.productLabel || opp.productCode || "").trim() || "Not Specified";
  const productCode =
    typeof opp.productCode === "string" && opp.productCode.trim()
      ? opp.productCode.trim()
      : null;
  const lendingType = (() => {
    if (typeof opp.lendingType === "string" && opp.lendingType.trim()) {
      return opp.lendingType.trim();
    }
    const ext = opp.lendingExtension;
    if (ext && typeof ext === "object" && !Array.isArray(ext)) {
      const value = (ext as Record<string, unknown>).lendingType;
      if (typeof value === "string" && value.trim()) return value.trim();
    }
    return null;
  })();
  const loanAmount =
    typeof opp.requestedAmount === "number" && Number.isFinite(opp.requestedAmount)
      ? opp.requestedAmount
      : 0;
  const borrowerName =
    String(opp.primaryContactName || opp.companyName || "").trim() || "Not Specified";
  const purpose = resolveOpportunityLoanPurpose(opp);
  const enterpriseContext = await loadEnterpriseProposalSources({
    opportunity: opp,
    requestStated: input.stated,
  });
  const stated = enterpriseContext.mergedStated;
  const rmNote =
    typeof input.rmNote === "string" && input.rmNote.trim()
      ? input.rmNote.trim()
      : null;

  const documentIntelligence = await buildChanakyaDocumentIntelligencePack({
    opportunityId,
  });

  let documents: ChanakyaCreditProposalContextPack["documents"] =
    documentIntelligence.reads.map((r) => ({
      name: r.displayName,
      status: r.hasBinary ? "active" : "metadata_only",
      typeRef: r.typeRef,
      verified: false,
    }));

  if (documents.length === 0 && input.documentPresence?.length) {
    documents = input.documentPresence.map((d) => ({
      name: d.name,
      status: d.status,
      typeRef: d.typeRef || "unknown",
      verified: /verif/i.test(d.status),
    }));
  }

  const lenderName =
    (input.lenderName && input.lenderName !== "Not selected"
      ? input.lenderName.trim()
      : "") || null;

  const evidence: ChanakyaCreditProposalEvidenceItem[] = [];
  const push = (
    id: string,
    source: ChanakyaCreditProposalEvidenceItem["source"],
    label: string,
    raw: unknown,
  ) => {
    const { text, available } = displayOrUnavailable(raw);
    evidence.push({ id, source, label, value: text, available });
  };

  push("opp.number", "transaction", "Opportunity number", opp.opportunityNumber);
  push("opp.borrower", "transaction", "Borrower / customer", borrowerName);
  push("opp.product", "transaction", "Product", productName);
  push(
    "opp.amount",
    "transaction",
    "Required amount",
    loanAmount > 0 ? formatINR(loanAmount) : null,
  );
  push("opp.employment", "transaction", "Employment / borrower type", opp.employmentTypeCode);
  push("opp.city", "transaction", "City", opp.cityLabel);
  push("opp.company", "transaction", "Company", opp.companyName);
  push("opp.purpose", "transaction", "Purpose", purpose);
  push("opp.txnType", "transaction", "Transaction type", opp.transactionType);
  push("opp.rm", "transaction", "Relationship manager", opp.relationshipManagerName);
  for (const fact of enterpriseContext.facts) {
    if (fact.id.startsWith("opp.number") || fact.id.startsWith("opp.borrower")) continue;
    push(
      fact.id,
      fact.sourceLabel === "Credit Workbench" ? "credit_workbench" : "transaction",
      `${fact.label} (${fact.sourceLabel})`,
      fact.value,
    );
  }

  if (rmNote) {
    evidence.push({
      id: "rm.note",
      source: "rm_note",
      label: "RM / Credit Officer note (user-provided)",
      value: rmNote,
      available: true,
    });
  } else {
    evidence.push({
      id: "rm.note",
      source: "rm_note",
      label: "RM / Credit Officer note (user-provided)",
      value: "No RM note provided.",
      available: false,
    });
  }

  push(
    "docs.count",
    "documents",
    "Documents on record (presence)",
    documents.length > 0 ? `${documents.length} document(s)` : null,
  );

  const readable = documentIntelligence.documentsWithReadableText;
  evidence.push({
    id: "docs.content_read",
    source: "documents",
    label: "Document content reading (native / PDF text-layer)",
    value:
      readable > 0
        ? `${readable} document(s) yielded readable text excerpts (truncated). Credit intelligence consumes extracted facts where available.`
        : "No document yielded readable text in this run (missing binary, scanned PDF, or unsupported type).",
    available: readable > 0,
  });

  evidence.push({
    id: "docs.extraction",
    source: "edie_facts",
    label: "Structured document financial facts",
    value:
      documentIntelligence.structuredFacts.length > 0
        ? `${documentIntelligence.structuredFacts.length} structured fact(s) extracted from readable document text (labeled values only — not OCR-invented).`
        : CHANAKYA_CREDIT_PROPOSAL_NO_EXTRACTION_NOTICE,
    available: documentIntelligence.structuredFacts.length > 0,
  });

  push("lender.name", "lender_product", "Selected lender (desk)", lenderName);
  evidence.push({
    id: "ext.research",
    source: "external_research",
    label: "External web research",
    value: "Not enabled yet.",
    available: false,
  });

  const gaps: string[] = [
    "FOIR / DSCR / LTV underwriting ratios are not computed — creditRatios remain NOT_AVAILABLE until a configured engine is wired.",
    "External web research is not enabled yet.",
  ];
  if (documentIntelligence.documentsRequiringOcr > 0) {
    gaps.push(
      `${documentIntelligence.documentsRequiringOcr} document(s) require OCR and were not content-read.`,
    );
  }
  if (documentIntelligence.documentsOcrFailed > 0) {
    gaps.push(
      `${documentIntelligence.documentsOcrFailed} document(s) failed OCR — content remains unavailable.`,
    );
  }
  if (!purpose) {
    gaps.push("Loan purpose is not captured on the Opportunity.");
  }
  if (documents.length === 0) {
    gaps.push("No transaction documents were found for this Opportunity.");
  }

  const sourceConflicts = detectEnterpriseSourceConflicts({
    facts: enterpriseContext.facts,
    documentFacts: documentIntelligence.structuredFacts.map((fact) => ({
      key: fact.key,
      value: fact.value,
      label: fact.label,
      documentName: fact.provenance.displayName,
    })),
  });
  for (const conflict of sourceConflicts) {
    gaps.push(conflict.message);
  }

  const readiness = deriveChanakyaProposalEvidenceReadiness({
    productName,
    loanAmount,
    purpose,
    employmentType:
      typeof opp.employmentTypeCode === "string" ? opp.employmentTypeCode : null,
    companyName: typeof opp.companyName === "string" ? opp.companyName : null,
    city: typeof opp.cityLabel === "string" ? opp.cityLabel : null,
    stated,
    documents,
    lenderName,
  });

  const recommendations = buildInternalStrengtheningRecommendations({
    documents,
    hasStatedIncome: Boolean(stated.statedIncomeMonthly?.trim()),
    hasStatedTurnover: Boolean(stated.statedTurnover?.trim()),
    hasPropertyContext: Boolean(
      stated.statedPropertyType?.trim() ||
        stated.statedPropertyValue?.trim() ||
        stated.statedPropertyLocation?.trim(),
    ),
  });

  const documentReading = {
    documentsReviewed: documentIntelligence.documentsReviewed,
    documentsWithBinary: documentIntelligence.documentsWithBinary,
    documentsWithReadableText: documentIntelligence.documentsWithReadableText,
    documentsRequiringOcr: documentIntelligence.documentsRequiringOcr,
    documentsOcrFailed: documentIntelligence.documentsOcrFailed,
    documentsRequiringVision: documentIntelligence.documentsRequiringVision,
    structuredFactsCount: documentIntelligence.structuredFacts.length,
    crossDocumentComparisonsCount:
      documentIntelligence.crossDocumentComparisons.length,
    visionConfigured: documentIntelligence.visionProvider.configured,
    capabilityNote: documentIntelligence.capability.note,
    reads: documentIntelligence.reads.map((r) => ({
      documentId: r.documentId,
      displayName: r.displayName,
      typeRef: r.typeRef,
      familyHint: r.familyHint,
      status: r.status,
      extractionMethod: r.extractionMethod,
      hasBinary: r.hasBinary,
      textCharCount: r.textCharCount,
      limitation: r.limitation,
    })),
    extractedFactSummaries: documentIntelligence.structuredFacts
      .slice(0, 24)
      .map((f) => ({
        key: f.key,
        label: f.label,
        value: f.value,
        periodLabel: f.periodLabel ?? null,
        documentName: f.provenance.displayName,
        confidence: f.provenance.confidence,
      })),
  };

  const nativeDocumentTextAvailable = readable > 0;

  const organizationId = await resolvePilotOrganizationId();
  let persistedRequiredDocuments: string[] = [];
  if (organizationId) {
    const { loadPersistedOpportunityLod } = await import(
      "@server/services/document-requests/opportunity-lod.service"
    );
    const persistedLod = await loadPersistedOpportunityLod({
      organizationId,
      opportunityId,
    });
    persistedRequiredDocuments = persistedLod?.items.map((item) => item.label) ?? [];
  }
  const productLenderIntelligence = organizationId
    ? await projectProductLenderIntelligence({
        organizationId,
        opportunityRow: opp,
        stated,
        documentsReadable: nativeDocumentTextAvailable,
      })
    : {
        availability: "NOT_AVAILABLE",
        readOnly: true,
        summary: "Organization context unavailable for product/lender intelligence.",
      };

  const creditIntelligence: ChanakyaCreditIntelligenceContext = organizationId
    ? await projectCreditIntelligence({
        organizationId,
        opportunityRef: opportunityId,
        opportunityRow: opp,
        stated,
        documentPack: documentIntelligence,
      })
    : assembleCreditIntelligence({
        opportunityId,
        structuredFacts: documentIntelligence.structuredFacts,
        crossDocumentComparisons: documentIntelligence.crossDocumentComparisons,
        reads: documentIntelligence.reads,
        stated,
        limitations: ["Organization context unavailable — credit intelligence partial."],
      });

  const structuredFinancialFactsAvailable =
    documentIntelligence.structuredFacts.length > 0 ||
    creditIntelligence.financialProfile.availability !== "NOT_AVAILABLE";

  const intelligence: ChanakyaCreditProposalInternalIntelligence = {
    readiness,
    rmNote,
    recommendations,
    limitations: [
      ...gaps,
      ...documentIntelligence.limitations.slice(0, 4),
      readiness.capabilityNote,
      "Proposal Readiness does not block proposal generation.",
      "Internal recommendations must never appear in lender communication.",
    ],
    documentPresenceSummary:
      documents.length === 0
        ? "No documents on record."
        : `${documents.length} document(s) on record · ${readable} with readable text · ${documentIntelligence.structuredFacts.length} structured fact(s) · ${documentIntelligence.documentsRequiringOcr} OCR-required.`,
    documentReading,
    nativeDocumentTextAvailable,
    structuredFinancialFactsAvailable,
    contentExtractionAvailable: nativeDocumentTextAvailable,
    webResearchAvailable: false,
    financialEnginesAvailable: false,
  };

  return {
    opportunityId,
    opportunityNumber:
      typeof opp.opportunityNumber === "string" ? opp.opportunityNumber : null,
    productName,
    productCode,
    lendingType,
    loanAmount,
    borrowerName,
    employmentType:
      typeof opp.employmentTypeCode === "string" ? opp.employmentTypeCode : null,
    city: typeof opp.cityLabel === "string" ? opp.cityLabel : null,
    companyName: typeof opp.companyName === "string" ? opp.companyName : null,
    purpose,
    transactionType:
      typeof opp.transactionType === "string" ? opp.transactionType : null,
    relationshipManagerName:
      typeof opp.relationshipManagerName === "string"
        ? opp.relationshipManagerName
        : null,
    lenderName,
    rmNote,
    stated,
    enterpriseContext,
    sourceConflicts,
    documents,
    documentIntelligence,
    evidence,
    gaps,
    intelligence,
    productLenderIntelligence: productLenderIntelligence as unknown as Record<
      string,
      unknown
    >,
    creditIntelligence,
    programmeCitation: (() => {
      const stamp = readDealProgrammeStamp(opp.lendingExtension);
      if (!stamp && !persistedRequiredDocuments.length) return null;
      return {
        lenderId: stamp?.lenderId ?? "",
        programmeId: stamp?.programmeId ?? "",
        programmeCode: stamp?.programmeCode ?? "",
        programmeVersion: stamp?.programmeVersion ?? 0,
        roiRange: stamp?.roiRange ?? null,
        eligibilityBasis: stamp?.eligibilityBasis ?? "Enterprise Document Master",
        requiredDocuments: persistedRequiredDocuments.length
          ? persistedRequiredDocuments
          : stamp?.requiredDocuments ?? [],
        effectiveFrom: stamp?.effectiveFrom ?? null,
      };
    })(),
  };
}
