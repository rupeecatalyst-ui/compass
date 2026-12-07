import assert from "node:assert/strict";
import { assertGovernedQuestionnairePublication } from "@/lib/governed-customer-questionnaire/publication-guard";
import { WORKING_CAPITAL_BINDINGS, workingCapitalJourneyDraft } from "@/lib/governed-customer-questionnaire/working-capital-draft";
import { executeWorkingCapitalJourney, validateWorkingCapitalFacilities } from "@/lib/governed-customer-questionnaire/working-capital-execute";
import {
  WORKING_CAPITAL_EXECUTIVE_MESSAGE,
  WORKING_CAPITAL_PURPOSE_FACILITIES,
  lowerComparableRate,
} from "@/lib/governed-customer-questionnaire/working-capital-policy";

const draft = workingCapitalJourneyDraft();
assert.equal(assertGovernedQuestionnairePublication(draft, WORKING_CAPITAL_BINDINGS).ok, true);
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

const young = executeWorkingCapitalJourney({
  answers: { hasExistingFacilities: "no", fundingPurpose: "stock" },
  vintageYears: "1",
  historicalTurnoverYears: 1,
});
assert.equal(young.recommendations.assistedOffer?.body, WORKING_CAPITAL_EXECUTIVE_MESSAGE);
assert.equal(young.recommendations.cards.length, 0);

const missing = executeWorkingCapitalJourney({ answers: { hasExistingFacilities: "no", fundingPurpose: "stock" } });
assert.equal(missing.gate, "missing");
assert.equal(missing.recommendations.assistedOffer, null);
assert.notEqual(missing.recommendations.message, WORKING_CAPITAL_EXECUTIVE_MESSAGE);

const ready = executeWorkingCapitalJourney({
  answers: { hasExistingFacilities: "no", fundingPurpose: "stock,machinery", businessVintageYears: "8" },
  historicalTurnoverYears: 2,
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
const outside = executeWorkingCapitalJourney({
  answers: { hasExistingFacilities: "no", fundingPurpose: "stock", fundingRequirement: "100000" },
  vintageYears: "8",
  historicalTurnoverYears: 2,
});
assert.ok(outside.errors.includes("OUTSIDE_PUBLIC_DISCOVERY_RANGE"));
assert.equal(outside.recommendations.assistedOffer, null);
assert.ok(ready.pending.includes("SCORE_CONVERSION_PENDING"));

console.log("WORKING_CAPITAL_JOURNEY: PASS");
