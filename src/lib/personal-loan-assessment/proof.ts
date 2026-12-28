import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { approvedCommercialScoringContract, approvedScoringRows } from "@/lib/commercial-intelligence/scoring-configuration";
import { orderCustomerRecommendations } from "@/lib/customer-recommendation-order/order";
import { categoryFromMinimumRoi } from "@/lib/lender-category-gate/category";
import { evaluateFoundationProgramme } from "@/lib/lender-policy-evaluation/evaluate";
import { emptyFoundationFacts, explicitlyUnknownFact, knownFact, missingFact, notApplicableFact, type FoundationCustomerFacts } from "@/lib/lender-policy-evaluation/facts";
import { compareMoney } from "@/lib/lender-policy-evaluation/funding";
import { REGISTERED_POLICIES, resolvePredicateConsumer } from "@/lib/lender-policy-evaluation/policy-registry";
import { principalFromEmi } from "@/lib/home-loan-recommendation/tenure";
import { principalFromMonthlyEmi } from "@/lib/published-programme-funding/reducing-balance";
import { evaluateProgrammeCompleteness } from "@/lib/product-programme-operations/completeness";
import { assertPublishedNotOverwritten } from "@/lib/product-programme-operations/versioning";
import { CANONICAL_RECOMMENDATION_FIELD_PROJECTION, resolveProjectedField } from "@/lib/product-recommendation/field-projection";
import { scoreProgrammes } from "@/lib/product-recommendation/score";
import { validateWeightPublish } from "@/lib/product-recommendation/weights";
import type { StructuredProgrammePayload } from "@/types/product-programme-operations";
import {
  PERSONAL_LOAN_PUBLIC_DISCOVERY,
  PERSONAL_LOAN_ROI_CATEGORY_LIMITS,
  PERSONAL_LOAN_UNRESOLVED_SCORE_CONVERSIONS,
  assessPersonalLoan,
  personalLoanLocalRuleSet,
  personalLoanPendingScoreRegistry,
  personalLoanScoreWeights,
  projectPersonalLoanRecommendations,
  type PersonalLoanAssessment,
} from "@/lib/personal-loan-assessment";

function payload(patch: Partial<StructuredProgrammePayload> = {}): StructuredProgrammePayload {
  return {
    lenderId: "lender-pl",
    productCode: "PERSONAL_LOAN",
    code: "PL-1",
    label: "Personal Loan",
    applicantTypes: [],
    employmentTypes: ["salaried"],
    employmentFamily: "salaried",
    legalConstitutions: ["individual"],
    residencyEligibility: ["resident"],
    customerSegments: [],
    propertyTypes: ["not_applicable"],
    propertyCategories: [],
    constructionStatuses: [],
    transactionTypes: [],
    geographyStates: ["MH"],
    geographyCities: [],
    minCibil: 700,
    maxCibil: null,
    minAge: 21,
    maxAge: 60,
    incomeAssessmentMethods: ["salary"],
    minTenureMonths: 12,
    maxTenureMonths: 60,
    minLoanAmountExact: "100000.00",
    maxLoanAmountExact: "2000000.00",
    minIncomeExact: "25000.00",
    maxIncomeExact: null,
    processingFeeAmountExact: null,
    minRoiExact: "12.00",
    maxRoiExact: null,
    processingFeePctExact: null,
    minLtvExact: null,
    maxLtvExact: null,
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
    policyVersionId: "policy-pl",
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
    employmentType: knownFact("salaried"),
    legalConstitution: knownFact("individual"),
    residency: knownFact("resident"),
    geographyState: knownFact("MH"),
    geographyCity: knownFact("Pune"),
    ageYears: knownFact(35),
    cibilScore: knownFact(760),
    requestedAmount: knownFact("500000.00"),
    monthlyIncome: knownFact("100000.00"),
    existingMonthlyObligations: knownFact("10000.00"),
    organisationClassification: knownFact("private"),
    totalWorkExperienceMonths: knownFact(84),
    currentOrganisationExperienceMonths: knownFact(36),
    repaymentHistory: knownFact("clean"),
    ...patch,
  };
}

function assessed(factPatch?: Partial<FoundationCustomerFacts>, programmePatch?: Partial<StructuredProgrammePayload>, firstTimeBorrower = false) {
  const result = assessPersonalLoan({
    programme: payload(programmePatch),
    facts: facts(factPatch),
    firstTimeBorrower,
    scoringRows: approvedScoringRows("PERSONAL_LOAN", "unsecured"),
  });
  assert.equal(result.scoped, true);
  return result as PersonalLoanAssessment;
}

const equivalent = principalFromMonthlyEmi({ monthlyEmi: "40000.00", annualRoiPercent: "12", tenureMonths: 60 });
assert.equal(equivalent, `${principalFromEmi({ monthlyEmiRupees: 40000, annualRoiPercent: 12, tenureMonths: 60 })}.00`);

const eligible = assessed();
assert.equal(eligible.outcome, "fully_assessed_eligible");
assert.equal(eligible.financial.dbrAllowance, "50000.00");
assert.equal(eligible.financial.availableMonthlyEmi, "40000.00");
assert.equal(eligible.financial.publishedRoiPercent, "12.00");
assert.equal(eligible.funding.tentativeEligibleOffer, "500000.00");
assert.equal(eligible.matchPercent, null);
assert.equal(compareMoney(eligible.financial.incomeSupportedFunding ?? "0", "500000.00"), 1);
assert.equal(eligible.policies.find((row) => row.id === "dbr")?.verdict, "pass");

const aboveDbr = assessed({ existingMonthlyObligations: knownFact("60000.00") });
assert.equal(aboveDbr.outcome, "failed_mandatory");
assert.equal(aboveDbr.policies.find((row) => row.id === "dbr")?.reason, "DBR_ABOVE_POLICY");
assert.equal(aboveDbr.financial.dbrAllowance, "50000.00");
assert.equal(aboveDbr.funding.tentativeEligibleOffer, null);

const zeroObligations = assessed({ existingMonthlyObligations: knownFact("0.00") });
assert.equal(zeroObligations.outcome, "fully_assessed_eligible");
assert.equal(zeroObligations.financial.dbrAllowance, "50000.00");
assert.equal(zeroObligations.financial.availableMonthlyEmi, "50000.00");

const missingObligations = assessed({ existingMonthlyObligations: missingFact() });
assert.equal(missingObligations.outcome, "preliminary");
assert.equal(missingObligations.policies.find((row) => row.id === "dbr")?.reason, "income");
assert.equal(missingObligations.funding.tentativeEligibleOffer, null);
assert.notEqual(missingObligations.outcome, "failed_mandatory");

const maturity = assessed({ ageYears: knownFact(64) }, { minTenureMonths: 24, maxTenureMonths: 60, maxAge: 65 });
assert.equal(maturity.outcome, "failed_mandatory");
assert.equal(maturity.policies.find((row) => row.id === "ageAtMaturity")?.reason, "AGE_AT_MATURITY");
assert.equal(maturity.funding.tentativeEligibleOffer, null);

const aboveMaximum = assessed({ requestedAmount: knownFact("3000000.00") }, { maxLoanAmountExact: "1500000.00", maxTenureMonths: 360, maxAge: 70 });
assert.equal(aboveMaximum.outcome, "fully_assessed_eligible");
assert.equal(aboveMaximum.funding.excludedByProgrammeMaximum, false);
assert.equal(aboveMaximum.funding.requestedExceedsProgrammeMaximum, true);
assert.equal(aboveMaximum.funding.tentativeEligibleOffer, "1500000.00");
assert.equal(aboveMaximum.funding.fundingShortfall, "1500000.00");
assert.equal(compareMoney(aboveMaximum.financial.incomeSupportedFunding ?? "0", "1500000.00"), 1);

const belowMinimum = assessed(
  { monthlyIncome: knownFact("25000.00"), existingMonthlyObligations: knownFact("0.00"), requestedAmount: knownFact("500000.00") },
  { maxDbrExact: "10.00", minRoiExact: "18.00", minTenureMonths: 12, maxTenureMonths: 12, minLoanAmountExact: "500000.00" },
);
assert.equal(belowMinimum.outcome, "failed_mandatory");
assert.equal(belowMinimum.policies.find((row) => row.id === "offerMinimum")?.reason, "OFFER_BELOW_PROGRAMME_MINIMUM");
assert.equal(belowMinimum.funding.tentativeEligibleOffer, null);

const unknownCibil = assessed({ cibilScore: explicitlyUnknownFact() });
assert.equal(unknownCibil.outcome, "failed_mandatory");
assert.equal(unknownCibil.policies.find((row) => row.id === "cibil")?.reason, "EXPLICITLY_UNKNOWN");
assert.equal(unknownCibil.funding.tentativeEligibleOffer, null);
assert.deepEqual(unknownCibil.cibilAllowance, { status: "allowed", categories: ["A"] });

const missingCibil = assessed({ cibilScore: missingFact() });
assert.equal(missingCibil.outcome, "unverified_mandatory");
assert.equal(missingCibil.cibilAllowance.status, "unverified");
assert.equal(missingCibil.funding.tentativeEligibleOffer, null);
assert.notEqual(missingCibil.outcome, "failed_mandatory");

const firstTime = assessed({ repaymentHistory: notApplicableFact() }, {}, true);
assert.equal(firstTime.firstTimeBorrower, true);
assert.equal(firstTime.outcome, "fully_assessed_eligible");
assert.equal(firstTime.scoreWeights.selected["personalLoan:cibil"], 40);
assert.equal(firstTime.scoreWeights.selected["personalLoan:repaymentHistory"], 0);
assert.equal(firstTime.scoreWeights.total, 100);
assert.equal(firstTime.matchPercent, "100.000000");

const plContract = approvedCommercialScoringContract("PERSONAL_LOAN", "unsecured")!;
const repeatWeights = personalLoanScoreWeights({ firstTimeBorrower: false, cibilAvailable: true, contract: plContract });
const missingCibilWeights = personalLoanScoreWeights({ firstTimeBorrower: false, cibilAvailable: false, contract: plContract });
assert.deepEqual(repeatWeights, missingCibilWeights);
assert.equal(repeatWeights.selected["personalLoan:roi"], 20);
assert.equal(repeatWeights.selected["personalLoan:incomeDbr"], 40);
assert.equal(repeatWeights.selected["personalLoan:cibil"], 15);
assert.equal(repeatWeights.selected["personalLoan:repaymentHistory"], 25);
assert.equal(repeatWeights.total, 100);
const unansweredIsNotFirstTime = assessed({ repaymentHistory: missingFact() }, {}, true);
assert.equal(unansweredIsNotFirstTime.firstTimeBorrower, false);
assert.equal(unansweredIsNotFirstTime.scoreWeights.selected["personalLoan:cibil"], 15);

const missingSalary = assessed({ monthlyIncome: missingFact() });
assert.equal(missingSalary.outcome, "preliminary");
assert.equal(missingSalary.funding.tentativeEligibleOffer, null);
assert.equal(missingSalary.financial.incomeSupportedFunding, null);

const invalidDbr = assessed({}, { maxDbrExact: null });
assert.equal(invalidDbr.outcome, "configuration_invalid");
assert.equal(invalidDbr.funding.tentativeEligibleOffer, null);
assert.equal(invalidDbr.financial.incomeSupportedFunding, null);
const invalidRoi = assessed({}, { minRoiExact: null });
assert.equal(invalidRoi.outcome, "configuration_invalid");
assert.equal(invalidRoi.policies.find((row) => row.id === "publishedPricing")?.reason, "MISSING_PUBLISHED_ROI");

const missingScoring = assessPersonalLoan({ programme: payload(), facts: facts(), scoringRows: [] });
assert.equal(missingScoring.scoped, true);
if (missingScoring.scoped) {
  assert.equal(missingScoring.outcome, "configuration_invalid");
  assert.equal(missingScoring.matchPercent, null);
  assert.notEqual(missingScoring.outcome, "failed_mandatory");
  assert.deepEqual(missingScoring.scoreWeights, personalLoanScoreWeights({
    firstTimeBorrower: false,
    cibilAvailable: true,
    contract: approvedCommercialScoringContract("PERSONAL_LOAN", "unsecured")!,
  }));
}

const outsideEmployment = assessPersonalLoan({
  programme: payload({ employmentTypes: ["salaried", "self-employed-business"] }),
  facts: facts({ employmentType: knownFact("self-employed-business") }),
});
assert.equal(outsideEmployment.scoped, false);
if (!outsideEmployment.scoped) assert.equal(outsideEmployment.reason, "OUTSIDE_PUBLIC_BORROWER_SCOPE");

const belowDiscovery = assessed({ requestedAmount: knownFact("50000.00") });
assert.equal(belowDiscovery.outcome, "outside_public_discovery_range");
assert.equal(belowDiscovery.funding.tentativeEligibleOffer, null);
const aboveDiscovery = assessed({ requestedAmount: knownFact("15000000.00") });
assert.equal(aboveDiscovery.outcome, "outside_public_discovery_range");
const belowApprovedMinimum = assessed({ requestedAmount: knownFact("250000.00") });
assert.equal(belowApprovedMinimum.outcome, "outside_public_discovery_range");
assert.equal(belowApprovedMinimum.funding.tentativeEligibleOffer, null);
const customAmount = assessed({ requestedAmount: knownFact("500000.00") });
assert.equal(customAmount.outcome, "fully_assessed_eligible");
assert.equal(customAmount.funding.tentativeEligibleOffer, "500000.00");
assert.equal(customAmount.funding.discoveryRange?.min, PERSONAL_LOAN_PUBLIC_DISCOVERY.min);
assert.equal(customAmount.funding.discoveryRange?.max, PERSONAL_LOAN_PUBLIC_DISCOVERY.max);

const withoutOrganisationFilter = assessed();
const differentOrganisation = assessed({ organisationClassification: knownFact("government") });
assert.equal(differentOrganisation.funding.tentativeEligibleOffer, withoutOrganisationFilter.funding.tentativeEligibleOffer);
assert.equal(differentOrganisation.consumed.organisationClassification, "known");
assert.equal(differentOrganisation.consumed.residenceClassification, "missing");
const capturedResidence = assessed({ residenceClassification: knownFact("rented") });
assert.equal(capturedResidence.consumed.residenceClassification, "known");
assert.equal(differentOrganisation.consumed.city, "known");
const organisationFail = assessed({}, {
  additionalEligibilityFilters: {
    version: 1,
    root: {
      kind: "group",
      id: "g",
      combinator: "AND",
      children: [{ kind: "predicate", id: "p", fieldId: "organisationClassification", operator: "EQUALS", value: "government" }],
    },
  },
});
assert.equal(organisationFail.outcome, "failed_mandatory");
const organisationMissing = assessed({ organisationClassification: missingFact() }, organisationFail.policies ? {
  additionalEligibilityFilters: {
    version: 1,
    root: {
      kind: "group",
      id: "g",
      combinator: "AND",
      children: [{ kind: "predicate", id: "p", fieldId: "organisationClassification", operator: "EQUALS", value: "government" }],
    },
  },
} : {});
assert.equal(organisationMissing.outcome, "unverified_mandatory");

assert.equal(categoryFromMinimumRoi("13", PERSONAL_LOAN_ROI_CATEGORY_LIMITS), "A");
assert.equal(categoryFromMinimumRoi("13.01", PERSONAL_LOAN_ROI_CATEGORY_LIMITS), "B");
assert.equal(categoryFromMinimumRoi("18", PERSONAL_LOAN_ROI_CATEGORY_LIMITS), "B");
assert.equal(categoryFromMinimumRoi("18.01", PERSONAL_LOAN_ROI_CATEGORY_LIMITS), "C");

const lowCibilA = assessed({ cibilScore: knownFact(680) }, { minCibil: 650, minRoiExact: "12.00", code: "PL-A" });
const lowCibilC = assessed({ cibilScore: knownFact(680) }, { minCibil: 650, minRoiExact: "19.00", code: "PL-C" });
assert.equal(lowCibilA.outcome, "fully_assessed_eligible");
assert.equal(lowCibilA.categoryGate, "excluded");
assert.equal(lowCibilC.categoryGate, "included");
const knownCibilAll = projectPersonalLoanRecommendations([
  { assessment: assessed({ cibilScore: knownFact(760) }, { minRoiExact: "18.50", code: "PL-B" }), lenderName: "Beta Bank" },
  { assessment: assessed({ cibilScore: knownFact(760) }, { minRoiExact: "12.50", code: "PL-A2" }), lenderName: "Zeta Bank" },
  { assessment: assessed({ cibilScore: knownFact(760) }, { minRoiExact: "12.50", code: "PL-A1" }), lenderName: "Alpha Bank" },
  { assessment: lowCibilA, lenderName: "Should Stay Hidden" },
]);
assert.deepEqual(knownCibilAll.map((row) => row.programmeId), ["PL-A1", "PL-A2", "PL-B"]);
assert.deepEqual(knownCibilAll.map((row) => row.minRoiExact), ["12.50", "12.50", "18.50"]);
assert.equal(knownCibilAll.every((row) => row.assessmentState === "fully_assessed_eligible"), true);

const preliminary = assessed({ existingMonthlyObligations: missingFact() }, { minRoiExact: "10.00", code: "PL-PRE" });
const rankedStates = projectPersonalLoanRecommendations([
  { assessment: eligible, lenderName: "Beta Bank" },
  { assessment: preliminary, lenderName: "Alpha Bank" },
]);
assert.equal(rankedStates[0]?.programmeId, "PL-PRE");
assert.equal(rankedStates[0]?.assessmentState, "preliminary");
assert.equal(rankedStates[0]?.tentativeEligibleOffer, null);
assert.equal(rankedStates[1]?.assessmentState, "fully_assessed_eligible");
assert.equal(projectPersonalLoanRecommendations([{ assessment: aboveDbr, lenderName: "Beta Bank" }]).length, 0);

const orderedDirectly = orderCustomerRecommendations([
  { programmeId: "b", lenderName: "Zeta Bank", minRoiExact: "12.50", assessmentState: "fully_assessed_eligible" as const, tentativeEligibleOffer: "100.00" },
  { programmeId: "a", lenderName: "Alpha Bank", minRoiExact: "12.50", assessmentState: "preliminary" as const, tentativeEligibleOffer: null },
]);
assert.deepEqual(orderedDirectly.map((row) => row.programmeId), ["a", "b"]);

const scored = scoreProgrammes({
  ruleSet: personalLoanLocalRuleSet({ firstTimeBorrower: true, cibilAvailable: true }),
  registry: personalLoanPendingScoreRegistry(),
  programmes: [{ programmeId: firstTime.programmeId, context: {} }],
});
assert.equal(scored.ok, false);
if (!scored.ok) assert.equal(scored.code, "SCORING_CONTRACT_PENDING");
assert.equal(validateWeightPublish({ "assessment:cibil.exactScore": 100 }), "SCORING_CONTRACT_PENDING");
assert.equal(resolveProjectedField("derived:applicableRoiPercent")?.evaluatorType, "roi_bps_from_best");
assert.equal(resolveProjectedField("derived:foirPercent")?.evaluatorType, "foir_lower_better_bands");
assert.equal(resolveProjectedField("derived:ltvPercent")?.evaluatorType, "ltv_lower_better_bands");
assert.equal(
  CANONICAL_RECOMMENDATION_FIELD_PROJECTION.some((row) => row.id.toLowerCase().includes("repayment") && row.scoreability === "fully_scorable"),
  false,
);
assert.equal(PERSONAL_LOAN_UNRESOLVED_SCORE_CONVERSIONS.length, 4);

for (const id of ["employment", "residency", "age", "cibil", "dbr", "roi", "organisationClassification", "totalWorkExperienceMonths", "currentOrganisationExperienceMonths", "repaymentHistory"]) {
  assert.ok(REGISTERED_POLICIES.some((row) => row.id === id), id);
}
assert.equal(resolvePredicateConsumer({ kind: "predicate", id: "p", fieldId: "repaymentHistory", operator: "EQUALS", value: "clean" }).ok, true);
const unknownConsumer = resolvePredicateConsumer({ kind: "predicate", id: "p", fieldId: "lenderMood", operator: "EQUALS", value: "good" });
assert.equal(unknownConsumer.ok, false);

const complete = evaluateProgrammeCompleteness(payload());
assert.equal(complete.complete, true, complete.errors.map((error) => `${error.field}:${error.message}`).join("; "));
const incompleteDbr = evaluateProgrammeCompleteness(payload({ maxDbrExact: null }));
assert.equal(incompleteDbr.complete, false);
assert.equal(incompleteDbr.errors.some((error) => error.field === "maxDbrExact"), true);
const organisationPublished = evaluateProgrammeCompleteness(payload({
  additionalEligibilityFilters: {
    version: 1,
    root: {
      kind: "group",
      id: "g",
      combinator: "AND",
      children: [{ kind: "predicate", id: "p", fieldId: "totalWorkExperienceMonths", operator: "GREATER_THAN_OR_EQUAL", value: 24 }],
    },
  },
}));
assert.equal(organisationPublished.errors.some((error) => error.message.startsWith("UNKNOWN_POLICY_FIELD")), false);
assert.throws(
  () => assertPublishedNotOverwritten({
    publicationState: "published",
    isLivePublished: true,
    id: "published-pl",
    status: "active",
    lifecycleStatus: "active",
    isDeleted: false,
  }, false),
  /published/i,
);

const foundationStillPending = evaluateFoundationProgramme({ programme: payload(), facts: facts() });
assert.equal(foundationStillPending.scoped, true);
if (foundationStillPending.scoped) {
  assert.equal(foundationStillPending.policies.find((row) => row.id === "dbr")?.reason, "dbr");
  assert.equal(foundationStillPending.funding.tentativeEligibleOffer, null);
}

const calculateSource = readFileSync(resolve("src/lib/personal-loan-assessment/calculate.ts"), "utf8");
const scoringSource = readFileSync(resolve("src/lib/personal-loan-assessment/scoring.ts"), "utf8");
for (const source of [calculateSource, scoringSource]) {
  assert.equal(source.includes("rbi-ltv"), false);
  assert.equal(source.includes("home-loan-v1-scoring-contracts"), false);
  assert.equal(source.includes("cibil-category"), false);
  assert.equal(source.includes("prisma"), false);
}
const engineSource = readFileSync(resolve("src/lib/home-loan-recommendation/engine.ts"), "utf8");
assert.equal(engineSource.includes("personal-loan-assessment"), false);

console.log("PERSONAL_LOAN_CALCULATOR: PASS");
