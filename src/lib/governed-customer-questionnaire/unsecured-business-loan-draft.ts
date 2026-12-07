import type { JourneyCondition, JourneyDraft, JourneyFieldDraft } from "@/lib/product-journey/publication";
import { CIBIL_BAND_OPTIONS } from "@/lib/governed-customer-questionnaire/cibil-band";
import { DELAYED_EMI_OPTIONS, REPAYMENT_OPTIONS } from "@/lib/governed-customer-questionnaire/personal-loan-draft";
import { LAP_NATURE_OPTIONS } from "@/lib/governed-customer-questionnaire/lap-draft";
import { UNSECURED_BUSINESS_LOAN_PUBLIC_DISCOVERY } from "@/lib/unsecured-business-loan-assessment/calculate";

export const UNSECURED_BUSINESS_LOAN_BINDINGS: Record<string, string> = {
  mobile: "identity",
  displayName: "identity",
  businessConstitution: "legalConstitution",
  natureOfBusiness: "natureOfBusiness",
  natureOfBusinessOther: "captured_not_consumed",
  businessVintageYears: "businessVintageMonths",
  annualTurnover: "annualTurnover",
  businessCity: "geographyCity",
  hasExistingBusinessLoans: "captured_not_consumed",
  existingBusinessLoans: "captured_not_consumed",
  fundingRequirement: "requestedAmount",
  cibilBand: "cibilScore",
  repaymentHistory: "repaymentHistory",
  delayedEmiCount: "delayedEmiCount",
};

const CONSTITUTION_OPTIONS = [
  { value: "individual", label: "Individual / Self-employed Professional" },
  { value: "proprietorship", label: "Sole Proprietorship" },
  { value: "partnership", label: "Partnership Firm" },
  { value: "llp", label: "LLP" },
  { value: "private_limited", label: "Private Limited Company" },
  { value: "public_limited", label: "Public Limited Company" },
  { value: "other_approved", label: "Other" },
];

function oneOf(fieldId: string, values: string[]): JourneyCondition {
  if (values.length === 1) return { op: "equals", fieldId, value: values[0] };
  return { op: "or", conditions: values.map((value) => ({ op: "equals", fieldId, value })) };
}

function field(input: JourneyFieldDraft): JourneyFieldDraft {
  return input;
}

export function unsecuredBusinessLoanJourneyDraft(): JourneyDraft {
  const minimum = Number(UNSECURED_BUSINESS_LOAN_PUBLIC_DISCOVERY.min);
  const maximum = Number(UNSECURED_BUSINESS_LOAN_PUBLIC_DISCOVERY.max);
  return {
    productCode: "BUSINESS_LOAN_UNSECURED",
    productLabel: "Unsecured Business Loan",
    lifecycle: "draft",
    previewed: true,
    publiclyEnabled: false,
    advantageEnabled: false,
    recommendationBinding: "governed_chanakya",
    consentVersion: "compass-consent-v1",
    lodSource: "opportunity_lod",
    documentCollection: "opportunity_documents",
    confirmation: {
      title: "Application received",
      body: "Your application reference is ready. A Rupee Catalyst executive will continue from the documents already requested for this opportunity.",
    },
    mobileCapture: "required",
    otpVerification: "on",
    stages: [
      { stageId: "welcome", kind: "welcome", label: "Let's Begin", sequence: 10 },
      { stageId: "mobile", kind: "mobile", label: "Mobile", sequence: 20 },
      { stageId: "otp", kind: "otp", label: "Verification", sequence: 30 },
      { stageId: "name", kind: "name", label: "Name", sequence: 40 },
      { stageId: "questions", kind: "questions", label: "Your details", sequence: 50 },
      { stageId: "lenders", kind: "lenders", label: "Recommendations", sequence: 60 },
      { stageId: "email", kind: "email", label: "Email", sequence: 70 },
      { stageId: "review", kind: "review", label: "Review", sequence: 80 },
      { stageId: "documents", kind: "documents", label: "Documents", sequence: 90 },
      { stageId: "confirmation", kind: "confirmation", label: "Confirmation", sequence: 100 },
    ],
    fields: [
      field({ fieldId: "mobile", stageId: "mobile", label: "What is your mobile number?", fieldType: "mobile", required: true, sequence: 10, purpose: "identity" }),
      field({ fieldId: "displayName", stageId: "name", label: "What is your full name?", fieldType: "short_text", required: true, sequence: 20, purpose: "identity" }),
      field({ fieldId: "businessConstitution", stageId: "questions", label: "What is your business constitution?", fieldType: "single_select", required: true, sequence: 30, purpose: "recommendation", options: CONSTITUTION_OPTIONS }),
      field({ fieldId: "natureOfBusiness", stageId: "questions", label: "What is the nature of your business?", fieldType: "single_select", required: true, sequence: 40, purpose: "recommendation", options: LAP_NATURE_OPTIONS }),
      field({ fieldId: "natureOfBusinessOther", stageId: "questions", label: "Please specify the nature of your business", fieldType: "short_text", required: true, sequence: 45, purpose: "recommendation", visibleWhen: oneOf("natureOfBusiness", ["other"]), requiredWhen: oneOf("natureOfBusiness", ["other"]) }),
      field({ fieldId: "businessVintageYears", stageId: "questions", label: "How many years have you been in business?", fieldType: "number", required: true, sequence: 50, purpose: "recommendation" }),
      field({ fieldId: "annualTurnover", stageId: "questions", label: "What is your annual business turnover?", fieldType: "currency", required: true, sequence: 60, purpose: "recommendation" }),
      field({ fieldId: "businessCity", stageId: "questions", label: "Where is your business located?", fieldType: "location", required: true, sequence: 70, purpose: "recommendation" }),
      field({ fieldId: "hasExistingBusinessLoans", stageId: "questions", label: "Do you have any existing business loans?", fieldType: "single_select", required: true, sequence: 80, purpose: "recommendation", options: [{ value: "yes", label: "Yes" }, { value: "no", label: "No" }] }),
      field({
        fieldId: "existingBusinessLoans",
        stageId: "questions",
        label: "Who is your existing lender?",
        fieldType: "repeatable_group",
        required: true,
        sequence: 90,
        purpose: "recommendation",
        visibleWhen: oneOf("hasExistingBusinessLoans", ["yes"]),
        requiredWhen: oneOf("hasExistingBusinessLoans", ["yes"]),
        children: [
          field({ fieldId: "lenderId", stageId: "questions", label: "Who is your existing lender?", fieldType: "searchable_master", required: true, sequence: 1, purpose: "recommendation" }),
          field({ fieldId: "originalAmount", stageId: "questions", label: "What is your loan amount?", fieldType: "currency", required: true, sequence: 2, purpose: "recommendation" }),
        ],
      }),
      field({ fieldId: "fundingRequirement", stageId: "questions", label: "How much funding do you require?", fieldType: "currency", required: true, sequence: 100, purpose: "recommendation", min: minimum, max: maximum }),
      field({ fieldId: "cibilBand", stageId: "questions", label: "What is your CIBIL score?", fieldType: "single_select", required: true, sequence: 110, purpose: "recommendation", options: CIBIL_BAND_OPTIONS.map((option) => ({ value: option.value, label: option.label })) }),
      field({ fieldId: "repaymentHistory", stageId: "questions", label: "How has your loan repayment history been?", fieldType: "single_select", required: true, sequence: 120, purpose: "recommendation", options: REPAYMENT_OPTIONS }),
      field({ fieldId: "delayedEmiCount", stageId: "questions", label: "How many EMIs have been delayed in the last 12 months?", fieldType: "single_select", required: true, sequence: 130, purpose: "recommendation", options: DELAYED_EMI_OPTIONS, visibleWhen: oneOf("repaymentHistory", ["occasional", "irregular"]), requiredWhen: oneOf("repaymentHistory", ["occasional", "irregular"]) }),
    ],
  };
}
