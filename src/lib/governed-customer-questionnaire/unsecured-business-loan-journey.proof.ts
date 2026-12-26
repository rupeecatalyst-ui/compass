import assert from "node:assert/strict";
import { assertGovernedQuestionnairePublication } from "@/lib/governed-customer-questionnaire/publication-guard";
import {
  UNSECURED_BUSINESS_LOAN_BINDINGS,
  unsecuredBusinessLoanJourneyDraft,
} from "@/lib/governed-customer-questionnaire/unsecured-business-loan-draft";
import { validateUnsecuredBusinessLoanAnswers } from "@/lib/governed-customer-questionnaire/unsecured-business-loan-answers";
import { executeUnsecuredBusinessLoanJourney } from "@/lib/governed-customer-questionnaire/unsecured-business-loan-execute";
import { unsecuredBusinessLoanLocalProgrammes } from "@/lib/governed-customer-questionnaire/unsecured-business-loan-fixtures";
import { projectUnsecuredBusinessLoanJourneyConfig } from "@/lib/governed-customer-questionnaire/unsecured-business-loan-project";

const draft = unsecuredBusinessLoanJourneyDraft();
assert.equal(assertGovernedQuestionnairePublication(draft, UNSECURED_BUSINESS_LOAN_BINDINGS).ok, true);
assert.equal(draft.advantageEnabled, false);
assert.ok(
  draft.stages.find((stage) => stage.stageId === "documents")!.sequence <
    draft.stages.find((stage) => stage.stageId === "review")!.sequence,
);
assert.equal(draft.fields.some((field) => field.fieldId === "businessName" || field.fieldId === "companyName" || field.fieldId === "propertyType" || field.fieldId === "netMonthlySalary"), false);
assert.equal(draft.stages.some((stage) => stage.stageId === "companyName"), false);
assert.deepEqual(draft.fields.map((field) => field.label).slice(0, 8), [
  "What is your mobile number?",
  "What is your full name?",
  "What is your business constitution?",
  "What is the nature of your business?",
  "Please specify the nature of your business",
  "How many years have you been in business?",
  "What is your annual business turnover?",
  "Where is your business located?",
]);

const loans = [
  { id: "a", lenderId: "axis-bank", originalAmount: "1000000" },
  { id: "b", lenderId: "hdfc-bank", originalAmount: "2500000" },
  { id: "c", lenderId: "sbi", originalAmount: "700000" },
];
const answers = {
  mobile: "9876543210",
  displayName: "Ravi Shah",
  businessConstitution: "proprietorship",
  natureOfBusiness: "manufacturing",
  businessVintageYears: "8",
  annualTurnover: "12000000",
  businessCity: "Mumbai",
  hasExistingBusinessLoans: "yes",
  existingBusinessLoans: JSON.stringify(loans),
  fundingRequirement: "5000000",
  cibilBand: "band_750_plus",
  repaymentHistory: "all_on_time",
};
const checked = validateUnsecuredBusinessLoanAnswers(answers, "complete");
assert.equal(checked.ok, true);
if (checked.ok) {
  assert.equal(checked.facts.monthlyIncome.state, "missing");
  assert.equal(checked.facts.annualTurnover.value, "12000000.00");
  assert.equal(checked.facts.transactionType.value, "fresh");
  assert.equal(checked.facts.outstandingPrincipal.state, "not_applicable");
  assert.equal(checked.existingLoans.length, 3);
  assert.equal(checked.facts.employmentType.value, "self-employed-business");
}
const result = executeUnsecuredBusinessLoanJourney({ answers, programmes: unsecuredBusinessLoanLocalProgrammes() });
assert.deepEqual(result.errors, []);
assert.deepEqual(result.recommendations.cards.map((card) => card.displayName), ["Axis Bank", "HDFC Bank"]);
assert.equal(result.recommendations.cards[0]?.offerCaption, "Preliminary potential — not a confirmed offer");
assert.equal(result.recommendations.cards[0]?.tentativeOfferRupees, null);
assert.equal(result.recommendations.cards[0]?.tentativeOfferLabel, null);
assert.equal(result.recommendations.cards.every((card) => card.requestedAmountLabel === "₹50,00,000"), true);
assert.equal(checked.ok && checked.facts.requestedAmount.value, "5000000.00");
assert.equal(result.assessments[0]?.financialAssessment, "pending_methodology");
assert.equal(result.assessments[0]?.funding.tentativeEligibleOffer, null);
assert.equal(result.scoring, "FINANCIAL_MINIMUM_NOT_CONFIGURED");

const outside = executeUnsecuredBusinessLoanJourney({ answers: { ...answers, fundingRequirement: "100000" }, programmes: unsecuredBusinessLoanLocalProgrammes() });
assert.ok(outside.errors.includes("OUTSIDE_PUBLIC_DISCOVERY_RANGE"));
assert.equal(outside.recommendations.assistedOffer, null);

const firstTime = validateUnsecuredBusinessLoanAnswers({ ...answers, repaymentHistory: "no_existing_loans" }, "partial");
assert.equal(firstTime.ok, false);

const config = projectUnsecuredBusinessLoanJourneyConfig({
  compassProductCode: "business-loan",
  enterpriseProductCode: "BUSINESS_LOAN_UNSECURED",
  productLabel: "Business Loan",
  transactionType: "fresh",
  isSecured: false,
  borrowerKind: "company",
  otpVerification: "off",
  otpEnabled: false,
});
assert.equal(config.stages.includes("otp"), false);
assert.equal(config.fields.find((field) => field.fieldId === "existingBusinessLoans")?.fieldType, "repeatable");
assert.equal(config.advantageEnabled, false);
assert.equal(config.requestedAmountMax, 50000000);

console.log("UNSECURED_BUSINESS_LOAN_JOURNEY: PASS");
