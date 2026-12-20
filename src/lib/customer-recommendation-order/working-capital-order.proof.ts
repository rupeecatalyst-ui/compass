import assert from "node:assert/strict";
import { orderWorkingCapitalRecommendations } from "@/lib/customer-recommendation-order/working-capital-order";

const rows = [
  { programmeId: "sbi", lenderId: "sbi", lenderName: "State Bank of India", minRoiExact: "9.00", maxLoanAmountExact: "1000000000.00" },
  { programmeId: "hdfc", lenderId: "hdfc", lenderName: "HDFC Bank", minRoiExact: "9.50", maxLoanAmountExact: "1000000000.00" },
  { programmeId: "axis", lenderId: "axis", lenderName: "Axis Bank", minRoiExact: "9.50", maxLoanAmountExact: "5000000.00" },
];

const reduce = orderWorkingCapitalRecommendations(rows, {
  fundingObjective: "reduce_roi",
  hasExistingFacilities: true,
  existingLenderIds: ["hdfc"],
  existingLenderNames: ["HDFC Bank"],
  existingRateExact: "9.40",
  requestedAmount: "4000000",
  fundingPurposes: ["stock"],
});
assert.equal(reduce[0]?.programmeId, "sbi");

const additional = orderWorkingCapitalRecommendations(rows, {
  fundingObjective: "additional_funding",
  hasExistingFacilities: true,
  existingLenderIds: ["axis"],
  existingLenderNames: ["Axis Bank"],
  existingRateExact: "11.00",
  requestedAmount: "8000000",
  fundingPurposes: ["growth"],
});
assert.equal(additional.some((row) => row.programmeId === "axis"), true);
assert.notEqual(additional[0]?.programmeId, "axis");

const retain = orderWorkingCapitalRecommendations(rows, {
  fundingObjective: "retain_institution",
  hasExistingFacilities: true,
  existingLenderIds: ["hdfc"],
  existingLenderNames: ["HDFC Bank"],
  existingRateExact: "11.00",
  requestedAmount: "4000000",
  fundingPurposes: ["stock"],
});
assert.equal(retain[0]?.programmeId, "hdfc");

const renewal = orderWorkingCapitalRecommendations(rows, {
  fundingObjective: "explore",
  hasExistingFacilities: true,
  existingLenderIds: ["axis"],
  existingLenderNames: ["Axis Bank"],
  existingRateExact: "11.00",
  requestedAmount: "4000000",
  fundingPurposes: ["refinancing"],
});
assert.equal(renewal[0]?.programmeId, "axis");

const explore = orderWorkingCapitalRecommendations(rows, {
  fundingObjective: "explore",
  hasExistingFacilities: false,
  existingLenderIds: [],
  existingLenderNames: [],
  existingRateExact: null,
  requestedAmount: "4000000",
  fundingPurposes: ["stock"],
});
assert.deepEqual(explore.map((row) => row.programmeId), ["axis", "hdfc", "sbi"]);

console.log("WORKING_CAPITAL_ORDER: PASS");
