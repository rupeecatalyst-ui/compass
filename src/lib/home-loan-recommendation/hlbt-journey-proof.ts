import assert from "node:assert/strict";
import { bootstrapProductJourneyFields } from "@/constants/product-journey/bootstrap";
import { insertGovernedHlbtBorrowerProfile, insertGovernedPropertyCity } from "@/lib/product-journey/home-loan-v2-draft";
import { HOME_LOAN_AGE_FIELD_ID, HOME_LOAN_RESIDENCY_FIELD_ID } from "@/lib/compass-customer-gateway/public-programme-match";
import type { PublishedJourneyDefinition } from "@/lib/product-journey/publication";
import { customerInputFromCompassAnswers } from "@/lib/home-loan-recommendation/compass-answers";
import { calculateAdvantageFromSchedule } from "@/lib/compass-advantage/calculate";
import { calculateIndicativeBtSaving } from "@/lib/home-loan-recommendation/bt-journey";
import { calculateSalariedFoir } from "@/lib/home-loan-recommendation/foir";
import {
  decideWelcomeContinuation,
  shouldFlushRememberedWelcome,
} from "../../../compass/src/lib/welcome-continuation";

const homeLoan = bootstrapProductJourneyFields("HOME_LOAN");
const balanceTransfer = bootstrapProductJourneyFields("HOME_LOAN_BT");

assert.equal(
  homeLoan.find((row) => row.fieldId === "assessment:incomeAndObligations.monthlyIncome")?.label,
  "Monthly Income",
);
assert.equal(
  homeLoan.some((row) => row.fieldId === "assessment:balanceTransfer.repaymentTrack"),
  false,
);
assert.equal(
  balanceTransfer.find((row) => row.fieldId === "assessment:incomeAndObligations.monthlyIncome")?.label,
  "What is your monthly salary income?",
);
assert.equal(
  balanceTransfer.find((row) => row.idcKeys?.includes("annualTurnoverLabel"))?.label,
  "What is your annual business turnover?",
);
assert.equal(
  balanceTransfer.find((row) => row.idcKeys?.includes("annualTurnoverLabel"))?.captureStepId,
  "annualTurnover",
);
assert.equal(
  balanceTransfer.find((row) => row.idcKeys?.includes("currentLendingInstitution"))?.label,
  "Who is your current lender?",
);
assert.ok(balanceTransfer.some((row) => row.idcKeys?.includes("repaymentTrack")));
assert.ok(balanceTransfer.some((row) => row.idcKeys?.includes("delayedEmiCount")));
assert.equal(
  balanceTransfer.some((row) => row.idcKeys?.includes("currentRoi") || row.captureStepId === "currentEmi"),
  false,
);
assert.equal(
  balanceTransfer.find((row) => row.fieldId === "assessment:loanRequirement.requestedAmount")?.capture,
  false,
);
assert.equal(
  homeLoan.find((row) => row.fieldId === "assessment:loanRequirement.requestedAmount")?.captureStepId,
  "loanAmount",
);

const salaried = customerInputFromCompassAnswers("home-loan-balance-transfer", {
  incomeType: "salaried",
  monthlyIncome: 100000,
  annualTurnover: 5000000,
  existingEmi: 12000,
  outstandingLoanAmount: 2500000,
  repaymentTrack: "yes",
  delayedEmiCount: 0,
});
assert.equal(salaried.monthlyIncomeRupees, 100000);
assert.equal(salaried.requiredAmountRupees, 2500000);
assert.equal(salaried.existingMonthlyEmiRupees, 12000);
assert.equal(salaried.currentHomeLoanEmiRupees, null);

const selfEmployed = customerInputFromCompassAnswers("home-loan-balance-transfer", {
  incomeType: "self-employed-business",
  monthlyIncome: 100000,
  annualTurnover: 5000000,
});
assert.equal(selfEmployed.employmentFamily, "self_employed");
assert.equal(selfEmployed.monthlyIncomeRupees, null);

const homeLoanSelfEmployed = customerInputFromCompassAnswers("home-loan", {
  incomeType: "self-employed-business",
  monthlyIncome: 100000,
});
assert.equal(homeLoanSelfEmployed.monthlyIncomeRupees, 100000);

const foir = calculateSalariedFoir({
  eligibleMonthlyIncomeRupees: 100000,
  existingMonthlyEmiRupees: 12000,
  proposedMonthlyEmiRupees: 28000,
  replacedHomeLoanEmiRupees: null,
  isBalanceTransfer: true,
  maxFoirPercent: 60,
});
assert.equal(foir.numeratorRupees, 40000);
assert.equal(foir.foirPercent, 40);

const saving = calculateIndicativeBtSaving({
  currentEmiRupees: null,
  remainingTenureMonths: null,
  currentRoiPercent: null,
  proposedEmiRupees: 28000,
});
assert.equal(saving.suppressed, true);
assert.equal(saving.monthlyDifferenceRupees, null);
assert.equal(saving.indicativeSavingRupees, null);

assert.equal(decideWelcomeContinuation({ phase: "loading", advanceInFlight: false }), "remember");
assert.equal(decideWelcomeContinuation({ phase: "ready", advanceInFlight: false }), "advance");
assert.equal(decideWelcomeContinuation({ phase: "ready", advanceInFlight: true }), "ignore");
assert.equal(decideWelcomeContinuation({ phase: "unavailable", advanceInFlight: false }), "unavailable");
function advantageSchedule(productCode: string, percentageRate: string) {
  return {
    productCode,
    versionNumber: 1,
    status: "published" as const,
    advantageActive: true,
    effectiveFrom: "2026-01-01",
    ranges: [
      {
        rangeFromRupees: "0",
        rangeToRupees: "20000000",
        noUpperLimit: false,
        percentageRate,
        active: true,
        displayOrder: 1,
        fixedBenefits: [],
      },
    ],
  };
}

const homeAdvantage = calculateAdvantageFromSchedule({
  schedule: advantageSchedule("HOME_LOAN", "0.003"),
  productCode: "HOME_LOAN",
  requestedLoanAmount: "2500000",
});
const balanceTransferAdvantage = calculateAdvantageFromSchedule({
  schedule: advantageSchedule("HOME_LOAN_BT", "0.003"),
  productCode: "HOME_LOAN_BT",
  requestedLoanAmount: "2500000",
});
assert.equal(homeAdvantage.status, "ready");
assert.equal(balanceTransferAdvantage.percentageBenefitAmount, homeAdvantage.percentageBenefitAmount);
assert.equal(balanceTransferAdvantage.totalAdvantageAmount, homeAdvantage.totalAdvantageAmount);
assert.equal(balanceTransferAdvantage.percentageRate, homeAdvantage.percentageRate);
assert.equal(balanceTransferAdvantage.reason, homeAdvantage.reason);

const differentSchedule = calculateAdvantageFromSchedule({
  schedule: advantageSchedule("HOME_LOAN_BT", "0.004"),
  productCode: "HOME_LOAN_BT",
  requestedLoanAmount: "2500000",
});
assert.notEqual(differentSchedule.percentageBenefitAmount, homeAdvantage.percentageBenefitAmount);

const homeCapped = calculateAdvantageFromSchedule({
  schedule: advantageSchedule("HOME_LOAN", "0.003"),
  productCode: "HOME_LOAN",
  requestedLoanAmount: "5000000",
  calculationBaseAmount: "3000000",
  calculationBaseKind: "tentative_offer",
});
const balanceTransferCapped = calculateAdvantageFromSchedule({
  schedule: advantageSchedule("HOME_LOAN_BT", "0.003"),
  productCode: "HOME_LOAN_BT",
  requestedLoanAmount: "5000000",
  calculationBaseAmount: "3000000",
  calculationBaseKind: "tentative_offer",
});
const homeUncapped = calculateAdvantageFromSchedule({
  schedule: advantageSchedule("HOME_LOAN", "0.003"),
  productCode: "HOME_LOAN",
  requestedLoanAmount: "5000000",
});
assert.equal(homeCapped.status, "ready");
assert.equal(homeCapped.requestedLoanAmount, "5000000");
assert.equal(homeCapped.percentageBenefitAmount, "9000");
assert.equal(homeUncapped.percentageBenefitAmount, "15000");
assert.equal(balanceTransferCapped.percentageBenefitAmount, homeCapped.percentageBenefitAmount);
assert.equal(balanceTransferCapped.totalAdvantageAmount, homeCapped.totalAdvantageAmount);
assert.equal(balanceTransferCapped.requestedLoanAmount, homeCapped.requestedLoanAmount);
assert.equal(balanceTransferCapped.customerExplanation, homeCapped.customerExplanation);
assert.notEqual(homeCapped.percentageBenefitAmount, homeUncapped.percentageBenefitAmount);

const homeMissing = calculateAdvantageFromSchedule({
  schedule: advantageSchedule("HOME_LOAN", "0.003"),
  productCode: "HOME_LOAN",
  requestedLoanAmount: "",
});
const balanceTransferMissing = calculateAdvantageFromSchedule({
  schedule: advantageSchedule("HOME_LOAN_BT", "0.003"),
  productCode: "HOME_LOAN_BT",
  requestedLoanAmount: "",
});
assert.equal(homeMissing.status, "required_inputs_unavailable");
assert.equal(balanceTransferMissing.status, homeMissing.status);

const publishedWithoutCity: PublishedJourneyDefinition = {
  productCode: "HOME_LOAN_BT",
  productLabel: "Home Loan Balance Transfer",
  journeyVersion: 1,
  lifecycle: "published",
  publishedAt: "2026-01-01T00:00:00.000Z",
  effectiveFrom: "2026-01-01T00:00:00.000Z",
  publiclyEnabled: true,
  advantageEnabled: true,
  recommendationBinding: "governed_chanakya",
  consentVersion: "compass-consent-v1",
  lodSource: "opportunity_lod",
  confirmation: { title: "Received", body: "Received" },
  stages: [{ stageId: "recommendation", kind: "recommendation", label: "Recommendation", sequence: 1 }],
  fields: [
    {
      fieldId: "constructionStatus",
      stageId: "recommendation",
      label: "Property Type / Construction",
      fieldType: "single_select",
      required: true,
      sequence: 1,
      purpose: "recommendation",
    },
    {
      fieldId: "propertyValueLabel",
      stageId: "recommendation",
      label: "Property Value",
      fieldType: "short_text",
      required: false,
      sequence: 2,
      purpose: "recommendation",
    },
  ],
};
assert.equal(
  balanceTransfer.find((row) => row.fieldId === "propertyCity")?.capture,
  true,
);
const withCity = insertGovernedPropertyCity(publishedWithoutCity);
assert.deepEqual(
  withCity.fields.map((field) => field.fieldId),
  ["constructionStatus", "propertyCity", "propertyValueLabel"],
);
assert.equal(withCity.fields.find((field) => field.fieldId === "propertyCity")?.fieldType, "location");
assert.equal(withCity.advantageEnabled, true);
assert.deepEqual(
  insertGovernedPropertyCity({ ...publishedWithoutCity, fields: withCity.fields }).fields.map((field) => field.fieldId),
  ["constructionStatus", "propertyCity", "propertyValueLabel"],
);

const publishedWithoutProfile: PublishedJourneyDefinition = {
  ...publishedWithoutCity,
  fields: [
    {
      fieldId: "occupation",
      stageId: "recommendation",
      label: "Occupation",
      fieldType: "short_text",
      required: false,
      sequence: 1,
      purpose: "recommendation",
    },
    ...publishedWithoutCity.fields,
  ],
};
const withProfile = insertGovernedHlbtBorrowerProfile(publishedWithoutProfile);
assert.deepEqual(withProfile.fields.map((field) => field.fieldId), [
  "occupation",
  HOME_LOAN_AGE_FIELD_ID,
  HOME_LOAN_RESIDENCY_FIELD_ID,
  "constructionStatus",
  "propertyCity",
  "propertyValueLabel",
]);
assert.equal(withProfile.fields.find((field) => field.fieldId === HOME_LOAN_AGE_FIELD_ID)?.label, "Your age");
assert.equal(withProfile.fields.find((field) => field.fieldId === HOME_LOAN_RESIDENCY_FIELD_ID)?.label, "Residency status");
assert.equal(withProfile.fields.find((field) => field.fieldId === HOME_LOAN_RESIDENCY_FIELD_ID)?.options?.length, 3);
assert.equal(withProfile.fields.find((field) => field.fieldId === HOME_LOAN_AGE_FIELD_ID)?.stageId, "recommendation");
assert.equal(withProfile.fields.find((field) => field.fieldId === HOME_LOAN_RESIDENCY_FIELD_ID)?.stageId, "recommendation");
assert.equal(withProfile.fields.some((field) => field.fieldId === "currentRoi"), false);
assert.equal(withProfile.advantageEnabled, true);
assert.deepEqual(
  insertGovernedHlbtBorrowerProfile({ ...publishedWithoutProfile, fields: withProfile.fields }).fields.map((field) => field.fieldId),
  withProfile.fields.map((field) => field.fieldId),
);

const applicationStagedHlbt: PublishedJourneyDefinition = {
  ...publishedWithoutProfile,
  stages: [
    { stageId: "recommendation", kind: "questions", label: "Recommendation", sequence: 1 },
    { stageId: "application", kind: "questions", label: "Application", sequence: 2 },
  ],
  fields: [
    {
      fieldId: "employmentTypeCode",
      stageId: "recommendation",
      label: "Employment Type",
      fieldType: "single_select",
      required: true,
      sequence: 1,
      purpose: "recommendation",
    },
    {
      fieldId: "occupation",
      stageId: "application",
      label: "Occupation",
      fieldType: "short_text",
      required: false,
      sequence: 2,
      purpose: "application",
    },
    {
      fieldId: "repaymentTrack",
      stageId: "application",
      label: "Have you repaid this home loan on time?",
      fieldType: "single_select",
      required: true,
      sequence: 3,
      purpose: "application",
    },
    ...publishedWithoutCity.fields,
  ],
};
const restoredApplicationStage = insertGovernedHlbtBorrowerProfile(applicationStagedHlbt);
assert.equal(restoredApplicationStage.fields.find((field) => field.fieldId === "occupation")?.stageId, "recommendation");
assert.equal(restoredApplicationStage.fields.find((field) => field.fieldId === HOME_LOAN_AGE_FIELD_ID)?.stageId, "recommendation");
assert.equal(restoredApplicationStage.fields.find((field) => field.fieldId === HOME_LOAN_RESIDENCY_FIELD_ID)?.stageId, "recommendation");
assert.equal(restoredApplicationStage.fields.find((field) => field.fieldId === "repaymentTrack")?.stageId, "recommendation");

assert.equal(shouldFlushRememberedWelcome("ready", true), true);
assert.equal(shouldFlushRememberedWelcome("loading", true), false);

console.log("hlbt-journey-proof: ok");
