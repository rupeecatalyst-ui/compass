/**
 * Bootstrap Product Journey rows — derived from the approved lean COMPASS/customer capture.
 * Not the Assessment hardcoded readiness list. Not the bloated local COMPASS HL_STEPS.
 * Product Owner may replace this by activating a Product Journey Definition.
 *
 * Seeded Home Loan capture:
 * employment, monthly income (salaried), requested amount, property value,
 * existing EMI, CIBIL kind, requested tenure, journey city, construction/property type.
 *
 * Seeded Home Loan mandatory-for-recommendation:
 * employment, monthly income (salaried), requested amount, property value,
 * existing EMI, CIBIL kind, requested tenure.
 *
 * Tenure is seeded because the existing FOIR proposed-EMI calculator already requires it.
 * It is not invented as a new question family.
 *
 * Explicitly NOT seeded (PO Home Loan principles):
 * DOB, residency, property category, property city, occupancy, co-applicant.
 */

import type { ProductJourneyFieldRow } from "@/types/product-journey-definition";

const HL_CAPTURE: ProductJourneyFieldRow[] = [
  {
    fieldId: "assessment:borrower.ageYears",
    label: "Age",
    applicability: "all",
    capture: true,
    mandatoryForRecommendation: false,
    displayOrder: 15,
    captureStepId: "ageYears",
    idcKeys: ["ageYears"],
  },
  {
    fieldId: "assessment:borrower.employmentFamily",
    label: "Employment Type",
    applicability: "all",
    capture: true,
    mandatoryForRecommendation: true,
    displayOrder: 10,
    captureStepId: "incomeType",
    idcKeys: ["employmentTypeCode"],
    seedReason: "Current COMPASS/C1 employment capture.",
  },
  {
    fieldId: "idc:employerName",
    label: "Employer",
    applicability: "salaried",
    capture: true,
    mandatoryForRecommendation: false,
    displayOrder: 12,
    captureStepId: null,
    idcKeys: ["employerName"],
    seedReason: "IDC employer, visible when salaried.",
  },
  {
    fieldId: "idc:occupation",
    label: "Occupation",
    applicability: "self_employed",
    capture: true,
    mandatoryForRecommendation: false,
    displayOrder: 14,
    captureStepId: null,
    idcKeys: ["occupation"],
    seedReason: "IDC occupation, visible when self-employed.",
  },
  {
    fieldId: "idc:annualTurnoverLabel",
    label: "Annual Turnover",
    applicability: "self_employed",
    capture: true,
    mandatoryForRecommendation: false,
    displayOrder: 16,
    captureStepId: null,
    idcKeys: ["annualTurnoverLabel"],
    seedReason: "Existing annual turnover field for self-employed capacity.",
  },
  {
    fieldId: "assessment:incomeAndObligations.monthlyIncome",
    label: "Monthly Income",
    applicability: "salaried",
    capture: true,
    mandatoryForRecommendation: true,
    displayOrder: 20,
    captureStepId: "monthlyIncome",
    idcKeys: ["monthlyIncome", "monthlyIncomeLabel"],
    seedReason: "Current COMPASS salaried income capture. Self-employed not applicable.",
  },
  {
    fieldId: "assessment:loanRequirement.requestedAmount",
    label: "Required Loan Amount",
    applicability: "all",
    capture: true,
    mandatoryForRecommendation: true,
    displayOrder: 30,
    captureStepId: "loanAmount",
    idcKeys: ["loanAmount", "requestedAmountLabel"],
    seedReason: "Current COMPASS/C1 requested amount capture.",
  },
  {
    fieldId: "assessment:property.propertyValue",
    label: "Property Value",
    applicability: "all",
    capture: true,
    mandatoryForRecommendation: true,
    displayOrder: 40,
    captureStepId: "propertyValue",
    idcKeys: ["propertyValueLabel"],
    seedReason: "Current COMPASS property value capture.",
  },
  {
    fieldId: "assessment:incomeAndObligations.existingMonthlyObligations",
    label: "Existing Monthly Obligations",
    applicability: "all",
    capture: true,
    mandatoryForRecommendation: true,
    displayOrder: 50,
    captureStepId: "existingEmi",
    seedReason: "Current COMPASS EMI capture. FOIR input; not automatically a Match % criterion.",
  },
  {
    fieldId: "assessment:cibil.kind",
    label: "Expected CIBIL / Not Known",
    applicability: "all",
    capture: true,
    mandatoryForRecommendation: true,
    displayOrder: 60,
    captureStepId: "approxCibilScore",
    idcKeys: ["approxCibilScore"],
    seedReason: "Current COMPASS CIBIL capture. Not Known is valid. Exact score is not fabricated.",
  },
  {
    fieldId: "assessment:incomeAndObligations.requestedTenureMonths",
    label: "Requested Tenure",
    applicability: "all",
    capture: true,
    mandatoryForRecommendation: true,
    displayOrder: 70,
    captureStepId: null,
    seedReason:
      "Existing FOIR proposed-EMI calculation already requires requested tenure. Not a new invented question family. COMPASS has no tenure step today; C1 Assessment captures it until Product Owner changes this row.",
  },
  {
    fieldId: "assessment:borrower.journeyCity",
    label: "City",
    applicability: "all",
    capture: true,
    mandatoryForRecommendation: false,
    displayOrder: 80,
    captureStepId: "city",
    idcKeys: ["city"],
    seedReason: "Current COMPASS city capture. Not a Home Loan recommendation gate.",
  },
  {
    fieldId: "assessment:property.constructionStatus",
    label: "Property Type / Construction",
    applicability: "all",
    capture: true,
    mandatoryForRecommendation: false,
    displayOrder: 90,
    captureStepId: "constructionStatus",
    idcKeys: ["constructionStatus"],
    seedReason: "Governed construction status. Legacy propertyType stays in IDC.",
  },
  {
    fieldId: "assessment:property.propertyCategory",
    label: "Property Category",
    applicability: "all",
    capture: true,
    mandatoryForRecommendation: true,
    displayOrder: 88,
    captureStepId: "propertyCategory",
    idcKeys: ["propertyCategory"],
    seedReason: "Governed property category for published programme eligibility.",
  },
];

const HLBT_EXTRA: ProductJourneyFieldRow[] = [
  {
    fieldId: "assessment:balanceTransfer.outstandingPrincipal",
    label: "Outstanding Loan Amount",
    applicability: "all",
    capture: true,
    mandatoryForRecommendation: true,
    displayOrder: 35,
    captureStepId: "outstandingLoanAmount",
    idcKeys: ["outstandingLoanAmountLabel"],
    seedReason: "Balance transfer requirement. Customer wording is Outstanding Loan Amount.",
  },
  {
    fieldId: "assessment:balanceTransfer.existingLenderInstitution",
    label: "Who is your current lender?",
    applicability: "all",
    capture: true,
    mandatoryForRecommendation: true,
    displayOrder: 34,
    captureStepId: "currentLender",
    idcKeys: ["currentLendingInstitution"],
    seedReason: "Enterprise Lender Directory id. Not limited to published HLBT programmes.",
  },
];

const HLBT_REPAYMENT: ProductJourneyFieldRow[] = [
  {
    fieldId: "assessment:balanceTransfer.repaymentTrack",
    label: "Have you repaid this home loan on time?",
    applicability: "all",
    capture: true,
    mandatoryForRecommendation: true,
    displayOrder: 36,
    captureStepId: "repaymentTrack",
    idcKeys: ["repaymentTrack"],
    seedReason: "Existing repaymentTrack fact. Compared with the programme repayment policy. No lender rule is hardcoded.",
  },
  {
    fieldId: "assessment:balanceTransfer.delayedEmiCount",
    label: "How many EMIs were delayed?",
    applicability: "all",
    capture: true,
    mandatoryForRecommendation: false,
    displayOrder: 37,
    captureStepId: "delayedEmiCount",
    idcKeys: ["delayedEmiCount"],
    seedReason: "Existing delayedEmiCount fact. Asked only when repayment was not on time.",
  },
];

function cloneJourneyRow(row: ProductJourneyFieldRow): ProductJourneyFieldRow {
  return { ...row, idcKeys: row.idcKeys ? [...row.idcKeys] : undefined };
}

/** Home Loan rows stay unchanged. HLBT clones them and changes only its own income, obligations, and balance-transfer questions. */
function homeLoanBalanceTransferCapture(): ProductJourneyFieldRow[] {
  const rows = HL_CAPTURE.map(cloneJourneyRow);
  const income = rows.find((row) => row.fieldId === "assessment:incomeAndObligations.monthlyIncome");
  if (income) {
    income.label = "What is your monthly salary income?";
    income.seedReason = "HLBT salaried salary income. The Home Loan journey keeps its own income wording.";
  }
  const turnover = rows.find((row) => row.idcKeys?.includes("annualTurnoverLabel"));
  if (turnover) {
    turnover.label = "What is your annual business turnover?";
    turnover.captureStepId = "annualTurnover";
    turnover.mandatoryForRecommendation = true;
    turnover.seedReason =
      "HLBT self-employed annual business turnover. Stored as turnover, not profit or taxable income, and not used as salaried FOIR income.";
  }
  const obligations = rows.find((row) => row.fieldId === "assessment:incomeAndObligations.existingMonthlyObligations");
  if (obligations) {
    obligations.label = "Other monthly EMIs";
    obligations.seedReason = "Other financial obligations. Excludes the EMI of the home loan being transferred.";
  }
  const requested = rows.find((row) => row.fieldId === "assessment:loanRequirement.requestedAmount");
  if (requested) {
    requested.capture = false;
    requested.captureStepId = null;
    requested.mandatoryForRecommendation = false;
    requested.seedReason =
      "HLBT uses Outstanding Loan Amount as the balance-transfer requirement. The Home Loan requested-amount question stays on Home Loan only.";
  }
  return [...rows, ...HLBT_EXTRA.map(cloneJourneyRow), ...HLBT_REPAYMENT.map(cloneJourneyRow)].sort(
    (a, b) => a.displayOrder - b.displayOrder,
  );
}

export const PRODUCT_JOURNEY_BOOTSTRAP: Record<string, ProductJourneyFieldRow[]> = {
  HOME_LOAN: HL_CAPTURE,
  HOME_LOAN_BT: homeLoanBalanceTransferCapture(),
};

export function bootstrapProductJourneyFields(productCode: string | null | undefined): ProductJourneyFieldRow[] {
  const code = (productCode ?? "").trim().toUpperCase().replace(/[\s-]+/g, "_");
  if (code === "HOME_LOAN_BT" || code === "HOME_LOAN_BALANCE_TRANSFER") {
    return PRODUCT_JOURNEY_BOOTSTRAP.HOME_LOAN_BT.map((row) => ({ ...row }));
  }
  if (code === "HOME_LOAN" || code === "HL") {
    return PRODUCT_JOURNEY_BOOTSTRAP.HOME_LOAN.map((row) => ({ ...row }));
  }
  return [];
}
