import assert from "node:assert/strict";
import { evaluateProgrammeCompleteness } from "@/lib/product-programme-operations/completeness";
import type { StructuredProgrammePayload } from "@/types/product-programme-operations";

function base(overrides: Partial<StructuredProgrammePayload>): StructuredProgrammePayload {
  return {
    lenderId: "lender",
    productCode: "HOME_LOAN",
    code: "HL",
    label: "Home Loan",
    employmentTypes: ["salaried"],
    legalConstitutions: ["individual"],
    residencyEligibility: ["resident"],
    minLoanAmountExact: "2500000.00",
    maxLoanAmountExact: "1000000000.00",
    minRoiExact: "7.45",
    rateType: "floating",
    benchmarkCode: "repo",
    minCibil: 700,
    minAge: 21,
    maxAge: 75,
    minTenureMonths: 36,
    maxTenureMonths: 360,
    geographyStates: ["PAN_INDIA"],
    policyVersionId: "policy",
    requiredDocumentTypeIds: ["doc:pan"],
    requiredDocuments: [],
    effectiveFrom: "2026-12-20",
    reviewAt: "2027-12-20",
    minIncomeExact: "30000.00",
    incomeAssessmentMethods: ["salary"],
    propertyCategories: ["residential"],
    constructionStatuses: ["ready"],
    propertyTypes: [],
    transactionTypes: [],
    ...overrides,
  } as StructuredProgrammePayload;
}

const homeLoan = evaluateProgrammeCompleteness(base({}));
assert.equal(homeLoan.complete, true);

const education = evaluateProgrammeCompleteness(base({
  productCode: "EDUCATION_LOAN",
  employmentTypes: ["salaried", "self-employed-business"],
  minIncomeExact: null,
  incomeAssessmentMethods: ["salary", "itr"],
  minCibil: 650,
  maxAge: 70,
  minTenureMonths: 12,
  maxTenureMonths: 180,
  maxLtvExact: "75.00",
  propertyCategories: ["residential"],
  constructionStatuses: ["ready"],
}));
assert.equal(education.errors.some((error) => error.field === "minIncomeExact"), false);

const lap = evaluateProgrammeCompleteness(base({
  productCode: "LAP",
  employmentTypes: ["self-employed-business"],
  minIncomeExact: null,
  incomeAssessmentMethods: ["itr", "banking"],
  minCibil: 650,
  maxAge: 70,
  maxTenureMonths: 180,
  maxLtvExact: "75.00",
  propertyCategories: ["residential", "commercial"],
  constructionStatuses: ["ready"],
}));
assert.equal(lap.errors.some((error) => error.field === "minIncomeExact"), false);

const workingCapital = evaluateProgrammeCompleteness(base({
  productCode: "WORKING_CAPITAL_SECURED",
  employmentTypes: ["self-employed-business"],
  minIncomeExact: null,
  incomeAssessmentMethods: ["itr", "banking"],
  minCibil: null,
  minAge: null,
  maxAge: null,
  minTenureMonths: null,
  maxTenureMonths: null,
  maxLtvExact: null,
  propertyCategories: ["residential"],
  constructionStatuses: [],
  requiredDocumentTypeIds: [],
}));
assert.equal(workingCapital.errors.some((error) => error.field === "minCibil"), false);
assert.equal(workingCapital.errors.some((error) => error.field === "minTenureMonths"), false);
assert.equal(workingCapital.errors.some((error) => error.field === "constructionStatuses"), false);
assert.equal(workingCapital.errors.some((error) => error.field === "minIncomeExact"), false);
assert.equal(workingCapital.errors.some((error) => error.field === "maxLtvExact"), false);
assert.equal(workingCapital.errors.some((error) => error.field === "requiredDocumentTypeIds"), false);

console.log("PROGRAMME_COMPLETENESS: PASS");
