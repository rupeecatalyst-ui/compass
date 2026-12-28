import assert from "node:assert/strict";
import { calculateMonthlyEmi } from "@/lib/loan-emi-utils";
import { executeLapJourney } from "./lap-execute";
import { lapLocalProgrammes } from "./lap-fixtures";
import { executePersonalLoanJourney } from "./personal-loan-execute";
import { personalLoanLocalProgrammes } from "./personal-loan-fixtures";

const lap = {
  mobile: "9000000002",
  displayName: "Synthetic Tenure",
  employmentTypeCode: "self-employed-business",
  businessConstitution: "proprietorship",
  natureOfBusiness: "manufacturing",
  businessVintageYears: "12",
  annualTurnover: "24000000",
  propertyType: "commercial",
  propertyOccupancy: "self_occupied",
  propertyCity: "Mumbai",
  propertyMarketValue: "15000000",
  existingMortgage: "no",
  freshFunding: "5000000",
  cibilBand: "band_750_plus",
  repaymentHistory: "all_on_time",
};
const commercial = executeLapJourney({ answers: lap, programmes: lapLocalProgrammes() });
assert.ok(commercial.recommendations.cards.length > 0);
for (const card of commercial.recommendations.cards) {
  const assessment = commercial.assessments.find((row) => row.programmeId === card.programmeId)!;
  assert.equal(assessment.policies.find((row) => row.id === "tenure")?.reason, "APPLICABLE_MAX_120");
  assert.equal(card.tenureLabel, "120 months");
  const emi = calculateMonthlyEmi(Number(assessment.collateral.collateralSupportedFunding), Number(assessment.publishedMinRoi), 120)!;
  assert.equal(card.estimatedEmiLabel, `₹${emi.toLocaleString("en-IN")}`);
}
const residential = executeLapJourney({ answers: { ...lap, propertyType: "residential" }, programmes: lapLocalProgrammes() });
assert.ok(residential.recommendations.cards.every((card) => card.tenureLabel === "180 months"));

const personal = {
  mobile: "9000000003",
  displayName: "Synthetic Tenure",
  ageYears: "35",
  organisationType: "private_limited",
  totalWorkExperienceYears: "7",
  currentOrganisationExperienceYears: "3",
  netMonthlySalary: "100000",
  residenceCity: "Mumbai",
  residenceAccommodation: "rented",
  fundingRequirement: "500000",
  existingMonthlyEmi: "10000",
  cibilBand: "band_750_plus",
  repaymentHistory: "all_on_time",
};
for (const [ageYears, months] of [["35", 60], ["57", 36]] as const) {
  const result = executePersonalLoanJourney({ answers: { ...personal, ageYears }, programmes: personalLoanLocalProgrammes() });
  assert.ok(result.recommendations.cards.length > 0, ageYears);
  for (const card of result.recommendations.cards) {
    const assessment = result.assessments.find((row) => row.programmeId === card.programmeId)!;
    assert.equal(assessment.financial.appliedTenureMonths, months);
    assert.equal(card.tenureLabel, `${months} months`);
  }
}

console.log("assessed-tenure-card.proof: ok");
