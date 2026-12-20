import assert from "node:assert/strict";
import { generateOpportunityLod } from "@/lib/document-requests/generate-lod";

const lap = generateOpportunityLod({
  productLabel: "LAP",
  employmentType: "self-employed-business",
  constitution: "proprietorship",
  contactChannelPolicy: "compass_public",
  existingFacility: true,
  securedFacility: true,
});
assert.deepEqual(
  lap.map((item) => item.typeRef).sort(),
  [
    "doc:aadhaar",
    "doc:bank-statement-12m",
    "doc:existing-loan-statement",
    "doc:financials-2y",
    "doc:gst-returns-12m",
    "doc:itr-computation-2y",
    "doc:pan",
    "doc:property-ownership",
  ].sort(),
);

const wcUnsecured = generateOpportunityLod({
  productLabel: "WORKING_CAPITAL_UNSECURED",
  employmentType: "self-employed-business",
  constitution: "partnership",
  contactChannelPolicy: "compass_public",
  existingFacility: false,
  securedFacility: false,
});
assert.equal(wcUnsecured.some((item) => item.typeRef === "doc:property-ownership"), false);
assert.equal(wcUnsecured.some((item) => item.typeRef === "doc:itr-computation-3y"), true);
assert.equal(wcUnsecured.some((item) => item.typeRef === "doc:business-constitution"), true);

const wcSecured = generateOpportunityLod({
  productLabel: "WORKING_CAPITAL_SECURED",
  employmentType: "self-employed-business",
  constitution: "private_limited",
  contactChannelPolicy: "compass_public",
  existingFacility: true,
  securedFacility: true,
  gstApplicable: true,
});
assert.equal(wcSecured.some((item) => item.typeRef === "doc:property-ownership"), true);
assert.equal(wcSecured.some((item) => item.typeRef === "doc:cc-od-statement-12m"), true);
assert.equal(wcSecured.find((item) => item.typeRef === "doc:gst-returns-12m")?.mandatory, true);

const lapIndividual = generateOpportunityLod({
  productLabel: "LAP",
  constitution: "individual",
  contactChannelPolicy: "compass_public",
});
assert.equal(lapIndividual.some((item) => item.typeRef === "doc:property-ownership"), true);

console.log("LAP_WC_INITIAL_LOD: PASS");
