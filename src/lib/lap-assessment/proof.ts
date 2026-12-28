import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { approvedCommercialScoringContract } from "@/lib/commercial-intelligence/scoring-configuration";
import { CANONICAL_PRODUCT_MASTER_SEED } from "@/constants/enterprise-product-master/canonical-catalog";
import { categoryFromMinimumRoi } from "@/lib/lender-category-gate/category";
import { evaluateFoundationProgramme } from "@/lib/lender-policy-evaluation/evaluate";
import {
  emptyFoundationFacts,
  explicitlyUnknownFact,
  knownFact,
  missingFact,
  notApplicableFact,
  type FoundationCustomerFacts,
} from "@/lib/lender-policy-evaluation/facts";
import { REGISTERED_POLICIES, resolvePredicateConsumer } from "@/lib/lender-policy-evaluation/policy-registry";
import { evaluateProgrammeCompleteness } from "@/lib/product-programme-operations/completeness";
import { assertPublishedNotOverwritten } from "@/lib/product-programme-operations/versioning";
import { scoreProgrammes } from "@/lib/product-recommendation/score";
import { validateWeightPublish } from "@/lib/product-recommendation/weights";
import type { StructuredProgrammePayload } from "@/types/product-programme-operations";
import {
  LAP_PUBLIC_DISCOVERY,
  LAP_ROI_CATEGORY_LIMITS,
  LAP_UNRESOLVED_SCORE_CONVERSIONS,
  assessLap,
  lapLocalRuleSet,
  lapPendingScoreRegistry,
  lapScoreWeights,
  projectLapRecommendations,
  type LapAssessment,
} from "@/lib/lap-assessment";

function payload(patch: Partial<StructuredProgrammePayload> = {}): StructuredProgrammePayload {
  return {
    lenderId: "lender-lap",
    productCode: "LAP",
    code: "LAP-1",
    label: "Loan Against Property",
    applicantTypes: [],
    employmentTypes: ["self-employed-business"],
    employmentFamily: "self_employed",
    legalConstitutions: ["individual"],
    residencyEligibility: ["resident"],
    customerSegments: [],
    propertyTypes: ["residential"],
    propertyCategories: ["residential"],
    constructionStatuses: ["ready"],
    transactionTypes: [],
    geographyStates: ["MH"],
    geographyCities: ["Pune"],
    minCibil: 700,
    maxCibil: null,
    minAge: 21,
    maxAge: 70,
    incomeAssessmentMethods: ["turnover"],
    minTenureMonths: 12,
    maxTenureMonths: 180,
    minLoanAmountExact: "2500000.00",
    maxLoanAmountExact: "50000000.00",
    minIncomeExact: "1000000.00",
    maxIncomeExact: null,
    processingFeeAmountExact: null,
    minRoiExact: "8.50",
    maxRoiExact: null,
    processingFeePctExact: null,
    minLtvExact: null,
    maxLtvExact: "50.00",
    minFoirExact: null,
    maxFoirExact: null,
    minDbrExact: null,
    maxDbrExact: null,
    spreadExact: null,
    rateType: "floating",
    benchmarkCode: "repo",
    processingFeeLabel: null,
    concessions: [],
    deviationCategories: [],
    policyVersionId: "policy-lap",
    creditRiskPolicyRef: null,
    requiredDocumentTypeIds: ["pan"],
    requiredDocuments: [],
    averageTatDays: null,
    effectiveFrom: "2026-01-01",
    reviewAt: "2027-01-01",
    effectiveUntil: null,
    notes: null,
    remarks: null,
    additionalEligibilityFilters: null,
    ...patch,
  };
}

function facts(patch: Partial<FoundationCustomerFacts> = {}): FoundationCustomerFacts {
  return {
    ...emptyFoundationFacts(),
    employmentType: knownFact("self-employed-business"),
    legalConstitution: knownFact("individual"),
    residency: knownFact("resident"),
    geographyState: knownFact("MH"),
    geographyCity: knownFact("Pune"),
    ageYears: knownFact(42),
    cibilScore: knownFact(760),
    transactionType: knownFact("fresh"),
    requestedAmount: knownFact("8000000.00"),
    propertyValue: knownFact("20000000.00"),
    propertyCategory: knownFact("residential"),
    natureOfBusiness: knownFact("manufacturing"),
    businessVintageMonths: knownFact(84),
    annualTurnover: knownFact("12000000.00"),
    propertyOccupancy: knownFact("self_occupied"),
    existingMortgage: knownFact("yes"),
    outstandingPrincipal: knownFact("8000000.00"),
    existingLender: knownFact("Existing Bank"),
    requestedAdditionalFunding: knownFact("3000000.00"),
    repaymentHistory: knownFact("clean"),
    ...patch,
  };
}

function assessed(factPatch?: Partial<FoundationCustomerFacts>, programmePatch?: Partial<StructuredProgrammePayload>, firstTimeBorrower = false) {
  const result = assessLap({ programme: payload(programmePatch), facts: facts(factPatch), firstTimeBorrower });
  assert.equal(result.scoped, true);
  return result as LapAssessment;
}

const fresh = assessed();
assert.equal(fresh.outcome, "preliminary");
assert.equal(fresh.collateral.collateralCeiling, "10000000.00");
assert.equal(fresh.collateral.collateralSupportedFunding, "8000000.00");
assert.equal(fresh.collateral.tentativeEligibleOffer, null);
assert.equal(fresh.funding.tentativeEligibleOffer, null);
assert.equal(fresh.collateral.financialAssessment, "pending_methodology");
assert.equal(fresh.matchPercent, null);
assert.equal(fresh.collateral.additionalFundingCapacity, null);

const freshIgnoresOutstanding = assessed({
  requestedAmount: knownFact("15000000.00"),
  outstandingPrincipal: knownFact("8000000.00"),
});
assert.equal(freshIgnoresOutstanding.collateral.collateralSupportedFunding, "10000000.00");
assert.notEqual(freshIgnoresOutstanding.collateral.collateralSupportedFunding, "2000000.00");

const balanceTransfer = assessed({ transactionType: knownFact("balance_transfer") });
assert.equal(balanceTransfer.collateral.requestedTotalFunding, "8000000.00");
assert.equal(balanceTransfer.collateral.collateralSupportedFunding, "8000000.00");
assert.equal(balanceTransfer.collateral.additionalFundingCapacity, "0.00");
assert.equal(balanceTransfer.collateral.collateralCoversOutstanding, true);
assert.equal(balanceTransfer.collateral.tentativeEligibleOffer, null);
assert.equal(balanceTransfer.outcome, "preliminary");

const topUp = assessed({ transactionType: knownFact("balance_transfer_top_up") });
assert.equal(topUp.collateral.requestedTotalFunding, "11000000.00");
assert.equal(topUp.collateral.collateralSupportedFunding, "10000000.00");
assert.equal(topUp.collateral.additionalFundingCapacity, "2000000.00");
assert.equal(topUp.collateral.collateralCoversOutstanding, true);
assert.equal(topUp.collateral.tentativeEligibleOffer, null);
assert.notEqual(topUp.collateral.additionalFundingCapacity, "0.00");

const insufficient = assessed({
  transactionType: knownFact("balance_transfer"),
  outstandingPrincipal: knownFact("12000000.00"),
});
assert.equal(insufficient.outcome, "failed_mandatory");
assert.equal(insufficient.collateral.collateralCoversOutstanding, false);
assert.equal(insufficient.policies.find((row) => row.id === "takeover")?.reason, "INSUFFICIENT_TAKEOVER_FUNDING");
assert.equal(insufficient.collateral.tentativeEligibleOffer, null);
assert.equal(insufficient.collateral.collateralSupportedFunding, null);

const commercial = assessed({ propertyCategory: knownFact("commercial") });
assert.equal(commercial.outcome, "failed_mandatory");
const commercialProgramme = assessed(
  { propertyCategory: knownFact("commercial") },
  { propertyCategories: ["residential", "commercial"], code: "LAP-COMM" },
);
assert.notEqual(commercialProgramme.outcome, "failed_mandatory");
assert.equal(assessed().policies.find((row) => row.id === "tenure")?.reason, "APPLICABLE_MAX_180");
assert.equal(commercialProgramme.policies.find((row) => row.id === "tenure")?.reason, "APPLICABLE_MAX_120");
const shorterCommercial = assessed(
  { propertyCategory: knownFact("commercial") },
  { propertyCategories: ["residential", "commercial"], maxTenureMonths: 96, code: "LAP-SHORT" },
);
assert.equal(shorterCommercial.policies.find((row) => row.id === "tenure")?.reason, "APPLICABLE_MAX_96");
const lowerLtv = assessed({}, { maxLtvExact: "40.00", code: "LAP-40" });
assert.equal(lowerLtv.collateral.collateralCeiling, "8000000.00");
assert.notEqual(lowerLtv.collateral.collateralCeiling, fresh.collateral.collateralCeiling);

const missingValue = assessed({ propertyValue: missingFact() });
assert.equal(missingValue.outcome, "preliminary");
assert.equal(missingValue.collateral.collateralCeiling, null);
assert.equal(missingValue.collateral.tentativeEligibleOffer, null);

const missingOutstanding = assessed({
  transactionType: knownFact("balance_transfer"),
  outstandingPrincipal: missingFact(),
});
assert.equal(missingOutstanding.outcome, "preliminary");
assert.equal(missingOutstanding.collateral.collateralCeiling, "10000000.00");
assert.equal(missingOutstanding.collateral.collateralCoversOutstanding, null);
assert.equal(missingOutstanding.collateral.tentativeEligibleOffer, null);

const pendingFinancial = assessed({ annualTurnover: missingFact() });
assert.equal(pendingFinancial.collateral.financialAssessment, "pending_inputs");
assert.equal(pendingFinancial.collateral.collateralCeiling, "10000000.00");
assert.equal(pendingFinancial.collateral.tentativeEligibleOffer, null);
assert.equal(pendingFinancial.outcome, "preliminary");
const otherTurnover = assessed({ annualTurnover: knownFact("50000000.00") });
assert.equal(otherTurnover.collateral.collateralCeiling, fresh.collateral.collateralCeiling);
assert.equal(otherTurnover.collateral.collateralSupportedFunding, fresh.collateral.collateralSupportedFunding);

const aboveMaximum = assessed({ requestedAmount: knownFact("60000000.00") });
assert.equal(aboveMaximum.outcome, "preliminary");
assert.notEqual(aboveMaximum.outcome, "failed_mandatory");
assert.equal(aboveMaximum.funding.excludedByProgrammeMaximum, false);
assert.equal(aboveMaximum.funding.requestedExceedsProgrammeMaximum, true);
assert.equal(aboveMaximum.collateral.collateralSupportedFunding, "10000000.00");
assert.equal(aboveMaximum.collateral.tentativeEligibleOffer, null);

const unknownCibil = assessed({ cibilScore: explicitlyUnknownFact() });
assert.equal(unknownCibil.outcome, "failed_mandatory");
assert.equal(unknownCibil.policies.find((row) => row.id === "cibil")?.reason, "EXPLICITLY_UNKNOWN");
assert.deepEqual(unknownCibil.cibilAllowance, { status: "allowed", categories: ["A"] });
assert.equal(unknownCibil.collateral.tentativeEligibleOffer, null);

const missingCibil = assessed({ cibilScore: missingFact() });
assert.equal(missingCibil.outcome, "unverified_mandatory");
assert.equal(missingCibil.cibilAllowance.status, "unverified");
assert.equal(missingCibil.collateral.tentativeEligibleOffer, null);

const firstTime = assessed({ repaymentHistory: notApplicableFact() }, {}, true);
assert.equal(firstTime.firstTimeBorrower, true);
assert.equal(firstTime.scoreWeights.selected["lap:cibil"], 40);
assert.equal(firstTime.scoreWeights.selected["lap:repaymentHistory"], 0);
assert.equal(firstTime.scoreWeights.selected["lap:ltv"], 20);
assert.equal(firstTime.scoreWeights.selected["lap:financialAssessment"], 20);
assert.equal(firstTime.scoreWeights.total, 100);
assert.equal(firstTime.matchPercent, null);
const lapContract = approvedCommercialScoringContract("LAP", "secured")!;
const repeat = lapScoreWeights({ firstTimeBorrower: false, cibilAvailable: true, contract: lapContract });
const missingScore = lapScoreWeights({ firstTimeBorrower: false, cibilAvailable: false, contract: lapContract });
assert.deepEqual(repeat, missingScore);
assert.equal(repeat.selected["lap:roi"], 20);
assert.equal(repeat.selected["lap:cibil"], 15);
assert.equal(repeat.selected["lap:repaymentHistory"], 25);
assert.equal(assessed({ repaymentHistory: missingFact() }, {}, true).firstTimeBorrower, false);

const invalidLtv = assessed({}, { maxLtvExact: null });
assert.equal(invalidLtv.outcome, "configuration_invalid");
assert.equal(invalidLtv.collateral.collateralCeiling, null);
assert.equal(invalidLtv.collateral.tentativeEligibleOffer, null);

const salaried = assessLap({
  programme: payload({ employmentTypes: ["salaried", "self-employed-business"] }),
  facts: facts({ employmentType: knownFact("salaried") }),
});
assert.equal(salaried.scoped, false);
if (!salaried.scoped) assert.equal(salaried.reason, "OUTSIDE_PUBLIC_BORROWER_SCOPE");

const belowDiscovery = assessed({ requestedAmount: knownFact("999999.00") });
assert.equal(belowDiscovery.outcome, "outside_public_discovery_range");
assert.equal(belowDiscovery.collateral.tentativeEligibleOffer, null);
const custom = assessed({ requestedAmount: knownFact("5000000.00") });
assert.equal(custom.collateral.collateralSupportedFunding, "5000000.00");
assert.equal(custom.funding.discoveryRange?.max, LAP_PUBLIC_DISCOVERY.max);

assert.equal(categoryFromMinimumRoi("9", LAP_ROI_CATEGORY_LIMITS), "A");
assert.equal(categoryFromMinimumRoi("9.01", LAP_ROI_CATEGORY_LIMITS), "B");
assert.equal(categoryFromMinimumRoi("11", LAP_ROI_CATEGORY_LIMITS), "B");
assert.equal(categoryFromMinimumRoi("11.01", LAP_ROI_CATEGORY_LIMITS), "C");

const lowA = assessed({ cibilScore: knownFact(680) }, { minCibil: 650, minRoiExact: "8.50", code: "LAP-A" });
const lowC = assessed({ cibilScore: knownFact(680) }, { minCibil: 650, minRoiExact: "12.00", code: "LAP-C" });
assert.equal(lowA.categoryGate, "excluded");
assert.equal(lowC.categoryGate, "included");
const ranked = projectLapRecommendations([
  { assessment: assessed({}, { minRoiExact: "10.50", code: "LAP-B" }), lenderName: "Zeta Bank" },
  { assessment: assessed({}, { minRoiExact: "8.25", code: "LAP-A2" }), lenderName: "Zeta Bank" },
  { assessment: assessed({}, { minRoiExact: "8.25", code: "LAP-A1" }), lenderName: "Alpha Bank" },
  { assessment: insufficient, lenderName: "Hidden Bank" },
  { assessment: lowA, lenderName: "Hidden Category" },
]);
assert.deepEqual(ranked.map((row) => row.programmeId), ["LAP-A1", "LAP-A2", "LAP-B"]);
assert.equal(ranked.every((row) => row.assessmentState === "preliminary" && row.tentativeEligibleOffer == null), true);
assert.equal(ranked[0]?.collateralCeiling, "10000000.00");

const scored = scoreProgrammes({
  ruleSet: lapLocalRuleSet({ firstTimeBorrower: false, cibilAvailable: true }),
  registry: lapPendingScoreRegistry(),
  programmes: [{ programmeId: fresh.programmeId, context: {} }],
});
assert.equal(scored.ok, false);
if (!scored.ok) assert.equal(scored.code, "SCORING_CONTRACT_PENDING");
assert.equal(validateWeightPublish({ "derived:ltvPercent": 100 }), null);
assert.equal(LAP_UNRESOLVED_SCORE_CONVERSIONS.length, 5);

for (const id of ["ltv", "natureOfBusiness", "businessVintageMonths", "annualTurnover", "propertyOccupancy", "existingMortgage", "outstandingPrincipal", "existingLender"]) {
  assert.ok(REGISTERED_POLICIES.some((row) => row.id === id), id);
}
assert.equal(resolvePredicateConsumer({ kind: "predicate", id: "p", fieldId: "propertyOccupancy", operator: "EQUALS", value: "self_occupied" }).ok, true);
const lenderFilter = assessed({}, {
  additionalEligibilityFilters: {
    version: 1,
    root: {
      kind: "group",
      id: "g",
      combinator: "AND",
      children: [{ kind: "predicate", id: "p", fieldId: "existingLender", operator: "EQUALS", value: "Other Bank" }],
    },
  },
});
assert.equal(lenderFilter.outcome, "failed_mandatory");

const catalogLap = CANONICAL_PRODUCT_MASTER_SEED.find((row) => row.code === "LAP");
assert.equal(catalogLap?.maxRequestedAmountRupees, 25_00_00_000);
assert.equal(catalogLap?.customerSegment.includes("salaried"), true);
assert.equal(String(catalogLap?.maxRequestedAmountRupees), LAP_PUBLIC_DISCOVERY.max.replace(".00", ""));
assert.equal(String(catalogLap?.minRequestedAmountRupees), LAP_PUBLIC_DISCOVERY.min.replace(".00", ""));

const complete = evaluateProgrammeCompleteness(payload());
assert.equal(complete.complete, true, complete.errors.map((error) => `${error.field}:${error.message}`).join("; "));
const missingPolicy = evaluateProgrammeCompleteness(payload({ maxLtvExact: null }));
assert.equal(missingPolicy.complete, false);
const vintagePublished = evaluateProgrammeCompleteness(payload({
  additionalEligibilityFilters: {
    version: 1,
    root: {
      kind: "group",
      id: "g",
      combinator: "AND",
      children: [{ kind: "predicate", id: "p", fieldId: "businessVintageMonths", operator: "GREATER_THAN_OR_EQUAL", value: 36 }],
    },
  },
}));
assert.equal(vintagePublished.errors.some((error) => error.message.startsWith("UNKNOWN_POLICY_FIELD")), false);
assert.throws(
  () => assertPublishedNotOverwritten({
    publicationState: "published",
    isLivePublished: true,
    id: "published-lap",
    status: "active",
    lifecycleStatus: "active",
    isDeleted: false,
  }, false),
  /published/i,
);

const foundationPending = evaluateFoundationProgramme({ programme: payload(), facts: facts() });
assert.equal(foundationPending.scoped, true);
if (foundationPending.scoped) {
  assert.equal(foundationPending.policies.find((row) => row.id === "ltv")?.reason, "ltv");
  assert.equal(foundationPending.funding.tentativeEligibleOffer, null);
}

const calculateSource = readFileSync(resolve("src/lib/lap-assessment/calculate.ts"), "utf8");
const scoringSource = readFileSync(resolve("src/lib/lap-assessment/scoring.ts"), "utf8");
for (const source of [calculateSource, scoringSource]) {
  assert.equal(source.includes("rbi-ltv"), false);
  assert.equal(source.includes("home-loan-v1-scoring-contracts"), false);
  assert.equal(source.includes("cibil-category"), false);
  assert.equal(source.includes("prisma"), false);
  assert.equal(source.includes("ebitda"), false);
}
assert.equal(calculateSource.includes("salaried"), false);
assert.equal(calculateSource.includes("PERSONAL_LOAN"), false);
const engineSource = readFileSync(resolve("src/lib/home-loan-recommendation/engine.ts"), "utf8");
assert.equal(engineSource.includes("lap-assessment"), false);

console.log("LAP_CALCULATOR: PASS");
