import assert from "node:assert/strict";
import { assertGovernedQuestionnairePublication } from "@/lib/governed-customer-questionnaire/publication-guard";
import { WORKING_CAPITAL_BINDINGS, workingCapitalJourneyDraft } from "@/lib/governed-customer-questionnaire/working-capital-draft";
import { classifyWorkingCapitalProduct, executeWorkingCapitalJourney, validateWorkingCapitalFacilities, validateWorkingCapitalProperties } from "@/lib/governed-customer-questionnaire/working-capital-execute";
import {
  WORKING_CAPITAL_EXECUTIVE_MESSAGE,
  WORKING_CAPITAL_PURPOSE_FACILITIES,
  lowerComparableRate,
  workingCapitalTurnoverQuestionLabels,
} from "@/lib/governed-customer-questionnaire/working-capital-policy";

const draft = workingCapitalJourneyDraft();
assert.equal(assertGovernedQuestionnairePublication(draft, WORKING_CAPITAL_BINDINGS).ok, true);
const companyField = draft.fields.find((field) => field.fieldId === "companyName");
const emailStage = draft.stages.find((stage) => stage.stageId === "email");
const companyStage = draft.stages.find((stage) => stage.stageId === "companyName");
const reviewStage = draft.stages.find((stage) => stage.stageId === "review");
assert.equal(companyField?.label, "Company Name");
assert.equal(companyField?.helpText, "Registered / trading name.");
assert.equal(companyField?.stageId, "companyName");
assert.equal(companyField?.required, true);
assert.ok(emailStage && companyStage && reviewStage);
assert.ok(emailStage.sequence < companyStage.sequence && companyStage.sequence < reviewStage.sequence);
assert.equal(draft.fields.filter((field) => field.stageId === "questions" && field.fieldId === "companyName").length, 0);
assert.equal(draft.fields.some((field) => field.fieldId === "renewalMonth"), false);
assert.deepEqual(WORKING_CAPITAL_PURPOSE_FACILITIES.stock, ["cash_credit", "overdraft"]);
assert.equal(lowerComparableRate({ existingRoi: null, offeredRoi: "12" }), "unverified");
assert.equal(lowerComparableRate({ existingRoi: "14", offeredRoi: "12" }), "lower");

const facilities = JSON.stringify([
  { id: "cc-1", lenderId: "axis", facilityType: "cash_credit", sanctionedAmount: "1000000", outstandingOrUtilisation: "400000", rateOrCommission: "13" },
  { id: "cc-2", lenderId: "axis", facilityType: "cash_credit", sanctionedAmount: "500000", outstandingOrUtilisation: "100000", rateOrCommission: "not_known" },
  { id: "bg-1", lenderId: "sbi", facilityType: "bank_guarantee", sanctionedAmount: "200000", outstandingOrUtilisation: "200000", rateOrCommission: "1.5" },
]);
assert.equal(validateWorkingCapitalFacilities(facilities).ok, true);

const labels = workingCapitalTurnoverQuestionLabels(new Date(Date.UTC(2026, 11, 15)));
assert.equal(labels.prior, "What was your annual business turnover in FY 2024-25?");
assert.equal(labels.lastCompleted, "What was your annual business turnover in FY 2025-26?");
assert.equal(labels.projected, "What is your projected business turnover for FY 2026-27?");
const nextYear = workingCapitalTurnoverQuestionLabels(new Date(Date.UTC(2027, 5, 15)));
assert.equal(nextYear.projected, "What is your projected business turnover for FY 2027-28?");

const young = executeWorkingCapitalJourney({
  answers: { hasExistingFacilities: "no", fundingPurpose: "stock" },
  vintageYears: "1",
});
assert.equal(young.recommendations.assistedOffer?.body, WORKING_CAPITAL_EXECUTIVE_MESSAGE);
assert.equal(young.recommendations.cards.length, 0);
const underThreeYears = executeWorkingCapitalJourney({
  answers: { hasExistingFacilities: "no", fundingPurpose: "stock" },
  vintageYears: "2",
});
assert.equal(underThreeYears.recommendations.assistedOffer?.body, WORKING_CAPITAL_EXECUTIVE_MESSAGE);
assert.equal(underThreeYears.recommendations.cards.length, 0);

const missing = executeWorkingCapitalJourney({ answers: { hasExistingFacilities: "no", fundingPurpose: "stock" } });
assert.equal(missing.gate, "missing");
assert.equal(missing.recommendations.assistedOffer, null);
assert.notEqual(missing.recommendations.message, WORKING_CAPITAL_EXECUTIVE_MESSAGE);

const property = JSON.stringify([{ id: "p1", propertyType: "residential", propertyCity: "Mumbai", propertyMarketValue: "8000000" }]);
const duplicate = JSON.stringify([
  { id: "p1", propertyType: "residential", propertyCity: "Mumbai", propertyMarketValue: "8000000" },
  { id: "p2", propertyType: "residential", propertyCity: "Mumbai", propertyMarketValue: "8000000" },
]);
assert.equal(validateWorkingCapitalProperties(duplicate).ok, false);
const readyAnswers = {
  hasExistingFacilities: "no",
  fundingPurpose: "stock,machinery",
  businessVintageYears: "8",
  turnoverTwoYearsPrior: "10000000",
  turnoverLastCompletedYear: "12000000",
  netProfitStatus: "not_known",
  collateralChoice: "either",
  collateralProperties: property,
  bankingConduct: "all_regular",
};
const ready = executeWorkingCapitalJourney({
  answers: readyAnswers,
  programmes: [
    { programmeId: "wc-sec", productCode: "WORKING_CAPITAL_SECURED" },
    { programmeId: "wc-unsec", productCode: "WORKING_CAPITAL_UNSECURED" },
    { programmeId: "other", productCode: "HOME_LOAN" },
  ],
});
assert.equal(ready.gate, "continue");
assert.equal(ready.recommendations.cards.length, 0);
assert.equal(ready.recommendations.assistedOffer, null);
assert.deepEqual(ready.assessedProductCodes, ["WORKING_CAPITAL_SECURED", "WORKING_CAPITAL_UNSECURED"]);
assert.equal(ready.renewalAffectsScore, false);
assert.ok(ready.applicableFacilityTypes.includes("cash_credit"));
assert.ok(ready.applicableFacilityTypes.includes("term_loan"));
assert.equal(ready.pending.includes("FUNDING_RANGE_PENDING"), false);
const securedOnly = executeWorkingCapitalJourney({
  answers: { ...readyAnswers, collateralChoice: "yes" },
  programmes: [
    { programmeId: "wc-sec", productCode: "WORKING_CAPITAL_SECURED" },
    { programmeId: "wc-unsec", productCode: "WORKING_CAPITAL_UNSECURED" },
  ],
});
assert.deepEqual(securedOnly.assessedProductCodes, ["WORKING_CAPITAL_SECURED"]);
const unsecured = executeWorkingCapitalJourney({
  answers: { ...readyAnswers, collateralChoice: "no" },
  productCode: "WORKING_CAPITAL_SECURED",
  programmes: [
    { programmeId: "wc-sec", productCode: "WORKING_CAPITAL_SECURED" },
    { programmeId: "wc-unsec", productCode: "WORKING_CAPITAL_UNSECURED" },
  ],
});
assert.equal(classifyWorkingCapitalProduct("no"), "WORKING_CAPITAL_UNSECURED");
assert.deepEqual(unsecured.assessedProductCodes, ["WORKING_CAPITAL_UNSECURED"]);
assert.equal(unsecured.scoringWeights, null);
assert.equal(unsecured.roiCategoryConfiguration.status, "missing");
const unansweredTurnover = executeWorkingCapitalJourney({
  answers: { hasExistingFacilities: "no", fundingPurpose: "stock", businessVintageYears: "8" },
});
assert.equal(unansweredTurnover.gate, "missing");
assert.notEqual(unansweredTurnover.recommendations.message, WORKING_CAPITAL_EXECUTIVE_MESSAGE);
const exclusive = executeWorkingCapitalJourney({
  answers: { ...readyAnswers, bankingConduct: "all_regular,interest_delays" },
});
assert.ok(exclusive.errors.includes("CONDUCT_EXCLUSIVE"));
const outside = executeWorkingCapitalJourney({
  answers: { ...readyAnswers, fundingRequirement: "100000" },
});
assert.ok(outside.errors.includes("OUTSIDE_PUBLIC_DISCOVERY_RANGE"));
assert.equal(outside.recommendations.assistedOffer, null);
assert.equal(ready.pending.includes("SCORE_CONVERSION_PENDING"), false);
assert.ok(ready.pending.includes("BUREAU_SCORING_PENDING"));
assert.equal(ready.pending.includes("FINANCIAL_QUESTIONS_PENDING"), false);
assert.equal(ready.pending.includes("COLLATERAL_OPTIONS_PENDING"), false);
assert.equal(ready.pending.includes("CONDUCT_OPTIONS_PENDING"), false);

console.log("WORKING_CAPITAL_JOURNEY: PASS");
