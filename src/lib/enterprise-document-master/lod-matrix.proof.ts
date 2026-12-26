import assert from "node:assert/strict";
import { generateOpportunityLod } from "@/lib/document-requests/generate-lod";
import { buildCertifiedDocumentMasterSeed } from "@/lib/enterprise-document-master/seed-from-edie";

const masterRecords = buildCertifiedDocumentMasterSeed();

function refs(input: Parameters<typeof generateOpportunityLod>[0]) {
  return generateOpportunityLod({ ...input, masterRecords, contactChannelPolicy: "compass_public" }).map(
    (item) => item.typeRef,
  );
}

const panBank = (list: string[]) =>
  list.includes("doc:pan") && (list.includes("doc:bank-statement") || list.includes("doc:bank-statement-12m"));

const salariedPl = refs({ productLabel: "PERSONAL_LOAN", employmentType: "salaried" });
assert.equal(panBank(salariedPl), true);
assert.equal(salariedPl.includes("doc:salary-slip"), true);
assert.equal(salariedPl.includes("doc:property-ownership"), false);
assert.equal(salariedPl.includes("doc:financials-2y"), false);

const salariedHl = refs({ productLabel: "HOME_LOAN", employmentType: "salaried" });
assert.equal(panBank(salariedHl), true);
assert.equal(salariedHl.includes("doc:salary-slip"), true);

const salariedLap = refs({ productLabel: "LAP", employmentType: "salaried" });
assert.equal(panBank(salariedLap), true);
assert.equal(salariedLap.includes("doc:salary-slip"), true);
assert.equal(salariedLap.includes("doc:itr-computation-2y"), false);
assert.equal(salariedLap.includes("doc:financials-2y"), false);
assert.equal(salariedLap.includes("doc:property-ownership"), true);

const seLap = refs({
  productLabel: "LAP",
  employmentType: "self-employed-business",
  constitution: "partnership",
});
assert.equal(seLap.includes("doc:partnership-deed"), true);
assert.equal(seLap.includes("doc:property-ownership"), true);
assert.equal(seLap.includes("doc:itr-computation-2y"), true);

const seUbl = refs({
  productLabel: "BUSINESS_LOAN_UNSECURED",
  employmentType: "self-employed-business",
  constitution: "private_limited",
});
assert.equal(seUbl.includes("doc:property-ownership"), false);
assert.equal(seUbl.includes("doc:property-folder"), false);
assert.equal(seUbl.includes("doc:coi"), true);

const hlBt = refs({
  productLabel: "HOME_LOAN_BT",
  employmentType: "salaried",
  transactionType: "balance_transfer",
});
assert.equal(hlBt.includes("doc:bt-sanction-letter"), true);

const custom = generateOpportunityLod({
  productLabel: "PERSONAL_LOAN",
  employmentType: "salaried",
  contactChannelPolicy: "compass_public",
  masterRecords: [
    ...masterRecords,
    {
      code: "doc:contract-letter",
      label: "Contract Letter",
      category: "legal",
      enabled: true,
      status: "active",
      masterScope: "loan",
      mandatory: true,
      applicableProductCodes: ["PERSONAL_LOAN"],
      applicableBorrowerProfiles: ["salaried"],
      applicableConstitutions: [],
      applicabilityAllProducts: false,
      applicabilityAllBorrowerProfiles: false,
      applicabilityAllConstitutions: true,
      lodRules: { optional: false },
    },
  ],
});
assert.equal(custom.some((item) => item.typeRef === "doc:contract-letter"), true);

console.log("DOCUMENT_MASTER_LOD_MATRIX: PASS");
