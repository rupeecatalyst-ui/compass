import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { CANONICAL_PRODUCT_MASTER_SEED } from "@/constants/enterprise-product-master/canonical-catalog";
import { missingFact } from "@/lib/lender-policy-evaluation/facts";
import { assessLap } from "@/lib/lap-assessment";
import { clearLapConditionalAnswers, validateLapAnswers } from "@/lib/governed-customer-questionnaire/lap-answers";
import { LAP_BINDINGS, lapJourneyDraft } from "@/lib/governed-customer-questionnaire/lap-draft";
import { executeLapJourney } from "@/lib/governed-customer-questionnaire/lap-execute";
import { lapLocalProgrammes } from "@/lib/governed-customer-questionnaire/lap-fixtures";
import { projectLapJourneyConfig } from "@/lib/governed-customer-questionnaire/lap-project";
import { assertGovernedQuestionnairePublication } from "@/lib/governed-customer-questionnaire/publication-guard";

const draft = lapJourneyDraft();
const publication = assertGovernedQuestionnairePublication(draft, LAP_BINDINGS);
assert.equal(publication.ok, true, publication.errors.join(","));
assert.equal(draft.publiclyEnabled, false);
assert.equal(draft.advantageEnabled, false);
assert.ok(
  draft.stages.find((stage) => stage.stageId === "documents")!.sequence <
    draft.stages.find((stage) => stage.stageId === "review")!.sequence,
);
assert.equal(draft.lodSource, "opportunity_lod");
assert.equal(draft.fields.some((field) => field.purpose === "document"), false);
for (const absent of ["businessName", "propertySubtype", "existingEmi", "existingRoi", "profit", "gst"]) {
  assert.equal(draft.fields.some((field) => field.fieldId === absent), false);
}
assert.equal(draft.fields.find((field) => field.fieldId === "propertyOccupancy")?.visibleWhen, undefined);

assert.deepEqual(draft.fields.map((field) => field.label), [
  "What is your mobile number?",
  "What is your full name?",
  "What is your employment type?",
  "What is your monthly income?",
  "What is your business constitution?",
  "What is the nature of your business?",
  "Please specify the nature of your business",
  "How many years have you been in business?",
  "What is your annual business turnover?",
  "What type of property would you like to mortgage?",
  "What is the current occupancy of your property?",
  "Where is your property located?",
  "What is the estimated market value of your property?",
  "Is there an existing loan against this property?",
  "Who is your current lender?",
  "What is your outstanding loan amount?",
  "What is your funding requirement?",
  "How much funding do you require?",
  "How much additional funding do you require?",
  "What is your CIBIL score?",
  "How has your loan repayment history been?",
  "How many EMIs have been delayed in the last 12 months?",
]);

const catalog = CANONICAL_PRODUCT_MASTER_SEED.find((product) => product.code === "LAP");
assert.equal(catalog?.maxRequestedAmountRupees, 25_00_00_000);
const config = projectLapJourneyConfig({
  compassProductCode: "loan-against-property",
  enterpriseProductCode: "LAP",
  productLabel: "Loan Against Property",
  transactionType: "fresh",
  isSecured: true,
  borrowerKind: "individual",
  otpVerification: "off",
  otpEnabled: false,
});
assert.equal(config.requestedAmountMax, 1_000_000_000);
assert.equal(config.advantageEnabled, false);
assert.equal(config.stages.includes("otp"), false);
assert.equal(config.fields.find((field) => field.fieldId === "propertyCity")?.fieldType, "city");
assert.equal(config.fields.find((field) => field.fieldId === "currentLendingInstitution")?.label, "Who is your current lender?");

const unbound = structuredClone(draft);
unbound.fields.push({
  fieldId: "profit",
  stageId: "questions",
  label: "What is your profit?",
  fieldType: "currency",
  required: true,
  sequence: 999,
  purpose: "recommendation",
});
assert.equal(assertGovernedQuestionnairePublication(unbound, LAP_BINDINGS).ok, false);

const freshAnswers = {
  mobile: "9876543210",
  displayName: "Ravi Shah",
  employmentTypeCode: "self-employed-business",
  businessConstitution: "proprietorship",
  natureOfBusiness: "manufacturing",
  businessVintageYears: "8",
  annualTurnover: "12000000",
  propertyType: "residential",
  propertyOccupancy: "self_occupied",
  propertyCity: "Mumbai",
  propertyMarketValue: "20000000",
  existingMortgage: "no",
  freshFunding: "8000000",
  cibilBand: "band_750_plus",
  repaymentHistory: "all_on_time",
};

const fresh = executeLapJourney({ answers: freshAnswers, programmes: lapLocalProgrammes() });
assert.deepEqual(fresh.errors, []);
assert.deepEqual(fresh.recommendations.cards.map((card) => card.displayName), ["Axis Bank", "HDFC Bank"]);
assert.equal(fresh.recommendations.cards[0]?.offerCaption, "Collateral-supported funding. This is not a confirmed offer.");
assert.equal(fresh.recommendations.cards[0]?.tentativeOfferLabel, "₹80,00,000");
assert.equal(fresh.recommendations.cards[0]?.tentativeOfferRupees, null);
assert.equal(fresh.assessments[0]?.collateral.tentativeEligibleOffer, null);
assert.equal(fresh.assessments[0]?.collateral.collateralSupportedFunding, "8000000.00");
assert.equal(fresh.assessments[0]?.outcome, "preliminary");
assert.equal(fresh.assessments[0]?.matchPercent, null);
const freshFacts = validateLapAnswers(freshAnswers, "complete");
assert.equal(freshFacts.ok, true);
if (freshFacts.ok) {
  assert.equal(freshFacts.facts.monthlyIncome.state, "missing");
  assert.equal(freshFacts.facts.annualTurnover.value, "12000000.00");
  assert.equal(freshFacts.facts.employmentType.value, "self-employed-business");
  assert.equal(freshFacts.facts.transactionType.value, "fresh");
  assert.equal(freshFacts.facts.outstandingPrincipal.state, "not_applicable");
  assert.equal(freshFacts.facts.businessVintageMonths.value, 96);
}

const otherTurnover = executeLapJourney({
  answers: { ...freshAnswers, annualTurnover: "40000000" },
  programmes: lapLocalProgrammes(),
});
assert.equal(otherTurnover.assessments[0]?.collateral.collateralCeiling, fresh.assessments[0]?.collateral.collateralCeiling);

const commercial = executeLapJourney({
  answers: { ...freshAnswers, propertyType: "commercial" },
  programmes: lapLocalProgrammes(),
});
assert.deepEqual(commercial.recommendations.cards.map((card) => card.programmeId), ["LAP-HDFC"]);

const pure = executeLapJourney({
  answers: {
    ...freshAnswers,
    existingMortgage: "yes",
    currentLendingInstitution: "axis-bank",
    outstandingLoanAmount: "8000000",
    fundingIntent: "balance_transfer",
    freshFunding: "",
  },
  programmes: lapLocalProgrammes(),
});
assert.equal(pure.assessments[0]?.collateral.requestedTotalFunding, "8000000.00");
assert.equal(pure.assessments[0]?.collateral.additionalFundingCapacity, "0.00");
assert.equal(pure.assessments[0]?.collateral.tentativeEligibleOffer, null);
assert.equal(pure.recommendations.cards[0]?.offerCaption?.startsWith("Collateral-supported funding"), true);

const topUp = executeLapJourney({
  answers: {
    ...freshAnswers,
    existingMortgage: "yes",
    currentLendingInstitution: "hdfc-bank",
    outstandingLoanAmount: "8000000",
    fundingIntent: "balance_transfer_top_up",
    additionalFunding: "3000000",
    freshFunding: "",
  },
  programmes: lapLocalProgrammes(),
});
assert.equal(topUp.assessments[0]?.collateral.requestedTotalFunding, "11000000.00");
assert.equal(topUp.assessments[0]?.collateral.collateralSupportedFunding, "10000000.00");
assert.equal(topUp.assessments[0]?.collateral.additionalFundingCapacity, "2000000.00");
assert.equal(topUp.assessments[0]?.collateral.tentativeEligibleOffer, null);

const short = executeLapJourney({
  answers: {
    ...freshAnswers,
    existingMortgage: "yes",
    currentLendingInstitution: "axis-bank",
    outstandingLoanAmount: "12000000",
    fundingIntent: "balance_transfer",
    freshFunding: "",
  },
  programmes: lapLocalProgrammes(),
});
assert.ok(short.assessments.every((row) => row.outcome === "failed_mandatory"));
assert.ok(short.assessments.every((row) => row.policies.some((policy) => policy.reason === "INSUFFICIENT_TAKEOVER_FUNDING")));
assert.equal(short.recommendations.cards.length, 0);
assert.equal(short.recommendations.assistedOffer?.headline, "Assisted offer");
assert.equal(short.assessments[0]?.collateral.tentativeEligibleOffer, null);

const contradicted = validateLapAnswers({
  ...freshAnswers,
  outstandingLoanAmount: "8000000",
  currentLendingInstitution: "axis-bank",
}, "partial");
assert.equal(contradicted.ok, false);
if (!contradicted.ok) assert.ok(contradicted.errors.includes("FRESH_LAP_CONTRADICTS_MORTGAGE"));

const firstTime = validateLapAnswers({
  ...freshAnswers,
  existingMortgage: "yes",
  repaymentHistory: "no_existing_loans",
}, "partial");
assert.equal(firstTime.ok, false);
const cleared = clearLapConditionalAnswers({
  ...freshAnswers,
  existingMortgage: "no",
  currentLendingInstitution: "axis-bank",
  outstandingLoanAmount: "8000000",
  fundingIntent: "balance_transfer",
});
assert.equal(cleared.currentLendingInstitution, undefined);
assert.equal(cleared.outstandingLoanAmount, undefined);

const overlap = executeLapJourney({
  answers: { ...freshAnswers, cibilBand: "band_700_749" },
  programmes: lapLocalProgrammes(),
});
assert.equal(overlap.assessments.find((row) => row.programmeId === "LAP-AXIS")?.outcome, "preliminary");
assert.equal(overlap.assessments.find((row) => row.programmeId === "LAP-HDFC")?.outcome, "unverified_mandatory");
assert.equal(overlap.recommendations.cards.find((card) => card.programmeId === "LAP-HDFC")?.offerCaption?.includes("does not establish"), true);
assert.equal(overlap.assessments[0]?.collateral.tentativeEligibleOffer, null);

const missingTurnover = validateLapAnswers(freshAnswers, "complete");
assert.equal(missingTurnover.ok, true);
if (missingTurnover.ok) {
  missingTurnover.facts.annualTurnover = missingFact();
  const assessed = assessLap({ programme: lapLocalProgrammes()[0]!.programme, facts: missingTurnover.facts });
  assert.equal(assessed.scoped, true);
  if (assessed.scoped) {
    assert.equal(assessed.collateral.financialAssessment, "pending_inputs");
    assert.equal(assessed.collateral.collateralCeiling, "10000000.00");
    assert.equal(assessed.collateral.tentativeEligibleOffer, null);
    assert.equal(assessed.collateral.financialAssessment === "pending_inputs" && assessed.funding.tentativeEligibleOffer, null);
  }
}

const salaried = validateLapAnswers(
  {
    mobile: "9876543210",
    displayName: "Ravi Shah",
    employmentTypeCode: "salaried",
    monthlyIncomeLabel: "150000",
    propertyType: "residential",
    propertyOccupancy: "self_occupied",
    propertyCity: "Mumbai",
    propertyMarketValue: "20000000",
    existingMortgage: "no",
    freshFunding: "8000000",
    cibilBand: "band_750_plus",
    repaymentHistory: "all_on_time",
  },
  "complete",
);
assert.equal(salaried.ok, true);
if (salaried.ok) {
  assert.equal(salaried.facts.employmentType.value, "salaried");
  assert.equal(salaried.facts.legalConstitution.value, "individual");
}

const salariedAskedConstitution = validateLapAnswers(
  {
    mobile: "9876543210",
    displayName: "Ravi Shah",
    employmentTypeCode: "salaried",
    monthlyIncomeLabel: "150000",
    businessConstitution: "partnership",
    propertyType: "residential",
    propertyOccupancy: "self_occupied",
    propertyCity: "Mumbai",
    propertyMarketValue: "20000000",
    existingMortgage: "no",
    freshFunding: "8000000",
    cibilBand: "band_750_plus",
    repaymentHistory: "all_on_time",
  },
  "complete",
);
assert.equal(salariedAskedConstitution.ok, false);

const directory = readFileSync(resolve("server/services/compass-customer-gateway/compass-lender-directory.service.ts"), "utf8");
assert.equal(directory.includes("published programme"), false);
assert.ok(directory.includes("Enterprise Lender Directory"));
const question = readFileSync(resolve("compass/src/components/home-loan-experience/discovery/discovery-configured-question.tsx"), "utf8");
assert.ok(question.includes("What is your outstanding loan amount with ${lender}?"));

console.log("LAP_JOURNEY: PASS");
