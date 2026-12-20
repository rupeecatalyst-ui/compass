import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ENTERPRISE_IDC_DETAIL_SECTIONS } from "@/constants/enterprise-initial-data-collection/catalog";
import { bootstrapProductJourneyFields } from "@/constants/product-journey/bootstrap";
import { resolveVisibleIdcSections } from "@/lib/enterprise-initial-data-collection/resolve";
import { isPublishedCommercialProgram } from "@/lib/enterprise-lender-registry/program-architecture";
import { calculateAdvantageFromSchedule } from "@/lib/compass-advantage/calculate";
import { answersToSnapshotFields } from "../../../server/services/compass-customer-gateway/compass-opportunity-projection";
import { projectHlBtEngineRecommendations } from "../../../server/services/compass-customer-gateway/compass-recommendations.service";
import { customerInputFromCompassAnswers } from "./compass-answers";
import {
  advantageForGovernedCustomer,
  composeGovernedCustomerAnalysis,
  usesHomeLoanRecommendationEngine,
} from "./customer-analysis";
import type { AssessableProgramme } from "./engine";
import {
  customerProgrammeInventoryFilter,
  isProgrammeAvailableForPublicRecommendation,
  programmeMatchesCustomerProduct,
} from "./programme-gate";

const visible = resolveVisibleIdcSections(ENTERPRISE_IDC_DETAIL_SECTIONS, {
  primaryBorrowerKind: "individual",
  productCode: "HOME_LOAN_BT",
  values: { transactionType: "balance_transfer" },
}).flatMap((section) => section.fields.map((field) => field.key));

for (const key of ["propertyCity", "ageYears", "residency", "existingMonthlyObligations"]) {
  assert.equal(visible.includes(key), true, key);
}
assert.equal(visible.includes("city"), false);

const hlbtRows = bootstrapProductJourneyFields("HOME_LOAN_BT");
assert.equal(hlbtRows.some((row) => row.fieldId === "propertyCity" && row.capture), true);
assert.equal(hlbtRows.some((row) => row.idcKeys?.includes("ageYears") && row.capture), true);
assert.equal(hlbtRows.some((row) => row.idcKeys?.includes("residency") && row.capture), true);
assert.equal(
  hlbtRows.find((row) => row.fieldId === "assessment:incomeAndObligations.existingMonthlyObligations")?.label,
  "Other monthly EMIs",
);
assert.equal(
  hlbtRows.find((row) => row.fieldId === "assessment:borrower.journeyCity")?.capture,
  false,
);

const draftSource = readFileSync(
  new URL("../../../server/services/compass-customer-gateway/compass-journey-config.service.ts", import.meta.url),
  "utf8",
);
assert.equal(draftSource.includes('field.key === "ageYears" || field.key === "residency"'), false);

const zero = customerInputFromCompassAnswers("home-loan", { existingMonthlyObligations: "0" });
const blank = customerInputFromCompassAnswers("home-loan", {});
assert.equal(zero.existingMonthlyEmiRupees, 0);
assert.equal(blank.existingMonthlyEmiRupees, null);

const selfEmployed = customerInputFromCompassAnswers("home-loan-balance-transfer", {
  employmentTypeCode: "self-employed-business",
  annualTurnoverLabel: "6000000",
  monthlyIncomeLabel: "100000",
  outstandingLoanAmountLabel: "5000000",
  propertyCity: "city-master-pune",
  ageYears: "36",
  residency: "resident",
});
assert.equal(selfEmployed.monthlyIncomeRupees, null);
assert.equal(selfEmployed.requiredAmountRupees, 5000000);
assert.equal(selfEmployed.city, "city-master-pune");
assert.equal(selfEmployed.ageYears, 36);
assert.equal(selfEmployed.residency, "resident");

const mapped = answersToSnapshotFields({
  outstandingLoanAmountLabel: "5000000",
  existingMonthlyObligations: "0",
  propertyCity: "city-master-pune",
});
assert.equal(mapped.requestedAmount, 5000000);
assert.equal(mapped.borrowerFields.existingMonthlyObligations, "0");
assert.equal(mapped.productFields.propertyCity, "city-master-pune");

const programme = {
  id: "programme-1",
  lenderId: "lender-1",
  code: "HLBT-30",
  label: "Thirty lakh cap",
  versionNumber: 1,
  isDeleted: false,
  enabled: true,
  isLivePublished: true,
  publicationState: "published",
  completenessState: "complete",
  approvalStatus: "approved",
  lifecycleStatus: "active",
  status: "active",
  maxTenureMonths: 240,
  maxLtvPercent: 90,
  maxFoirPercent: 70,
  minRoiPercent: 8.5,
  maxLoanAmountExact: "3000000",
  lenderDisplayName: "Example Lender",
  lenderCategory: "A",
  calculationComplete: true,
  productCode: "HOME_LOAN_BT",
} as unknown as AssessableProgramme;

assert.equal(isPublishedCommercialProgram(programme), true);
assert.equal(isProgrammeAvailableForPublicRecommendation(programme).passed, true);
assert.equal(
  isProgrammeAvailableForPublicRecommendation({
    ...programme,
    publicationState: "draft",
    lifecycleStatus: "active",
  }).passed,
  false,
);
assert.equal(
  isProgrammeAvailableForPublicRecommendation(
    { ...programme, effectiveFrom: "2026-12-20" },
    new Date("2026-12-19T19:16:00.000Z"),
  ).passed,
  true,
);
assert.equal(
  isProgrammeAvailableForPublicRecommendation(
    { ...programme, effectiveFrom: new Date("2026-12-20T00:00:00.000Z") },
    new Date("2026-12-19T18:00:00.000Z"),
  ).passed,
  false,
);
assert.equal(
  isProgrammeAvailableForPublicRecommendation(
    { ...programme, effectiveUntil: "2026-12-20" },
    new Date("2026-12-20T18:00:00.000Z"),
  ).passed,
  true,
);
assert.deepEqual(customerProgrammeInventoryFilter(), {
  isDeleted: false,
  enabled: true,
  lifecycleStatus: "active",
});
assert.notEqual(customerProgrammeInventoryFilter().lifecycleStatus, "published");
assert.equal(programmeMatchesCustomerProduct("HOME_LOAN", "home-loan"), true);
assert.equal(programmeMatchesCustomerProduct("HOME_LOAN_BT", "home-loan"), false);
assert.equal(programmeMatchesCustomerProduct("HOME_LOAN_BT", "home-loan-balance-transfer"), true);
assert.equal(programmeMatchesCustomerProduct("HOME_LOAN", "home-loan-balance-transfer"), false);

const schedule = {
  productCode: "HOME_LOAN_BT",
  versionNumber: 1,
  status: "published" as const,
  advantageActive: true,
  effectiveFrom: "2026-01-01",
  ranges: [
    {
      rangeFromRupees: "0",
      rangeToRupees: "20000000",
      noUpperLimit: false,
      percentageRate: "0.003",
      active: true,
      displayOrder: 1,
      fixedBenefits: [],
    },
  ],
};

const analysis = composeGovernedCustomerAnalysis({
  productCode: "home-loan-balance-transfer",
  enterpriseProductCode: "HOME_LOAN_BT",
  answers: {
    employmentTypeCode: "salaried",
    monthlyIncomeLabel: "200000",
    existingMonthlyObligations: "0",
    outstandingLoanAmountLabel: "5000000",
    propertyValueLabel: "10000000",
    propertyCity: "city-master-pune",
    ageYears: "35",
    residency: "resident",
    approxCibilScore: "750",
  },
  programmes: [programme],
  schedule,
});

assert.equal(usesHomeLoanRecommendationEngine("HOME_LOAN"), true);
assert.equal(usesHomeLoanRecommendationEngine("HOME_LOAN_BT"), true);
assert.equal(usesHomeLoanRecommendationEngine("PERSONAL_LOAN"), false);
assert.equal(analysis.requestedAmountRupees, 5000000);
assert.equal(analysis.engine.outcome, "lender_offers");
assert.equal(analysis.recommendations.cards[0]?.tentativeOfferRupees, 3000000);
assert.equal(analysis.recommendations.cards[0]?.rank, 1);
assert.equal(analysis.advantageBase.kind, "tentative_offer");
if (analysis.advantageBase.kind === "tentative_offer") {
  assert.equal(analysis.advantageBase.amountRupees, 3000000);
}
assert.equal(analysis.advantage.status, "ready");
assert.equal(analysis.advantage.percentageBenefitAmount, "9000");
assert.notEqual(analysis.advantage.percentageBenefitAmount, "15000");

const second = {
  ...programme,
  id: "programme-2",
  lenderId: "lender-2",
  maxLoanAmountExact: "2500000",
  minRoiPercent: 8.4,
  lenderDisplayName: "Second Lender",
} as unknown as AssessableProgramme;
const switched = composeGovernedCustomerAnalysis({
  productCode: "home-loan-balance-transfer",
  enterpriseProductCode: "HOME_LOAN_BT",
  answers: {
    employmentTypeCode: "salaried",
    monthlyIncomeLabel: "200000",
    existingMonthlyObligations: "0",
    outstandingLoanAmountLabel: "5000000",
    propertyValueLabel: "10000000",
    ageYears: "35",
    approxCibilScore: "750",
    selectedLenderRef: "lender:lender-2",
  },
  programmes: [programme, second],
  schedule,
  selectedLenderRef: "lender:lender-2",
});
assert.equal(switched.advantageBase.kind, "tentative_offer");
if (switched.advantageBase.kind === "tentative_offer") {
  assert.equal(switched.advantageBase.amountRupees, 2500000);
  assert.equal(switched.advantageBase.lenderRef, "lender:lender-2");
}
assert.equal(switched.advantage.percentageBenefitAmount, "7500");

const assisted = composeGovernedCustomerAnalysis({
  productCode: "home-loan-balance-transfer",
  enterpriseProductCode: "HOME_LOAN_BT",
  answers: {
    employmentTypeCode: "self-employed-business",
    annualTurnoverLabel: "6000000",
    outstandingLoanAmountLabel: "5000000",
  },
  programmes: [],
  schedule,
});
assert.equal(assisted.engine.outcome, "assisted_offer");
assert.equal(assisted.recommendations.cards.length, 0);
assert.ok(assisted.recommendations.assistedOffer);
assert.equal(assisted.advantageBase.kind, "unavailable");
assert.equal(assisted.advantage.totalAdvantageAmount, null);
const direct = advantageForGovernedCustomer({
  enterpriseProductCode: "HOME_LOAN_BT",
  schedule,
  requestedAmountRupees: 5000000,
  base: { kind: "unavailable", reason: "tentative_offer_required" },
});
assert.equal(direct.totalAdvantageAmount, null);
assert.equal(
  calculateAdvantageFromSchedule({
    schedule,
    productCode: "HOME_LOAN_BT",
    requestedLoanAmount: "5000000",
    calculationBaseAmount: "3000000",
    calculationBaseKind: "tentative_offer",
  }).percentageBenefitAmount,
  "9000",
);
assert.equal(
  calculateAdvantageFromSchedule({
    schedule,
    productCode: "HOME_LOAN_BT",
    requestedLoanAmount: "5000000",
    calculationBaseAmount: "3000000",
    calculationBaseKind: "tentative_offer",
  }).requestedLoanAmount,
  "5000000",
);

const service = readFileSync(
  new URL("../../../server/services/compass-customer-gateway/compass-journey.service.ts", import.meta.url),
  "utf8",
);
const route = readFileSync(
  new URL("../../app/api/compass/journey/analyze/route.ts", import.meta.url),
  "utf8",
);
assert.equal(route.includes("compassJourneyService.analyze"), true);
assert.equal(service.includes("usesHomeLoanRecommendationEngine"), true);
assert.equal(service.includes("evaluateAndPersistCompassHomeLoanAssessment"), true);
assert.equal(service.includes("projectHlBtEngineRecommendations"), true);
assert.equal(service.includes('calculationBaseKind: "tentative_offer"'), true);
const directory = readFileSync(
  new URL("../../../server/services/compass-customer-gateway/compass-lender-directory.service.ts", import.meta.url),
  "utf8",
);
assert.equal(directory.includes("enterpriseLender.findMany"), true);
assert.equal(directory.includes("enterpriseLenderProgram"), false);

const engineSource = readFileSync(new URL("./engine.ts", import.meta.url), "utf8");
assert.match(engineSource, /return \(b\.lenderScore \?\? 0\) - \(a\.lenderScore \?\? 0\)/);
const projected = projectHlBtEngineRecommendations({
  outcome: "lender_offers",
  journeyKind: "home_loan",
  cards: [
    {
      lenderId: "hsbc",
      lenderName: "HSBC",
      programmeId: "id-hsbc",
      programmeVersion: 1,
      programmeCode: "BASE_HSBC_HOME_LOAN",
      matchState: "exact_match",
      bindingConstraint: null,
      tentativeOfferRupees: 6400000,
      requiredAmountRupees: 7500000,
      shortfallRupees: null,
      ltvSupportedAmountRupees: null,
      incomeSupportedAmountRupees: null,
      programmeMaxAmountRupees: null,
      applicableRoiPercent: 7.25,
      roiIsIndicative: true,
      tenureMonths: 240,
      indicativeEmiRupees: null,
      existingEmiConsideredRupees: null,
      foirPercent: null,
      programmeFoirPercent: null,
      ltvAppliedPercent: null,
      propertyValueConsideredRupees: null,
      coApplicantIncomeAccepted: null,
      reasonCodes: [],
      customerExplanation: "Published programme",
      lenderScore: 90,
    },
    {
      lenderId: "boi",
      lenderName: "Bank of India",
      programmeId: "id-boi",
      programmeVersion: 1,
      programmeCode: "BASE_BOI_HOME_LOAN",
      matchState: "exact_match",
      bindingConstraint: null,
      tentativeOfferRupees: 1000000,
      requiredAmountRupees: 7500000,
      shortfallRupees: null,
      ltvSupportedAmountRupees: null,
      incomeSupportedAmountRupees: null,
      programmeMaxAmountRupees: null,
      applicableRoiPercent: 7.25,
      roiIsIndicative: true,
      tenureMonths: 240,
      indicativeEmiRupees: null,
      existingEmiConsideredRupees: null,
      foirPercent: null,
      programmeFoirPercent: null,
      ltvAppliedPercent: null,
      propertyValueConsideredRupees: null,
      coApplicantIncomeAccepted: null,
      reasonCodes: [],
      customerExplanation: "Published programme",
      lenderScore: 10,
    },
    {
      lenderId: "bom",
      lenderName: "Bank of Maharashtra",
      programmeId: "id-bom",
      programmeVersion: 1,
      programmeCode: "BASE_BOM_HOME_LOAN",
      matchState: "exact_match",
      bindingConstraint: null,
      tentativeOfferRupees: 1000000,
      requiredAmountRupees: 7500000,
      shortfallRupees: null,
      ltvSupportedAmountRupees: null,
      incomeSupportedAmountRupees: null,
      programmeMaxAmountRupees: null,
      applicableRoiPercent: 7,
      roiIsIndicative: true,
      tenureMonths: 240,
      indicativeEmiRupees: null,
      existingEmiConsideredRupees: null,
      foirPercent: null,
      programmeFoirPercent: null,
      ltvAppliedPercent: null,
      propertyValueConsideredRupees: null,
      coApplicantIncomeAccepted: null,
      reasonCodes: [],
      customerExplanation: "Published programme",
      lenderScore: 1,
    },
  ],
  needsCoApplicantPrompt: false,
  assisted: null,
  versions: {
    calculationVersion: "proof",
    ruleSetVersion: null,
    categoryRuleVersion: null,
    lenderScoreVersion: null,
    ltvMasterVersion: null,
  },
  cibilNotKnownDisclaimer: false,
  analyzedAt: "2026-12-15T00:00:00.000Z",
});
assert.deepEqual(
  projected.cards.map((item) => item.programmeId),
  ["BASE_BOM_HOME_LOAN", "BASE_BOI_HOME_LOAN", "BASE_HSBC_HOME_LOAN"],
);
assert.deepEqual(projected.cards.map((item) => item.rank), [1, 2, 3]);

console.log("governed-customer-journey.proof: ok");
