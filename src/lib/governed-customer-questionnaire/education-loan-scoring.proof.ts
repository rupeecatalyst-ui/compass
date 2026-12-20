import assert from "node:assert/strict";
import { executeEducationLoanJourney } from "@/lib/governed-customer-questionnaire/education-loan-execute";
import { approvedCommercialScoringContract } from "@/lib/commercial-intelligence/scoring-configuration";
import { unsecuredBusinessLoanLocalProgrammes } from "@/lib/governed-customer-questionnaire/unsecured-business-loan-fixtures";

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
const unsecuredProgramme = {
  ...base,
  productCode: "EDUCATION_LOAN",
  code: "EDU-UNSEC",
  label: "State Bank of India",
  minRoiExact: "10.15",
  minIncomeExact: null,
  propertyTypes: ["not_applicable"],
  propertyCategories: [],
  maxLtvExact: null,
};

const contract = approvedCommercialScoringContract("EDUCATION_LOAN", "unsecured");
if (!contract) throw new Error("missing contract");

const result = executeEducationLoanJourney({
  answers: salaried,
  programmes: [unsecuredProgramme],
  roiCategoryRows: [{
    id: "roi",
    productCode: "EDUCATION_LOAN",
    securityProfile: "unsecured",
    categoryAAtMost: "10.50",
    categoryBAtMost: "13.00",
    lineageId: "roi",
    versionNumber: 1,
    previousVersionId: null,
    lifecycleStatus: "active",
    labelledUnapproved: false,
    simulationOnly: false,
    makerUserId: "maker",
    checkerUserId: "checker",
  }],
  scoringRows: [{
    id: "score",
    productCode: "EDUCATION_LOAN",
    securityProfile: "unsecured",
    contract,
    lineageId: "score",
    versionNumber: 1,
    previousVersionId: null,
    lifecycleStatus: "active",
    labelledUnapproved: false,
    simulationOnly: false,
    makerUserId: "maker",
    checkerUserId: "checker",
    effectiveFrom: "2026-12-19",
  }],
});

assert.equal(result.recommendations.cards.length, 1);
assert.equal(result.recommendations.cards[0]?.interestRateLabel, "10.15%");
assert.equal(result.recommendations.cards[0]?.matchState, undefined);
assert.match(result.recommendations.message, /Preliminary Education Loan guidance/);

console.log("EDUCATION_LOAN_SCORING: PASS");
