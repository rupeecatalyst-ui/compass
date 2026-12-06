import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { evaluateProgrammeCompleteness } from "@/lib/product-programme-operations/completeness";
import { assertPublishedNotOverwritten } from "@/lib/product-programme-operations/versioning";
import { createCriterionEvaluatorRegistry } from "@/lib/product-recommendation/registry";
import type { ActiveRecommendationRuleSet } from "@/lib/product-recommendation/types";
import type { StructuredProgrammePayload } from "@/types/product-programme-operations";
import { usesHomeLoanRecommendationEngine } from "@/lib/home-loan-recommendation/customer-analysis";
import {
  evaluateFoundationProgramme,
  scoreFoundationProgrammes,
  summarizeFoundationPortfolio,
} from "@/lib/lender-policy-evaluation";
import { emptyFoundationFacts, explicitlyUnknownFact, knownFact, type FoundationCustomerFacts } from "@/lib/lender-policy-evaluation/facts";

function payload(productCode: string, patch: Partial<StructuredProgrammePayload> = {}): StructuredProgrammePayload {
  const secured = productCode === "LAP" || productCode === "WORKING_CAPITAL_SECURED";
  return {
    lenderId: "lender-1",
    productCode,
    code: `${productCode}-1`,
    label: productCode,
    applicantTypes: [],
    employmentTypes: ["salaried"],
    employmentFamily: "salaried",
    legalConstitutions: ["individual"],
    residencyEligibility: ["resident"],
    customerSegments: [],
    propertyTypes: secured ? ["residential"] : ["not_applicable"],
    propertyCategories: [],
    constructionStatuses: [],
    transactionTypes: [],
    geographyStates: ["MH"],
    geographyCities: [],
    minCibil: 700,
    maxCibil: null,
    minAge: 21,
    maxAge: 65,
    incomeAssessmentMethods: ["salary"],
    minTenureMonths: 12,
    maxTenureMonths: 360,
    minLoanAmountExact: "100000.00",
    maxLoanAmountExact: "1500000.00",
    minIncomeExact: "25000.00",
    maxIncomeExact: null,
    processingFeeAmountExact: null,
    minRoiExact: "8.50",
    maxRoiExact: null,
    processingFeePctExact: null,
    minLtvExact: null,
    maxLtvExact: secured ? "50.00" : null,
    minFoirExact: null,
    maxFoirExact: null,
    minDbrExact: null,
    maxDbrExact: productCode === "PERSONAL_LOAN" ? "50.00" : null,
    spreadExact: null,
    rateType: "floating",
    benchmarkCode: "repo",
    processingFeeLabel: null,
    concessions: [],
    deviationCategories: [],
    policyVersionId: "policy-1",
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

function eligibleFacts(patch: Partial<FoundationCustomerFacts> = {}): FoundationCustomerFacts {
  return {
    ...emptyFoundationFacts(),
    employmentType: knownFact("salaried"),
    legalConstitution: knownFact("individual"),
    residency: knownFact("resident"),
    geographyState: knownFact("MH"),
    ageYears: knownFact(35),
    cibilScore: knownFact(760),
    requestedAmount: knownFact("1000000.00"),
    monthlyIncome: knownFact("80000.00"),
    existingMonthlyObligations: knownFact("10000.00"),
    propertyValue: knownFact("20000000.00"),
    ...patch,
  };
}

function verdict(productCode: string, factPatch?: Partial<FoundationCustomerFacts>, programmePatch?: Partial<StructuredProgrammePayload>) {
  const assessed = evaluateFoundationProgramme({
    programme: payload(productCode, programmePatch),
    facts: eligibleFacts(factPatch),
  });
  assert.equal(assessed.scoped, true);
  if (!assessed.scoped) throw new Error("scope");
  return assessed;
}

const homeLoan = evaluateProgrammeCompleteness(payload("HOME_LOAN", { propertyTypes: ["residential"], maxLtvExact: null, maxDbrExact: null }));
assert.equal(homeLoan.complete, true, homeLoan.errors.map((error) => error.field).join(","));
assert.equal(homeLoan.errors.some((error) => error.field === "maxDbrExact" || error.field === "maxLtvExact"), false);

const personalLoan = evaluateProgrammeCompleteness(payload("PERSONAL_LOAN", { maxDbrExact: null }));
assert.equal(personalLoan.complete, false);
assert.equal(personalLoan.errors.some((error) => error.field === "maxDbrExact"), true);

const lap = evaluateProgrammeCompleteness(payload("LAP", { maxLtvExact: null }));
assert.equal(lap.complete, false);
assert.equal(lap.errors.some((error) => error.message.includes("LTV")), true);

const unsecuredLtv = evaluateProgrammeCompleteness(payload("BUSINESS_LOAN_UNSECURED", { maxLtvExact: "60.00" }));
assert.equal(unsecuredLtv.complete, false);
assert.equal(unsecuredLtv.errors.some((error) => error.message.includes("cannot publish an LTV")), true);

const educationOpen = evaluateProgrammeCompleteness(payload("EDUCATION_LOAN", { propertyTypes: [], maxLtvExact: null }));
assert.equal(educationOpen.complete, false);
const educationClear = evaluateProgrammeCompleteness(payload("EDUCATION_LOAN"));
assert.equal(educationClear.complete, true, educationClear.errors.map((error) => error.message).join(";"));

const passing = verdict("BUSINESS_LOAN_UNSECURED");
assert.equal(passing.outcome, "fully_assessed_eligible");
assert.equal(passing.funding.tentativeEligibleOffer, "1000000.00");
assert.equal(passing.funding.fundingShortfall, null);

const failing = verdict("BUSINESS_LOAN_UNSECURED", { employmentType: knownFact("pensioner") });
assert.equal(failing.outcome, "failed_mandatory");
assert.equal(failing.policies.find((row) => row.id === "employment")?.verdict, "fail");

const missing = verdict("BUSINESS_LOAN_UNSECURED", { employmentType: { state: "missing", value: null } });
assert.equal(missing.outcome, "unverified_mandatory");
assert.equal(missing.policies.find((row) => row.id === "employment")?.verdict, "missing");

const unknownCibil = verdict("BUSINESS_LOAN_UNSECURED", { cibilScore: explicitlyUnknownFact() });
assert.equal(unknownCibil.policies.find((row) => row.id === "cibil")?.verdict, "explicitly_unknown");
assert.equal(unknownCibil.policies.find((row) => row.id === "cibil")?.reason, "EXPLICITLY_UNKNOWN");
assert.notEqual(unknownCibil.policies.find((row) => row.id === "cibil")?.verdict, "missing");
assert.equal(unknownCibil.outcome, "failed_mandatory");

const cityNotApplicable = verdict("BUSINESS_LOAN_UNSECURED");
assert.equal(cityNotApplicable.policies.find((row) => row.id === "geographyCity")?.verdict, "not_applicable");
const cityFail = verdict("BUSINESS_LOAN_UNSECURED", { geographyCity: knownFact("Pune") }, { geographyCities: ["Mumbai"] });
assert.equal(cityFail.policies.find((row) => row.id === "geographyCity")?.verdict, "fail");

const aboveMax = verdict("BUSINESS_LOAN_UNSECURED", { requestedAmount: knownFact("2000000.00") });
assert.equal(aboveMax.outcome, "fully_assessed_eligible");
assert.equal(aboveMax.funding.excludedByProgrammeMaximum, false);
assert.equal(aboveMax.funding.lowerOfferPermissible, true);
assert.equal(aboveMax.funding.tentativeEligibleOffer, "1500000.00");
assert.equal(aboveMax.funding.fundingShortfall, "500000.00");
assert.equal(aboveMax.funding.requestedAmount, "2000000.00");

const belowMin = verdict("BUSINESS_LOAN_UNSECURED", { requestedAmount: knownFact("50000.00") });
assert.equal(belowMin.outcome, "failed_mandatory");

const preliminary = verdict("PERSONAL_LOAN", { monthlyIncome: { state: "missing", value: null } });
assert.equal(preliminary.outcome, "preliminary");
assert.equal(preliminary.funding.tentativeEligibleOffer, null);
assert.equal(preliminary.policies.find((row) => row.id === "dbr")?.verdict, "missing");

const lapPending = verdict("LAP");
assert.equal(lapPending.outcome, "preliminary");
assert.equal(lapPending.funding.tentativeEligibleOffer, null);
assert.equal(lapPending.policies.find((row) => row.id === "ltv")?.reason, "ltv");

const unknownField = verdict("BUSINESS_LOAN_UNSECURED", {}, {
  additionalEligibilityFilters: {
    version: 1,
    root: { kind: "group", id: "g", combinator: "AND", children: [{ kind: "predicate", id: "p", fieldId: "lenderMood", operator: "EQUALS", value: "good" }] },
  },
});
assert.equal(unknownField.outcome, "configuration_invalid");
assert.equal(unknownField.policies.some((row) => row.reason === "UNKNOWN_POLICY_FIELD"), true);
const unknownPublished = evaluateProgrammeCompleteness(payload("BUSINESS_LOAN_UNSECURED", {
  additionalEligibilityFilters: unknownField.scoped ? payload("BUSINESS_LOAN_UNSECURED", {
    additionalEligibilityFilters: {
      version: 1,
      root: { kind: "group", id: "g", combinator: "AND", children: [{ kind: "predicate", id: "p", fieldId: "lenderMood", operator: "EQUALS", value: "good" }] },
    },
  }).additionalEligibilityFilters : null,
}));
assert.equal(unknownPublished.errors.some((error) => error.message.startsWith("UNKNOWN_POLICY_FIELD")), true);

const unknownOperator = verdict("BUSINESS_LOAN_UNSECURED", {}, {
  additionalEligibilityFilters: {
    version: 1,
    root: {
      kind: "group",
      id: "g",
      combinator: "AND",
      children: [{ kind: "predicate", id: "p", fieldId: "employmentType", operator: "MATCHES_REGEX" as "EQUALS", value: "salaried" }],
    },
  },
});
assert.equal(unknownOperator.outcome, "configuration_invalid");
assert.equal(unknownOperator.policies.some((row) => row.reason === "UNKNOWN_POLICY_OPERATOR"), true);

const homeScope = evaluateFoundationProgramme({ programme: payload("HOME_LOAN", { propertyTypes: ["residential"] }), facts: eligibleFacts() });
assert.equal(homeScope.scoped, false);
if (!homeScope.scoped) assert.equal(homeScope.reason, "HOME_LOAN_ENGINE_AUTHORITY");
assert.equal(usesHomeLoanRecommendationEngine("HOME_LOAN"), true);
assert.equal(usesHomeLoanRecommendationEngine("HOME_LOAN_BT"), true);
assert.equal(usesHomeLoanRecommendationEngine("PERSONAL_LOAN"), false);

assert.throws(
  () => assertPublishedNotOverwritten({
    publicationState: "published",
    isLivePublished: true,
    id: "published-1",
    status: "active",
    lifecycleStatus: "active",
    isDeleted: false,
  }, false),
  /published/i,
);

const none = summarizeFoundationPortfolio([failing]);
assert.equal(none, "no_suitable_programme");

const registry = createCriterionEvaluatorRegistry({
  foundationProofScore: () => ({
    criterionKey: "foundationProofScore",
    status: "scored",
    criterionScore: 80,
    weightPercent: 100,
    weightedContribution: null,
  }),
});
const ruleSet = (total: number): ActiveRecommendationRuleSet => ({
  id: "rule-1",
  organizationId: "org",
  productCode: "BUSINESS_LOAN_UNSECURED",
  lineageId: "line",
  versionNumber: 1,
  weights: { selected: { foundationProofScore: total }, total },
  labelledUnapproved: false,
  simulationOnly: false,
  lifecycleStatus: "active",
});
const scored = scoreFoundationProgrammes({
  ruleSet: ruleSet(100),
  assessments: [passing, preliminary],
  contexts: { [passing.programmeId]: { programmeId: passing.programmeId } },
  registry,
});
assert.equal(scored.status, "scored");
if (scored.status === "scored") {
  assert.equal(scored.matchPercentByProgramme[passing.programmeId], 80);
  assert.equal(Object.hasOwn(scored.matchPercentByProgramme, preliminary.programmeId), false);
}
const rejectedWeights = scoreFoundationProgrammes({
  ruleSet: ruleSet(40),
  assessments: [passing],
  contexts: { [passing.programmeId]: {} },
  registry,
});
assert.equal(rejectedWeights.status, "rejected");
if (rejectedWeights.status === "rejected") assert.equal(rejectedWeights.code, "WEIGHTS_NOT_EXACTLY_100");
const noRule = scoreFoundationProgrammes({
  ruleSet: null,
  assessments: [passing],
  contexts: {},
  registry,
});
assert.equal(noRule.status, "not_scored");

const engineSource = readFileSync(resolve("src/lib/home-loan-recommendation/engine.ts"), "utf8");
assert.equal(engineSource.includes("lender-policy-evaluation"), false);
assert.equal(engineSource.includes("published-program-match"), false);
const serviceSource = readFileSync(resolve("server/services/product-programme-operations/programme.service.ts"), "utf8");
assert.equal(serviceSource.includes("function assertAdmin"), true);
assert.equal(serviceSource.includes("TENANT_FORBIDDEN"), true);
const foundationSource = readFileSync(resolve("src/lib/lender-policy-evaluation/evaluate.ts"), "utf8");
assert.equal(foundationSource.includes("matchScore"), false);
assert.equal(foundationSource.includes("home-loan-v1-scoring-contracts"), false);

console.log("LENDER_POLICY_FOUNDATION: PASS");
