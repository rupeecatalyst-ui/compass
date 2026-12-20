import type { JourneyCondition, JourneyDraft, JourneyFieldDraft } from "@/lib/product-journey/publication";
import { lapJourneyDraft } from "@/lib/governed-customer-questionnaire/lap-draft";
import { personalLoanJourneyDraft } from "@/lib/governed-customer-questionnaire/personal-loan-draft";

export const EDUCATION_LOAN_PUBLIC_DISCOVERY = { min: "500000.00", max: "30000000.00" } as const;

export const EDUCATION_LOAN_PENDING: readonly string[] = [];

export const EDUCATION_COURSE_OPTIONS = [
  { value: "undergraduate", label: "Undergraduate / Bachelor's Degree" },
  { value: "postgraduate", label: "Postgraduate / Master's Degree" },
  { value: "mba", label: "MBA / Management Programme" },
  { value: "doctorate", label: "Doctorate / PhD" },
  { value: "diploma", label: "Diploma / Certification" },
  { value: "professional", label: "Professional / Vocational Course" },
  { value: "other_course", label: "Other Course" },
] as const;

export const EDUCATION_FIELD_OPTIONS = [
  { value: "engineering", label: "Engineering / Technology" },
  { value: "medicine", label: "Medicine / Healthcare" },
  { value: "management", label: "Management / Business" },
  { value: "finance", label: "Finance / Commerce" },
  { value: "science", label: "Science / Research" },
  { value: "arts", label: "Arts / Humanities" },
  { value: "law", label: "Law" },
  { value: "computer_science", label: "Computer Science / IT" },
  { value: "aviation", label: "Aviation" },
  { value: "other", label: "Other — Specify" },
] as const;

export const EDUCATION_LOAN_BINDINGS: Record<string, string> = {
  mobile: "identity",
  displayName: "identity",
  ageYears: "ageYears",
  residenceCity: "geographyCity",
  residenceAccommodation: "residenceClassification",
  employmentType: "captured_not_consumed",
  organisationType: "organisationClassification",
  totalWorkExperienceYears: "totalWorkExperienceMonths",
  currentOrganisationExperienceYears: "currentOrganisationExperienceMonths",
  netMonthlySalary: "monthlyIncome",
  businessConstitution: "legalConstitution",
  natureOfBusiness: "natureOfBusiness",
  natureOfBusinessOther: "captured_not_consumed",
  businessVintageYears: "businessVintageMonths",
  annualTurnover: "annualTurnover",
  assessedMonthlyIncome: "monthlyIncome",
  studyLocation: "captured_not_consumed",
  courseType: "captured_not_consumed",
  fieldOfStudy: "captured_not_consumed",
  fieldOfStudyOther: "captured_not_consumed",
  fundingRequirement: "requestedAmount",
  collateralChoice: "captured_not_consumed",
  propertyType: "propertyCategory",
  propertyOccupancy: "propertyOccupancy",
  propertyCity: "geographyCity",
  propertyMarketValue: "propertyValue",
  existingMortgage: "existingMortgage",
  currentLendingInstitution: "existingLender",
  outstandingLoanAmount: "outstandingPrincipal",
  existingMonthlyEmi: "existingMonthlyObligations",
  cibilBand: "cibilScore",
  repaymentHistory: "repaymentHistory",
  delayedEmiCount: "delayedEmiCount",
};

/** Approved weights. These are not a score-conversion curve. */
export const EDUCATION_LOAN_SCORING_WEIGHTS = {
  secured: { roi: 20, ltv: 20, financialAssessment: 20, cibil: 15, repaymentHistory: 25 },
  unsecured: { roi: 20, financialAssessment: 40, cibil: 15, repaymentHistory: 25 },
} as const;

const COLLATERAL_OPTIONS = [
  { value: "yes", label: "Yes, I would like to offer a property as collateral." },
  { value: "no", label: "No, I would prefer an unsecured education loan." },
];

function oneOf(fieldId: string, values: string[]): JourneyCondition {
  if (values.length === 1) return { op: "equals", fieldId, value: values[0] };
  return { op: "or", conditions: values.map((value) => ({ op: "equals", fieldId, value })) };
}

function copied(source: JourneyDraft, fieldId: string, patch: Partial<JourneyFieldDraft>): JourneyFieldDraft {
  const found = source.fields.find((field) => field.fieldId === fieldId);
  if (!found) throw new Error(`EDUCATION_SOURCE_FIELD_MISSING:${fieldId}`);
  return { ...found, ...patch, options: patch.options ?? found.options };
}

export function educationLoanJourneyDraft(): JourneyDraft {
  const personal = personalLoanJourneyDraft();
  const lap = lapJourneyDraft();
  const salaried = oneOf("employmentType", ["salaried"]);
  const selfEmployed = oneOf("employmentType", ["self_employed"]);
  const secured = oneOf("collateralChoice", ["yes"]);
  return {
    productCode: "EDUCATION_LOAN",
    productLabel: "Education Loan",
    lifecycle: "draft",
    previewed: true,
    publiclyEnabled: false,
    advantageEnabled: false,
    recommendationBinding: "governed_chanakya",
    consentVersion: "compass-consent-v1",
    lodSource: "opportunity_lod",
    documentCollection: "opportunity_documents",
    confirmation: personal.confirmation,
    sourceReference: "local-unpublished-education-loan",
    mobileCapture: "required",
    otpVerification: "on",
    stages: personal.stages,
    fields: [
      copied(personal, "mobile", { sequence: 10 }),
      copied(personal, "displayName", { sequence: 20 }),
      copied(personal, "ageYears", { sequence: 30 }),
      copied(personal, "residenceCity", { sequence: 40 }),
      copied(personal, "residenceAccommodation", { sequence: 50 }),
      {
        fieldId: "employmentType",
        stageId: "questions",
        label: "What is the employment type of the earning borrower or co-borrower?",
        fieldType: "single_select",
        required: true,
        sequence: 60,
        purpose: "recommendation",
        options: [
          { value: "salaried", label: "Salaried" },
          { value: "self_employed", label: "Self-employed / Business" },
        ],
      },
      copied(personal, "organisationType", { sequence: 70, visibleWhen: salaried, requiredWhen: salaried }),
      copied(personal, "totalWorkExperienceYears", { sequence: 80, visibleWhen: salaried, requiredWhen: salaried }),
      copied(personal, "currentOrganisationExperienceYears", { sequence: 90, visibleWhen: salaried, requiredWhen: salaried }),
      copied(personal, "netMonthlySalary", {
        sequence: 100,
        visibleWhen: salaried,
        requiredWhen: salaried,
        label: "What is the earning borrower or co-borrower's net monthly salary?",
      }),
      copied(lap, "businessConstitution", { sequence: 110, visibleWhen: selfEmployed, requiredWhen: selfEmployed }),
      copied(lap, "natureOfBusiness", { sequence: 120, visibleWhen: selfEmployed, requiredWhen: selfEmployed }),
      copied(lap, "natureOfBusinessOther", { sequence: 130 }),
      copied(lap, "businessVintageYears", { sequence: 140, visibleWhen: selfEmployed, requiredWhen: selfEmployed }),
      copied(lap, "annualTurnover", { sequence: 150, visibleWhen: selfEmployed, requiredWhen: selfEmployed }),
      {
        fieldId: "assessedMonthlyIncome",
        stageId: "questions",
        label: "What is the earning borrower or co-borrower's assessed monthly business income?",
        fieldType: "currency",
        required: true,
        sequence: 155,
        purpose: "recommendation",
        visibleWhen: selfEmployed,
        requiredWhen: selfEmployed,
      },
      {
        fieldId: "studyLocation",
        stageId: "questions",
        label: "Where would you like to pursue your education?",
        fieldType: "single_select",
        required: true,
        sequence: 160,
        purpose: "recommendation",
        options: [
          { value: "india", label: "India" },
          { value: "overseas", label: "Overseas" },
        ],
      },
      {
        fieldId: "courseType",
        stageId: "questions",
        label: "What type of course would you like to pursue?",
        fieldType: "single_select",
        required: true,
        sequence: 170,
        purpose: "recommendation",
        options: EDUCATION_COURSE_OPTIONS.map((option) => ({ value: option.value, label: option.label })),
      },
      {
        fieldId: "fieldOfStudy",
        stageId: "questions",
        label: "What is your field of study?",
        fieldType: "single_select",
        required: true,
        sequence: 180,
        purpose: "recommendation",
        options: EDUCATION_FIELD_OPTIONS.map((option) => ({ value: option.value, label: option.label })),
      },
      {
        fieldId: "fieldOfStudyOther",
        stageId: "questions",
        label: "Other — Specify",
        fieldType: "short_text",
        required: true,
        sequence: 185,
        purpose: "recommendation",
        visibleWhen: oneOf("fieldOfStudy", ["other"]),
        requiredWhen: oneOf("fieldOfStudy", ["other"]),
      },
      {
        fieldId: "fundingRequirement",
        stageId: "questions",
        label: "How much funding do you require?",
        fieldType: "currency",
        required: true,
        sequence: 190,
        purpose: "recommendation",
        min: Number(EDUCATION_LOAN_PUBLIC_DISCOVERY.min),
        max: Number(EDUCATION_LOAN_PUBLIC_DISCOVERY.max),
      },
      {
        fieldId: "collateralChoice",
        stageId: "questions",
        label: "Would you like to offer a property as collateral for your education loan?",
        fieldType: "single_select",
        required: true,
        sequence: 200,
        purpose: "recommendation",
        options: COLLATERAL_OPTIONS,
      },
      copied(lap, "propertyType", { sequence: 210, visibleWhen: secured, requiredWhen: secured }),
      copied(lap, "propertyOccupancy", { sequence: 220, visibleWhen: secured, requiredWhen: secured }),
      copied(lap, "propertyCity", { sequence: 230, visibleWhen: secured, requiredWhen: secured }),
      copied(lap, "propertyMarketValue", { sequence: 240, visibleWhen: secured, requiredWhen: secured }),
      copied(lap, "existingMortgage", { sequence: 250, visibleWhen: secured, requiredWhen: secured }),
      copied(lap, "currentLendingInstitution", {
        sequence: 260,
        visibleWhen: { op: "and", conditions: [secured, oneOf("existingMortgage", ["yes"])] },
        requiredWhen: { op: "and", conditions: [secured, oneOf("existingMortgage", ["yes"])] },
      }),
      copied(lap, "outstandingLoanAmount", {
        sequence: 270,
        visibleWhen: { op: "and", conditions: [secured, oneOf("existingMortgage", ["yes"])] },
        requiredWhen: { op: "and", conditions: [secured, oneOf("existingMortgage", ["yes"])] },
      }),
      copied(personal, "existingMonthlyEmi", { sequence: 280 }),
      copied(personal, "cibilBand", { sequence: 290 }),
      copied(personal, "repaymentHistory", { sequence: 300 }),
      copied(personal, "delayedEmiCount", { sequence: 310 }),
    ],
  };
}
