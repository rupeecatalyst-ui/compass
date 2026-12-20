import assert from "node:assert/strict";
import { approvedCommercialScoringContract } from "@/lib/commercial-intelligence/scoring-configuration";
import { assessEducationLoanFinancial } from "@/lib/governed-customer-questionnaire/education-loan-financial";
import { unsecuredBusinessLoanLocalProgrammes } from "@/lib/governed-customer-questionnaire/unsecured-business-loan-fixtures";

const base = unsecuredBusinessLoanLocalProgrammes()[0]?.programme;
if (!base) throw new Error("missing fixture");
const contract = approvedCommercialScoringContract("EDUCATION_LOAN", "unsecured");
if (!contract) throw new Error("missing contract");

const missingPolicy = assessEducationLoanFinancial({
  employmentType: "salaried",
  salariedIncome: "80000",
  assessedBusinessIncome: null,
  existingObligations: "0",
  programme: { ...base, productCode: "EDUCATION_LOAN", maxDbrExact: null, minIncomeExact: null },
  security: "unsecured",
  contract,
});
assert.equal(missingPolicy.status, "pending");

const salaried = assessEducationLoanFinancial({
  employmentType: "salaried",
  salariedIncome: "80000",
  assessedBusinessIncome: null,
  existingObligations: "10000",
  programme: { ...base, productCode: "EDUCATION_LOAN", maxDbrExact: "50", minIncomeExact: null },
  security: "unsecured",
  contract,
});
assert.equal(salaried.status, "scored");

const turnoverOnly = assessEducationLoanFinancial({
  employmentType: "self_employed",
  salariedIncome: null,
  assessedBusinessIncome: null,
  existingObligations: "0",
  programme: { ...base, productCode: "EDUCATION_LOAN", maxDbrExact: "50", minIncomeExact: null },
  security: "unsecured",
  contract,
});
assert.equal(turnoverOnly.status, "pending");

console.log("EDUCATION_LOAN_FINANCIAL: PASS");
