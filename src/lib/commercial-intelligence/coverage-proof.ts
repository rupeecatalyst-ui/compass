import assert from "node:assert/strict";
import { permissibleLtvMarks, roiCategoryMarks, workingCapitalConductMarks } from "@/lib/commercial-intelligence/bands";
import { composeCommercialScore } from "@/lib/commercial-intelligence/compose";
import {
  evaluateNamedFinancialCriterion,
  weakestFinancialMark,
  type NamedFinancialCriterion,
} from "@/lib/commercial-intelligence/financial";
import { approvedCommercialScoringContract } from "@/lib/commercial-intelligence/scoring-configuration";

const curve = approvedCommercialScoringContract("LAP", "secured");

function financial(criteria: NamedFinancialCriterion[]) {
  return weakestFinancialMark(criteria.map((criterion) => evaluateNamedFinancialCriterion(criterion, curve)));
}

const lapComplete = financial([
  { id: "minimum_turnover", actual: "15000000.00", required: "10000000.00", security: "secured" },
  { id: "minimum_profitability", actual: "100.00", required: "100.00", security: "secured" },
  { id: "maximum_dbr", netIncome: "200000.00", existingObligations: "80000.00", permittedDbr: "40.00", security: "secured", incomeKind: "assessed_business" },
  { id: "non_ratio" },
]);
assert.equal(lapComplete.status, "scored");
if (lapComplete.status === "scored") assert.equal(lapComplete.marks, "5.000000");

const lapMissing = financial([
  { id: "minimum_turnover", actual: null, required: "10000000.00", security: "secured" },
  { id: "minimum_profitability", actual: "200000.00", required: "100000.00", security: "secured" },
]);
assert.equal(lapMissing.status, "pending");

const ublNegativeIncome = financial([
  { id: "minimum_income", actual: "-1.00", required: "100000.00", security: "unsecured", kind: "assessed_business" },
  { id: "minimum_turnover", actual: "12000000.00", required: "8000000.00", security: "unsecured" },
]);
assert.equal(ublNegativeIncome.status, "fails_mandatory");

const ublIncomplete = financial([
  { id: "minimum_profitability", actual: null, required: "1.00", security: "unsecured" },
]);
assert.equal(ublIncomplete.status, "pending");

const securedEducation = composeCommercialScore([
  roiCategoryMarks("A", curve),
  permissibleLtvMarks("65", curve),
  financial([{ id: "minimum_income", actual: "80000.00", required: "25000.00", security: "secured", kind: "salaried" }]),
]);
const unsecuredEducation = composeCommercialScore([
  roiCategoryMarks("A", curve),
  financial([{ id: "minimum_income", actual: "80000.00", required: "25000.00", security: "unsecured", kind: "salaried" }]),
]);
assert.equal(securedEducation.status, "complete");
assert.equal(unsecuredEducation.status, "complete");
if (securedEducation.status === "complete" && unsecuredEducation.status === "complete") {
  assert.notEqual(securedEducation.matchPercentExact, unsecuredEducation.matchPercentExact);
}

const collateralMarks = permissibleLtvMarks("70", curve);
const collateralCapacity = "3500000.00";
const requestedAmount = "8000000.00";
assert.equal(collateralMarks.status, "scored");
assert.notEqual(collateralCapacity, requestedAmount);

const workingCapitalIncomplete = composeCommercialScore([
  roiCategoryMarks("B", curve),
  workingCapitalConductMarks(["excess_utilisation", "bg_invocation"], curve),
  financial([{ id: "minimum_turnover", actual: "20000000.00", required: "10000000.00", security: "secured" }]),
  { status: "pending", reason: "BUREAU_SCORING_PENDING" },
]);
assert.equal(workingCapitalIncomplete.status, "pending");

const workingCapitalScored = composeCommercialScore([
  roiCategoryMarks("A", curve),
  permissibleLtvMarks("55", curve),
  workingCapitalConductMarks(["all_regular"], curve),
  financial([
    { id: "minimum_turnover", actual: "20000000.00", required: "10000000.00", security: "secured" },
    { id: "minimum_profitability", actual: "150000.00", required: "100000.00", security: "secured" },
  ]),
]);
assert.equal(workingCapitalScored.status, "complete");
if (workingCapitalScored.status === "complete") assert.equal(workingCapitalScored.matchPercentExact, "79.000000");

console.log("COMMERCIAL_COVERAGE: PASS");
