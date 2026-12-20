import assert from "node:assert/strict";
import { assertGovernedQuestionnairePublication } from "@/lib/governed-customer-questionnaire/publication-guard";
import {
  EDUCATION_LOAN_BINDINGS,
  EDUCATION_LOAN_SCORING_WEIGHTS,
  educationLoanJourneyDraft,
} from "@/lib/governed-customer-questionnaire/education-loan-draft";
import { executeEducationLoanJourney } from "@/lib/governed-customer-questionnaire/education-loan-execute";
import { unsecuredBusinessLoanLocalProgrammes } from "@/lib/governed-customer-questionnaire/unsecured-business-loan-fixtures";

const draft = educationLoanJourneyDraft();
assert.equal(assertGovernedQuestionnairePublication(draft, EDUCATION_LOAN_BINDINGS).ok, true);
assert.equal(draft.productCode, "EDUCATION_LOAN");
assert.equal(draft.advantageEnabled, false);
assert.equal(draft.fields.filter((field) => field.fieldId === "productCode").length, 0);
assert.deepEqual(
  draft.fields.find((field) => field.fieldId === "collateralChoice")?.options?.map((option) => option.label),
  [
    "Yes, I would like to offer a property as collateral.",
    "No, I would prefer an unsecured education loan.",
  ],
);
assert.deepEqual(
  draft.fields.find((field) => field.fieldId === "courseType")?.options?.map((option) => option.label),
  [
    "Undergraduate / Bachelor's Degree",
    "Postgraduate / Master's Degree",
    "MBA / Management Programme",
    "Doctorate / PhD",
    "Diploma / Certification",
    "Professional / Vocational Course",
    "Other Course",
  ],
);
assert.equal(draft.fields.find((field) => field.fieldId === "fieldOfStudy")?.options?.some((option) => option.label === "Other — Specify"), true);
assert.deepEqual(draft.fields.map((field) => field.fieldId), [
  "mobile",
  "displayName",
  "ageYears",
  "residenceCity",
  "residenceAccommodation",
  "employmentType",
  "organisationType",
  "totalWorkExperienceYears",
  "currentOrganisationExperienceYears",
  "netMonthlySalary",
  "businessConstitution",
  "natureOfBusiness",
  "natureOfBusinessOther",
  "businessVintageYears",
  "annualTurnover",
  "assessedMonthlyIncome",
  "studyLocation",
  "courseType",
  "fieldOfStudy",
  "fieldOfStudyOther",
  "fundingRequirement",
  "collateralChoice",
  "propertyType",
  "propertyOccupancy",
  "propertyCity",
  "propertyMarketValue",
  "existingMortgage",
  "currentLendingInstitution",
  "outstandingLoanAmount",
  "existingMonthlyEmi",
  "cibilBand",
  "repaymentHistory",
  "delayedEmiCount",
]);
assert.equal(draft.fields.some((field) => /funding intent|funding objective/i.test(field.label)), false);
assert.equal(draft.fields.find((field) => field.fieldId === "fundingRequirement")?.min, 500000);
assert.equal(draft.fields.find((field) => field.fieldId === "fundingRequirement")?.max, 30000000);
assert.equal(EDUCATION_LOAN_SCORING_WEIGHTS.secured.roi + EDUCATION_LOAN_SCORING_WEIGHTS.secured.ltv + EDUCATION_LOAN_SCORING_WEIGHTS.secured.financialAssessment + EDUCATION_LOAN_SCORING_WEIGHTS.secured.cibil + EDUCATION_LOAN_SCORING_WEIGHTS.secured.repaymentHistory, 100);

const salaried = {
  mobile: "9876543210",
  displayName: "Meera Iyer",
  ageYears: "24",
  residenceCity: "Mumbai",
  residenceAccommodation: "rented",
  employmentType: "salaried",
  organisationType: "private_limited",
  totalWorkExperienceYears: "3",
  currentOrganisationExperienceYears: "2",
  netMonthlySalary: "80000",
  studyLocation: "india",
  courseType: "undergraduate",
  fieldOfStudy: "engineering",
  fundingRequirement: "1200000",
  collateralChoice: "no",
  existingMonthlyEmi: "0",
  cibilBand: "band_750_plus",
  repaymentHistory: "all_on_time",
};
const base = unsecuredBusinessLoanLocalProgrammes()[0]?.programme;
if (!base) throw new Error("missing fixture");
const securedProgramme = { ...base, productCode: "EDUCATION_LOAN", code: "EDU-SEC", propertyTypes: ["residential"], propertyCategories: ["residential"], maxLtvExact: "50.00" };
const unsecuredProgramme = { ...base, productCode: "EDUCATION_LOAN", code: "EDU-UNSEC", propertyTypes: ["not_applicable"], propertyCategories: [], maxLtvExact: null };
const result = executeEducationLoanJourney({ answers: salaried, programmes: [securedProgramme, unsecuredProgramme] });
assert.deepEqual(result.errors, []);
assert.equal(result.pending.includes("COURSE_OPTIONS_PENDING"), false);
assert.equal(result.pending.includes("QUESTION_SEQUENCE_PENDING"), false);
assert.deepEqual(result.pending, []);
assert.deepEqual(result.consideredProgrammeIds, ["EDU-UNSEC"]);
assert.equal(result.recommendations.cards.length, 0);
assert.equal(result.recommendations.assistedOffer, null);
assert.equal(result.roiCategoryConfiguration.status, "missing");
assert.equal(result.scoringWeights, null);
assert.equal(result.recommendations.status, "pending");
const belowRange = executeEducationLoanJourney({ answers: { ...salaried, fundingRequirement: "499999" } });
assert.ok(belowRange.errors.includes("OUTSIDE_PUBLIC_DISCOVERY_RANGE"));
assert.equal(belowRange.recommendations.assistedOffer, null);

const cross = executeEducationLoanJourney({ answers: { ...salaried, collateralChoice: "yes", propertyType: "residential", propertyOccupancy: "self_occupied", propertyCity: "Mumbai", propertyMarketValue: "5000000", existingMortgage: "no" }, programmes: [securedProgramme, unsecuredProgramme] });
assert.deepEqual(cross.consideredProgrammeIds, ["EDU-SEC"]);
assert.equal(cross.recommendations.cards.length, 0);
assert.equal(cross.scoringWeights, null);

const income = executeEducationLoanJourney({ answers: { ...salaried, employmentType: "self_employed", netMonthlySalary: "80000" } });
assert.ok(income.errors.includes("SELF_EMPLOYED_INCOME_NOT_AUTHORISED"));
assert.equal(income.recommendations.assistedOffer, null);

console.log("EDUCATION_LOAN_JOURNEY: PASS");
