import assert from "node:assert/strict";
import { generateOpportunityLod } from "@/lib/document-requests/generate-lod";
import { buildCertifiedDocumentMasterSeed } from "@/lib/enterprise-document-master/seed-from-edie";

const masterRecords = buildCertifiedDocumentMasterSeed();

const lap = generateOpportunityLod({
  productLabel: "LAP",
  employmentType: "self-employed-business",
  constitution: "proprietorship",
  contactChannelPolicy: "compass_public",
  existingFacility: true,
  securedFacility: true,
  masterRecords,
});
assert.equal(lap.some((item) => item.typeRef === "doc:pan"), true);
assert.equal(lap.some((item) => item.typeRef === "doc:aadhaar"), true);
assert.equal(lap.some((item) => item.typeRef === "doc:bank-statement-12m"), true);
assert.equal(lap.some((item) => item.typeRef === "doc:itr-computation-2y"), true);
assert.equal(lap.some((item) => item.typeRef === "doc:financials-2y"), true);
assert.equal(lap.some((item) => item.typeRef === "doc:property-ownership"), true);
assert.equal(lap.some((item) => item.typeRef === "doc:shop-act"), true);

const salariedLap = generateOpportunityLod({
  productLabel: "LAP",
  employmentType: "salaried",
  contactChannelPolicy: "compass_public",
  securedFacility: true,
  masterRecords,
});
assert.equal(salariedLap.some((item) => item.typeRef === "doc:salary-slip"), true);
assert.equal(salariedLap.some((item) => item.typeRef === "doc:itr-computation-2y"), false);
assert.equal(salariedLap.some((item) => item.typeRef === "doc:financials-2y"), false);
assert.equal(salariedLap.some((item) => item.typeRef === "doc:property-ownership"), true);

const wcUnsecured = generateOpportunityLod({
  productLabel: "WORKING_CAPITAL_UNSECURED",
  employmentType: "self-employed-business",
  constitution: "partnership",
  contactChannelPolicy: "compass_public",
  existingFacility: false,
  securedFacility: false,
  masterRecords,
});
assert.equal(wcUnsecured.some((item) => item.typeRef === "doc:property-ownership"), false);
assert.equal(wcUnsecured.some((item) => item.typeRef === "doc:itr-computation-3y"), true);
assert.equal(wcUnsecured.some((item) => item.typeRef === "doc:partnership-deed"), true);

const wcSecured = generateOpportunityLod({
  productLabel: "WORKING_CAPITAL_SECURED",
  employmentType: "self-employed-business",
  constitution: "private_limited",
  contactChannelPolicy: "compass_public",
  existingFacility: true,
  securedFacility: true,
  gstApplicable: true,
  masterRecords,
});
assert.equal(wcSecured.some((item) => item.typeRef === "doc:property-ownership"), true);
assert.equal(wcSecured.some((item) => item.typeRef === "doc:cc-od-statement-12m"), true);
assert.equal(wcSecured.find((item) => item.typeRef === "doc:gst-returns-12m")?.mandatory, true);

console.log("LAP_WC_INITIAL_LOD: PASS");
