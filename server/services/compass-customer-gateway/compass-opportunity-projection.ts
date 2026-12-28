import type { PartnerOpportunityDetailDto } from "@/types/enterprise-partner-business";
import { normalizeEcmEmploymentTypeId } from "@/constants/enterprise-contact-master";
import { PERSONAL_LOAN_PUBLIC_EMPLOYMENT_HIDDEN } from "@/lib/governed-customer-questionnaire/personal-loan-draft";
import { toPublicCibilBand } from "@/lib/governed-customer-questionnaire/cibil-band";
import { toIntegerRupees } from "@/constants/enterprise-product-master";

type OpportunityRow = {
  id: string;
  opportunityNumber: string;
  productCode: string | null;
  productLabel: string | null;
  lifecycleStatus: string;
  requirementStage: string;
  primaryContactId: string | null;
  primaryContactName: string | null;
  primaryContactMobile: string | null;
  companyName: string | null;
  cityLabel: string | null;
  requestedAmount: unknown;
  createdAt: Date;
  updatedAt: Date;
  snapshot: unknown;
  lendingExtension: unknown;
  primaryBorrowerKind: string | null;
  transactionType: string | null;
};

function formatAmountLabel(amount: unknown): string {
  if (amount == null) return "Not Specified";
  const n = typeof amount === "object" && amount !== null && "toNumber" in amount
    ? (amount as { toNumber: () => number }).toNumber()
    : Number(amount);
  if (!Number.isFinite(n) || n <= 0) return "Not Specified";
  return n.toLocaleString("en-IN");
}

function readSnapshotFields(snapshot: unknown): {
  borrowerFields: Record<string, string>;
  productFields: Record<string, string>;
} {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
    return { borrowerFields: {}, productFields: {} };
  }
  const s = snapshot as Record<string, unknown>;
  const borrower =
    s.compassBorrowerFields && typeof s.compassBorrowerFields === "object"
      ? (s.compassBorrowerFields as Record<string, string>)
      : s.partnerBorrowerFields && typeof s.partnerBorrowerFields === "object"
        ? (s.partnerBorrowerFields as Record<string, string>)
        : {};
  const product =
    s.compassProductFields && typeof s.compassProductFields === "object"
      ? (s.compassProductFields as Record<string, string>)
      : s.partnerProductFields && typeof s.partnerProductFields === "object"
        ? (s.partnerProductFields as Record<string, string>)
        : {};
  return { borrowerFields: borrower, productFields: product };
}

export function projectCompassOpportunityDetail(
  row: OpportunityRow,
  documents: PartnerOpportunityDetailDto["documents"] = [],
): PartnerOpportunityDetailDto {
  const { borrowerFields, productFields } = readSnapshotFields(row.snapshot);
  const life = (row.lifecycleStatus || "").toLowerCase();
  const stageLabel =
    life === "dialogue" || life === "draft"
      ? "Draft"
      : row.requirementStage || "Lead Creation";

  return {
    opportunityId: row.id,
    reference: row.opportunityNumber,
    customerId: row.primaryContactId || "",
    customerDisplayName: row.primaryContactName || row.companyName || "Not Specified",
    productCode: row.productCode,
    productLabel: row.productLabel || "Not Specified",
    requiredAmountLabel: formatAmountLabel(row.requestedAmount),
    stageLabel,
    lifecycleStatus: life === "dialogue" ? "draft" : life,
    ownerLabel: "COMPASS",
    updatedAt: row.updatedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    summary: "COMPASS customer journey — Enterprise Opportunity Registry.",
    dtoSource: "enterprise_opportunity_registry",
    dtoNotice: "Projected from Catalyst One for COMPASS customer gateway.",
    primaryBorrowerKind: row.primaryBorrowerKind === "company" ? "company" : "individual",
    borrowerFields,
    productFields,
    documents,
    activities: [],
    timeline: [],
    loanFile: {
      available: false,
      fileId: null,
      fileReference: null,
      stageLabel: null,
      lenderLabel: null,
      amountLabel: null,
      statusLabel: "Not attached",
      message: "Operational processing begins after final submission.",
      dtoSource: "enterprise_opportunity_registry",
      dtoNotice: "COMPASS customer gateway projection.",
    },
    sourceAttribution: {
      sourcePartnerId: "",
      sourcePartnerName: "COMPASS",
      sourcePartnerCode: "website_compass",
      sourceType: "website_compass",
      organizationId: "",
      branchLabel: null,
      territoryLabel: null,
      hiddenFromPartnerUi: true,
    },
  };
}

export function answersToSnapshotFields(
  answers: Record<string, string | number | boolean | null>,
): {
  borrowerFields: Record<string, string>;
  productFields: Record<string, string>;
  requestedAmount: number | null;
  city: string | null;
} {
  const borrowerFields: Record<string, string> = {};
  const productFields: Record<string, string> = {};
  let requestedAmount: number | null = null;
  let city: string | null = null;

  const PRODUCT_FIELD_KEYS = new Set([
    "propertyType",
    "propertyValue",
    "propertyValueLabel",
    "propertyUsage",
    "facilityType",
    "projectName",
    "projectLocation",
    "projectCost",
    "projectCostLabel",
    "loanPurpose",
    "transactionType",
    "lendingType",
    "currentLender",
    "currentLendingInstitution",
    "outstandingLoanAmount",
    "outstandingLoanAmountLabel",
    "propertyCategory",
    "constructionStatus",
    "requestedTenureMonths",
  ]);

  for (const [key, raw] of Object.entries(answers)) {
    if (raw == null) continue;
    const value = String(raw).trim();
    if (!value) continue;
    if (
      key === "loanAmount" ||
      key === "requestedAmountLabel" ||
      key === "fundingRequirement" ||
      key === "freshFunding" ||
      key === "additionalFunding"
    ) {
      const n = toIntegerRupees(raw);
      if (n != null) {
        requestedAmount = n;
        productFields.requestedAmountLabel = String(n);
        if (key !== "loanAmount" && key !== "requestedAmountLabel") {
          productFields[key] = String(n);
        }
      } else if (key === "requestedAmountLabel") {
        productFields.requestedAmountLabel = value;
      }
      continue;
    }
    if (key === "city" || key === "propertyCity" || key === "residenceCity" || key === "businessCity") {
      city = value;
      borrowerFields.city = value;
      if (key === "propertyCity") productFields.propertyCity = value;
      continue;
    }
    if (key === "assessment:borrower.ageYears" || key === "ageYears") {
      borrowerFields.ageYears = value;
      borrowerFields["assessment:borrower.ageYears"] = value;
      continue;
    }
    if (key === "assessment:borrower.residency" || key === "residency") {
      borrowerFields.residency = value;
      borrowerFields["assessment:borrower.residency"] = value;
      continue;
    }
    if (key === "incomeType" || key === "employmentTypeCode") {
      borrowerFields.employmentTypeCode = normalizeEcmEmploymentTypeId(value) ?? value;
      continue;
    }
    if (key === "salariedScopeConfirmation") {
      borrowerFields.salariedScopeConfirmation = value;
      if (value === "yes") borrowerFields.employmentTypeCode = PERSONAL_LOAN_PUBLIC_EMPLOYMENT_HIDDEN;
      continue;
    }
    if (key === "organisationType") {
      borrowerFields.organisationType = value;
      borrowerFields.employmentTypeCode = PERSONAL_LOAN_PUBLIC_EMPLOYMENT_HIDDEN;
      continue;
    }
    if (key === "approxCibilScore" || key === "cibilBand") {
      borrowerFields.approxCibilScore = key === "approxCibilScore" ? value : borrowerFields.approxCibilScore || value;
      borrowerFields.cibilBand = toPublicCibilBand(value) || value;
      continue;
    }
    if (key === "monthlyIncome" || key === "monthlyIncomeLabel" || key === "netMonthlySalary") {
      borrowerFields.monthlyIncomeLabel = value;
      continue;
    }
    if (
      key === "existingEmi" ||
      key === "existingMonthlyObligations" ||
      key === "existingMonthlyEmi" ||
      key === "assessment:incomeAndObligations.existingMonthlyObligations"
    ) {
      borrowerFields.existingEmiLabel = value;
      borrowerFields.existingMonthlyObligations = value;
      continue;
    }
    if (key === "annualTurnover" || key === "annualTurnoverLabel") {
      borrowerFields.annualTurnoverLabel = value;
      continue;
    }
    if (key === "projectCost") {
      productFields.projectCostLabel = value;
      continue;
    }
    if (key === "propertyValue") {
      productFields.propertyValueLabel = value;
      continue;
    }
    if (key === "currentLender") {
      productFields.currentLender = value;
      productFields.currentLendingInstitution = value;
      continue;
    }
    if (key === "outstandingLoanAmount" || key === "outstandingLoanAmountLabel") {
      productFields.outstandingLoanAmount = value;
      productFields.outstandingLoanAmountLabel = value;
      continue;
    }
    if (PRODUCT_FIELD_KEYS.has(key)) {
      productFields[key] = value;
      continue;
    }
    borrowerFields[key] = value;
  }

  if (!borrowerFields.constitution && borrowerFields.businessConstitution) {
    borrowerFields.constitution = borrowerFields.businessConstitution;
  }
  if (!borrowerFields.employmentTypeCode && borrowerFields.constitution) {
    const constitution = borrowerFields.constitution.trim().toLowerCase().replace(/[\s-]+/g, "_");
    if (constitution && constitution !== "individual") {
      borrowerFields.employmentTypeCode = "self-employed-business";
    }
  }

  const outstanding = toIntegerRupees(
    productFields.outstandingLoanAmountLabel || productFields.outstandingLoanAmount,
  );
  const additional = toIntegerRupees(productFields.additionalFunding);
  if (outstanding != null && additional != null && borrowerFields.fundingIntent === "balance_transfer_top_up") {
    requestedAmount = outstanding + additional;
    productFields.requestedAmountLabel = String(requestedAmount);
  }
  if (requestedAmount == null && outstanding != null) requestedAmount = outstanding;

  return { borrowerFields, productFields, requestedAmount, city };
}
