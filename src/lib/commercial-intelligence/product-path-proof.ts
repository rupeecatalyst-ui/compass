import assert from "node:assert/strict";
import { emptyFoundationFacts, knownFact, missingFact, type FoundationCustomerFacts } from "@/lib/lender-policy-evaluation/facts";
import { approvedScoringRows } from "@/lib/commercial-intelligence/scoring-configuration";
import { assessLap } from "@/lib/lap-assessment/calculate";
import { assessUnsecuredBusinessLoan } from "@/lib/unsecured-business-loan-assessment/calculate";
import type { StructuredProgrammePayload } from "@/types/product-programme-operations";

function programme(patch: Partial<StructuredProgrammePayload>): StructuredProgrammePayload {
  return {
    lenderId: "technical-fixture-lender",
    productCode: "BUSINESS_LOAN_UNSECURED",
    code: "TECHNICAL-FIXTURE",
    label: "Technical fixture programme",
    applicantTypes: [],
    employmentTypes: ["self-employed-business"],
    employmentFamily: "self_employed",
    legalConstitutions: ["individual"],
    residencyEligibility: ["resident"],
    customerSegments: [],
    propertyTypes: [],
    propertyCategories: ["residential"],
    constructionStatuses: ["ready"],
    transactionTypes: ["fresh"],
    geographyStates: ["MH"],
    geographyCities: [],
    minCibil: 700,
    maxCibil: null,
    minAge: 21,
    maxAge: 65,
    incomeAssessmentMethods: ["business"],
    minTenureMonths: 12,
    maxTenureMonths: 180,
    minLoanAmountExact: "500000.00",
    maxLoanAmountExact: "50000000.00",
    minIncomeExact: "50000.00",
    maxIncomeExact: null,
    processingFeeAmountExact: null,
    minRoiExact: "14.00",
    maxRoiExact: null,
    processingFeePctExact: null,
    minLtvExact: null,
    maxLtvExact: "70.00",
    minFoirExact: null,
    maxFoirExact: null,
    minDbrExact: null,
    maxDbrExact: "50.00",
    spreadExact: null,
    rateType: "floating",
    benchmarkCode: "repo",
    processingFeeLabel: null,
    concessions: [],
    deviationCategories: [],
    policyVersionId: "technical-fixture-policy",
    creditRiskPolicyRef: null,
    requiredDocumentTypeIds: [],
    requiredDocuments: [],
    averageTatDays: null,
    effectiveFrom: "2026-01-01",
    reviewAt: "2027-01-01",
    effectiveUntil: null,
    notes: "Technical fixture. Not a lender policy.",
    remarks: null,
    additionalEligibilityFilters: null,
    ...patch,
  };
}

function businessFacts(patch: Partial<FoundationCustomerFacts> = {}): FoundationCustomerFacts {
  return {
    ...emptyFoundationFacts(),
    employmentType: knownFact("self-employed-business"),
    legalConstitution: knownFact("individual"),
    residency: knownFact("resident"),
    geographyState: knownFact("MH"),
    geographyCity: knownFact("Mumbai"),
    ageYears: knownFact(40),
    cibilScore: knownFact(760),
    transactionType: knownFact("fresh"),
    requestedAmount: knownFact("2000000.00"),
    monthlyIncome: knownFact("200000.00"),
    existingMonthlyObligations: knownFact("20000.00"),
    propertyValue: knownFact("10000000.00"),
    propertyCategory: knownFact("residential"),
    constructionStatus: knownFact("ready"),
    repaymentHistory: knownFact("all_on_time"),
    natureOfBusiness: knownFact("trader"),
    businessVintageMonths: knownFact(36),
    annualTurnover: knownFact("5000000.00"),
    ...patch,
  };
}

const completeBusiness = assessUnsecuredBusinessLoan({
  programme: programme({ minRoiExact: "16.00" }),
  facts: businessFacts(),
  cibilBand: "band_750_plus",
  scoringRows: approvedScoringRows("BUSINESS_LOAN_UNSECURED", "unsecured"),
});
assert.equal(completeBusiness.scoped, true);
if (completeBusiness.scoped) {
  assert.equal(completeBusiness.financialAssessment, "assessed");
  assert.equal(completeBusiness.matchPercent, "95.000000");
}

const missingBusinessIncome = assessUnsecuredBusinessLoan({
  programme: programme({}),
  facts: businessFacts({ monthlyIncome: missingFact() }),
  cibilBand: "band_750_plus",
  scoringRows: approvedScoringRows("BUSINESS_LOAN_UNSECURED", "unsecured"),
});
assert.equal(missingBusinessIncome.scoped, true);
if (missingBusinessIncome.scoped) {
  assert.equal(missingBusinessIncome.financialAssessment, "pending_methodology");
  assert.equal(missingBusinessIncome.matchPercent, null);
}

const negativeBusinessIncome = assessUnsecuredBusinessLoan({
  programme: programme({}),
  facts: businessFacts({ monthlyIncome: knownFact("-1.00") }),
  cibilBand: "band_750_plus",
  scoringRows: approvedScoringRows("BUSINESS_LOAN_UNSECURED", "unsecured"),
});
assert.equal(negativeBusinessIncome.scoped, true);
if (negativeBusinessIncome.scoped) {
  assert.equal(negativeBusinessIncome.commercialScore.status, "fails_mandatory");
  assert.equal(negativeBusinessIncome.matchPercent, null);
}

const completeLap = assessLap({
  programme: programme({
    productCode: "LAP",
    code: "TECHNICAL-FIXTURE-LAP",
    minRoiExact: "8.50",
    minLoanAmountExact: "2500000.00",
    maxLoanAmountExact: "100000000.00",
  }),
  facts: businessFacts({ requestedAmount: knownFact("5000000.00") }),
  cibilBand: "band_750_plus",
  scoringRows: approvedScoringRows("LAP", "secured"),
});
assert.equal(completeLap.scoped, true);
if (completeLap.scoped) {
  assert.equal(completeLap.outcome, "fully_assessed_eligible");
  assert.equal(completeLap.matchPercent, "100.000000");
  assert.equal(completeLap.commercialScore.status, "complete");
}

const lapWithoutPolicy = assessLap({
  programme: programme({
    productCode: "LAP",
    code: "TECHNICAL-FIXTURE-LAP-INCOMPLETE",
    minRoiExact: "8.50",
    minIncomeExact: null,
    maxDbrExact: null,
    minLoanAmountExact: "2500000.00",
    maxLoanAmountExact: "100000000.00",
  }),
  facts: businessFacts({ requestedAmount: knownFact("5000000.00") }),
  cibilBand: "band_750_plus",
});
assert.equal(lapWithoutPolicy.scoped, true);
if (lapWithoutPolicy.scoped) assert.equal(lapWithoutPolicy.matchPercent, null);

console.log("PRODUCT_PATH_FINANCIAL: PASS");
