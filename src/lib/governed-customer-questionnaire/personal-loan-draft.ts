import type { JourneyCondition, JourneyDraft, JourneyFieldDraft } from "@/lib/product-journey/publication";
import { CIBIL_BAND_OPTIONS } from "@/lib/governed-customer-questionnaire/cibil-band";
import { PERSONAL_LOAN_PUBLIC_DISCOVERY } from "@/lib/personal-loan-assessment";

export const PERSONAL_LOAN_PUBLIC_EMPLOYMENT_HIDDEN = "salaried";

export const PERSONAL_LOAN_BINDINGS: Record<string, string> = {
  mobile: "identity",
  displayName: "identity",
  ageYears: "ageYears",
  organisationType: "organisationClassification",
  totalWorkExperienceYears: "totalWorkExperienceMonths",
  currentOrganisationExperienceYears: "currentOrganisationExperienceMonths",
  netMonthlySalary: "monthlyIncome",
  residenceCity: "geographyCity",
  residenceAccommodation: "residenceClassification",
  fundingRequirement: "requestedAmount",
  salariedScopeConfirmation: "captured_not_consumed",
  existingMonthlyEmi: "existingMonthlyObligations",
  cibilBand: "cibilScore",
  repaymentHistory: "repaymentHistory",
  delayedEmiCount: "delayedEmiCount",
};

const ORGANISATION_OPTIONS = [
  { value: "government", label: "Government Organisation" },
  { value: "psu", label: "Public Sector Undertaking (PSU)" },
  { value: "mnc", label: "Multinational Company (MNC)" },
  { value: "public_limited", label: "Public Limited Company" },
  { value: "private_limited", label: "Private Limited Company" },
  { value: "proprietorship_partnership", label: "Proprietorship / Partnership Firm" },
  { value: "llp", label: "Limited Liability Partnership (LLP)" },
  { value: "other_organisation", label: "Other Organisation" },
];

const RESIDENCE_OPTIONS = [
  { value: "self_owned", label: "Self-owned Residence" },
  { value: "parent_owned", label: "Parent-owned Residence" },
  { value: "spouse_owned", label: "Spouse-owned Residence" },
  { value: "rented", label: "Rented Residence" },
  { value: "company_provided", label: "Company-provided Accommodation" },
  { value: "other_family_owned", label: "Other Family-owned Residence" },
  { value: "paying_guest", label: "Paying Guest / Hostel Accommodation" },
  { value: "other_accommodation", label: "Other Accommodation" },
];

export const REPAYMENT_OPTIONS = [
  { value: "all_on_time", label: "All repayments on time" },
  { value: "occasional", label: "Occasional delayed repayments" },
  { value: "irregular", label: "Irregular repayments" },
  { value: "no_existing_loans", label: "No existing or previous loans" },
];

export const DELAYED_EMI_OPTIONS = [
  { value: "1", label: "1 EMI" },
  { value: "2", label: "2 EMIs" },
  { value: "3", label: "3 EMIs" },
  { value: "more_than_3", label: "More than 3 EMIs" },
];

function oneOf(fieldId: string, values: string[]): JourneyCondition {
  if (values.length === 1) return { op: "equals", fieldId, value: values[0] };
  return { op: "or", conditions: values.map((value) => ({ op: "equals", fieldId, value })) };
}

function field(input: JourneyFieldDraft): JourneyFieldDraft {
  return input;
}

export function personalLoanJourneyDraft(): JourneyDraft {
  const minimum = Number(PERSONAL_LOAN_PUBLIC_DISCOVERY.min);
  const maximum = Number(PERSONAL_LOAN_PUBLIC_DISCOVERY.max);
  return {
    productCode: "PERSONAL_LOAN",
    productLabel: "Personal Loan",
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
    sourceReference: "local-unpublished-personal-loan",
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
      { stageId: "documents", kind: "documents", label: "Documents", sequence: 80 },
      { stageId: "review", kind: "review", label: "Review", sequence: 90 },
      { stageId: "confirmation", kind: "confirmation", label: "Confirmation", sequence: 100 },
    ],
    fields: [
      field({
        fieldId: "mobile",
        stageId: "mobile",
        label: "What is your mobile number?",
        fieldType: "mobile",
        required: true,
        sequence: 10,
        purpose: "identity",
      }),
      field({
        fieldId: "displayName",
        stageId: "name",
        label: "What is your full name?",
        fieldType: "short_text",
        required: true,
        sequence: 20,
        purpose: "identity",
      }),
      field({
        fieldId: "ageYears",
        stageId: "questions",
        label: "What is your age?",
        fieldType: "number",
        required: true,
        sequence: 30,
        purpose: "recommendation",
      }),
      field({
        fieldId: "organisationType",
        stageId: "questions",
        label: "What type of organisation do you work for?",
        fieldType: "single_select",
        required: true,
        sequence: 40,
        purpose: "recommendation",
        options: ORGANISATION_OPTIONS,
      }),
      field({
        fieldId: "totalWorkExperienceYears",
        stageId: "questions",
        label: "What is your total work experience?",
        helpText: "Completed years. There is no minimum experience requirement on this question.",
        fieldType: "number",
        required: true,
        sequence: 50,
        purpose: "recommendation",
      }),
      field({
        fieldId: "currentOrganisationExperienceYears",
        stageId: "questions",
        label: "How many years have you been working with your current organisation?",
        helpText: "Completed years. This cannot be more than your total work experience.",
        fieldType: "number",
        required: true,
        sequence: 60,
        purpose: "recommendation",
      }),
      field({
        fieldId: "netMonthlySalary",
        stageId: "questions",
        label: "What is your net monthly salary?",
        helpText: "The net salary credited to your bank account.",
        fieldType: "currency",
        required: true,
        sequence: 70,
        purpose: "recommendation",
      }),
      field({
        fieldId: "residenceCity",
        stageId: "questions",
        label: "Which city do you currently reside in?",
        fieldType: "location",
        required: true,
        sequence: 80,
        purpose: "recommendation",
      }),
      field({
        fieldId: "residenceAccommodation",
        stageId: "questions",
        label: "What type of residence do you currently live in?",
        fieldType: "single_select",
        required: true,
        sequence: 90,
        purpose: "recommendation",
        options: RESIDENCE_OPTIONS,
      }),
      field({
        fieldId: "fundingRequirement",
        stageId: "questions",
        label: "How much funding do you require?",
        fieldType: "currency",
        required: true,
        sequence: 100,
        purpose: "recommendation",
        min: minimum,
        max: maximum,
      }),
      field({
        fieldId: "existingMonthlyEmi",
        stageId: "questions",
        label: "What is your total existing monthly EMI amount?",
        helpText: "Enter 0 if you have no EMIs. An unanswered amount is not treated as zero.",
        fieldType: "currency",
        required: true,
        sequence: 110,
        purpose: "recommendation",
      }),
      field({
        fieldId: "cibilBand",
        stageId: "questions",
        label: "What is your CIBIL score?",
        fieldType: "single_select",
        required: true,
        sequence: 120,
        purpose: "recommendation",
        options: CIBIL_BAND_OPTIONS.map((option) => ({ value: option.value, label: option.label })),
      }),
      field({
        fieldId: "repaymentHistory",
        stageId: "questions",
        label: "How has your loan repayment history been?",
        fieldType: "single_select",
        required: true,
        sequence: 130,
        purpose: "recommendation",
        options: REPAYMENT_OPTIONS,
      }),
      field({
        fieldId: "delayedEmiCount",
        stageId: "questions",
        label: "How many EMIs have been delayed in the last 12 months?",
        fieldType: "single_select",
        required: true,
        sequence: 140,
        purpose: "recommendation",
        options: DELAYED_EMI_OPTIONS,
        visibleWhen: oneOf("repaymentHistory", ["occasional", "irregular"]),
        requiredWhen: oneOf("repaymentHistory", ["occasional", "irregular"]),
      }),
    ],
  };
}
