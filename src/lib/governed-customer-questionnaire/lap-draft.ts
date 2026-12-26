import type { JourneyCondition, JourneyDraft, JourneyFieldDraft } from "@/lib/product-journey/publication";
import { ECM_NATURE_OF_BUSINESS_OPTIONS } from "@/constants/enterprise-company-master";
import { PROGRAMME_EMPLOYMENT_TYPES, PROGRAMME_LEGAL_CONSTITUTIONS } from "@/constants/product-programme-operations/controlled-masters";
import { CIBIL_BAND_OPTIONS } from "@/lib/governed-customer-questionnaire/cibil-band";
import { DELAYED_EMI_OPTIONS, REPAYMENT_OPTIONS } from "@/lib/governed-customer-questionnaire/personal-loan-draft";
import { LAP_PUBLIC_DISCOVERY } from "@/lib/lap-assessment";

export const LAP_BINDINGS: Record<string, string> = {
  mobile: "identity",
  displayName: "identity",
  employmentTypeCode: "captured_not_consumed",
  monthlyIncomeLabel: "monthlyIncome",
  businessConstitution: "legalConstitution",
  natureOfBusiness: "natureOfBusiness",
  natureOfBusinessOther: "captured_not_consumed",
  businessVintageYears: "businessVintageMonths",
  annualTurnover: "annualTurnover",
  propertyType: "propertyCategory",
  propertyOccupancy: "propertyOccupancy",
  propertyCity: "geographyCity",
  propertyMarketValue: "propertyValue",
  existingMortgage: "existingMortgage",
  currentLendingInstitution: "existingLender",
  outstandingLoanAmount: "outstandingPrincipal",
  fundingIntent: "transactionType",
  freshFunding: "requestedAmount",
  additionalFunding: "requestedAdditionalFunding",
  cibilBand: "cibilScore",
  repaymentHistory: "repaymentHistory",
  delayedEmiCount: "delayedEmiCount",
};

const NATURE_LABELS: Record<string, string> = {
  trading: "Trading / Wholesale / Distribution",
  manufacturing: "Manufacturing",
  retail: "Retail Business",
  "professional-services": "Professional Services",
  services: "Service Industry",
  construction: "Construction / Infrastructure",
  "real-estate": "Real Estate / Property Development",
  "export-import": "Import / Export",
  "information-technology": "IT / Technology",
  "logistics-transport": "Transport / Logistics",
  hospitality: "Hospitality / Restaurants",
  healthcare: "Healthcare / Pharmaceuticals",
  education: "Education",
  "financial-services": "Financial Services",
  agriculture: "Agriculture / Allied Activities",
  other: "Other (specify)",
};

const masterIds = new Set<string>(ECM_NATURE_OF_BUSINESS_OPTIONS.map((option) => option.id));
export const LAP_NATURE_OPTIONS = Object.entries(NATURE_LABELS).map(([value, label]) => {
  if (!masterIds.has(value)) throw new Error(`NATURE_MASTER_MISSING:${value}`);
  return { value, label };
});

function oneOf(fieldId: string, values: string[]): JourneyCondition {
  if (values.length === 1) return { op: "equals", fieldId, value: values[0] };
  return { op: "or", conditions: values.map((value) => ({ op: "equals", fieldId, value })) };
}

const notSalaried: JourneyCondition = oneOf("employmentTypeCode", [
  "self-employed-professional",
  "self-employed-business",
]);
const salariedOnly: JourneyCondition = { op: "equals", fieldId: "employmentTypeCode", value: "salaried" };

const LAP_CONSTITUTION_IDS = [
  "individual",
  "proprietorship",
  "partnership",
  "llp",
  "private_limited",
  "public_limited",
  "other_approved",
] as const;

const LAP_CONSTITUTION_LABELS: Record<(typeof LAP_CONSTITUTION_IDS)[number], string> = {
  individual: "Individual / Self-employed Professional",
  proprietorship: "Sole Proprietorship",
  partnership: "Partnership Firm",
  llp: "LLP",
  private_limited: "Private Limited Company",
  public_limited: "Public Limited Company",
  other_approved: "Other",
};

export const LAP_CONSTITUTION_OPTIONS = LAP_CONSTITUTION_IDS.map((id) => {
  const master = PROGRAMME_LEGAL_CONSTITUTIONS.find((row) => row.id === id);
  if (!master) throw new Error(`CONSTITUTION_MASTER_MISSING:${id}`);
  return { value: master.id, label: LAP_CONSTITUTION_LABELS[id] };
});

const EMPLOYMENT_OPTIONS = PROGRAMME_EMPLOYMENT_TYPES.filter((row) => row.id !== "not_applicable").map((row) => ({
  value: row.id,
  label: row.label,
}));

function field(input: JourneyFieldDraft): JourneyFieldDraft {
  return input;
}

export function lapJourneyDraft(): JourneyDraft {
  const minimum = Number(LAP_PUBLIC_DISCOVERY.min);
  const maximum = Number(LAP_PUBLIC_DISCOVERY.max);
  return {
    productCode: "LAP",
    productLabel: "Loan Against Property",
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
    sourceReference: "local-unpublished-lap",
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
      field({ fieldId: "mobile", stageId: "mobile", label: "What is your mobile number?", fieldType: "mobile", required: true, sequence: 10, purpose: "identity" }),
      field({ fieldId: "displayName", stageId: "name", label: "What is your full name?", fieldType: "short_text", required: true, sequence: 20, purpose: "identity" }),
      field({
        fieldId: "employmentTypeCode",
        stageId: "questions",
        label: "What is your employment type?",
        fieldType: "single_select",
        required: true,
        sequence: 25,
        purpose: "recommendation",
        options: EMPLOYMENT_OPTIONS,
      }),
      field({
        fieldId: "monthlyIncomeLabel",
        stageId: "questions",
        label: "What is your monthly income?",
        fieldType: "currency",
        required: false,
        sequence: 27,
        purpose: "recommendation",
        visibleWhen: salariedOnly,
        requiredWhen: salariedOnly,
      }),
      field({
        fieldId: "businessConstitution",
        stageId: "questions",
        label: "What is your business constitution?",
        fieldType: "single_select",
        required: false,
        sequence: 30,
        purpose: "recommendation",
        options: LAP_CONSTITUTION_OPTIONS,
        visibleWhen: notSalaried,
        requiredWhen: notSalaried,
      }),
      field({
        fieldId: "natureOfBusiness",
        stageId: "questions",
        label: "What is the nature of your business?",
        fieldType: "single_select",
        required: false,
        sequence: 40,
        purpose: "recommendation",
        options: LAP_NATURE_OPTIONS,
        visibleWhen: notSalaried,
        requiredWhen: notSalaried,
      }),
      field({
        fieldId: "natureOfBusinessOther",
        stageId: "questions",
        label: "Please specify the nature of your business",
        fieldType: "short_text",
        required: false,
        sequence: 45,
        purpose: "recommendation",
        visibleWhen: { op: "and", conditions: [notSalaried, oneOf("natureOfBusiness", ["other"])] },
        requiredWhen: { op: "and", conditions: [notSalaried, oneOf("natureOfBusiness", ["other"])] },
      }),
      field({
        fieldId: "businessVintageYears",
        stageId: "questions",
        label: "How many years have you been in business?",
        helpText: "Completed years.",
        fieldType: "number",
        required: false,
        sequence: 50,
        purpose: "recommendation",
        visibleWhen: notSalaried,
        requiredWhen: notSalaried,
      }),
      field({
        fieldId: "annualTurnover",
        stageId: "questions",
        label: "What is your annual business turnover?",
        helpText: "Turnover is not converted into monthly income or profit.",
        fieldType: "currency",
        required: false,
        sequence: 60,
        purpose: "recommendation",
        visibleWhen: notSalaried,
        requiredWhen: notSalaried,
      }),
      field({
        fieldId: "propertyType",
        stageId: "questions",
        label: "What type of property would you like to mortgage?",
        fieldType: "single_select",
        required: true,
        sequence: 70,
        purpose: "recommendation",
        options: [
          { value: "residential", label: "Residential Property" },
          { value: "commercial", label: "Commercial Property" },
          { value: "industrial", label: "Industrial Property" },
          { value: "plot", label: "Land / Plot" },
          { value: "mixed_use", label: "Mixed-use Property" },
          { value: "other_property", label: "Other Property" },
        ],
      }),
      field({
        fieldId: "propertyOccupancy",
        stageId: "questions",
        label: "What is the current occupancy of your property?",
        fieldType: "single_select",
        required: true,
        sequence: 80,
        purpose: "recommendation",
        options: [
          { value: "self_occupied", label: "Self-occupied / Self-use" },
          { value: "rented", label: "Rented / Leased" },
          { value: "vacant", label: "Vacant" },
          { value: "partial", label: "Partially Self-occupied and Partially Rented" },
        ],
      }),
      field({
        fieldId: "propertyCity",
        stageId: "questions",
        label: "Where is your property located?",
        fieldType: "location",
        required: true,
        sequence: 90,
        purpose: "recommendation",
      }),
      field({
        fieldId: "propertyMarketValue",
        stageId: "questions",
        label: "What is the estimated market value of your property?",
        fieldType: "currency",
        required: true,
        sequence: 100,
        purpose: "recommendation",
      }),
      field({
        fieldId: "existingMortgage",
        stageId: "questions",
        label: "Is there an existing loan against this property?",
        fieldType: "single_select",
        required: true,
        sequence: 110,
        purpose: "recommendation",
        options: [
          { value: "no", label: "No — Property is mortgage-free" },
          { value: "yes", label: "Yes — Property is already mortgaged" },
        ],
      }),
      field({
        fieldId: "currentLendingInstitution",
        stageId: "questions",
        label: "Who is your current lender?",
        fieldType: "short_text",
        required: true,
        sequence: 120,
        purpose: "recommendation",
        visibleWhen: oneOf("existingMortgage", ["yes"]),
        requiredWhen: oneOf("existingMortgage", ["yes"]),
      }),
      field({
        fieldId: "outstandingLoanAmount",
        stageId: "questions",
        label: "What is your outstanding loan amount?",
        fieldType: "currency",
        required: true,
        sequence: 130,
        purpose: "recommendation",
        visibleWhen: oneOf("existingMortgage", ["yes"]),
        requiredWhen: oneOf("existingMortgage", ["yes"]),
      }),
      field({
        fieldId: "fundingIntent",
        stageId: "questions",
        label: "What is your funding requirement?",
        fieldType: "single_select",
        required: true,
        sequence: 140,
        purpose: "recommendation",
        options: [
          { value: "balance_transfer", label: "Transfer my existing loan" },
          { value: "balance_transfer_top_up", label: "Transfer my existing loan with additional funding" },
        ],
        visibleWhen: oneOf("existingMortgage", ["yes"]),
        requiredWhen: oneOf("existingMortgage", ["yes"]),
      }),
      field({
        fieldId: "freshFunding",
        stageId: "questions",
        label: "How much funding do you require?",
        fieldType: "currency",
        required: true,
        sequence: 150,
        purpose: "recommendation",
        min: minimum,
        max: maximum,
        visibleWhen: oneOf("existingMortgage", ["no"]),
        requiredWhen: oneOf("existingMortgage", ["no"]),
      }),
      field({
        fieldId: "additionalFunding",
        stageId: "questions",
        label: "How much additional funding do you require?",
        fieldType: "currency",
        required: true,
        sequence: 160,
        purpose: "recommendation",
        min: minimum,
        max: maximum,
        visibleWhen: oneOf("fundingIntent", ["balance_transfer_top_up"]),
        requiredWhen: oneOf("fundingIntent", ["balance_transfer_top_up"]),
      }),
      field({
        fieldId: "cibilBand",
        stageId: "questions",
        label: "What is your CIBIL score?",
        fieldType: "single_select",
        required: true,
        sequence: 170,
        purpose: "recommendation",
        options: CIBIL_BAND_OPTIONS.map((option) => ({ value: option.value, label: option.label })),
      }),
      field({
        fieldId: "repaymentHistory",
        stageId: "questions",
        label: "How has your loan repayment history been?",
        fieldType: "single_select",
        required: true,
        sequence: 180,
        purpose: "recommendation",
        options: REPAYMENT_OPTIONS,
      }),
      field({
        fieldId: "delayedEmiCount",
        stageId: "questions",
        label: "How many EMIs have been delayed in the last 12 months?",
        fieldType: "single_select",
        required: true,
        sequence: 190,
        purpose: "recommendation",
        options: DELAYED_EMI_OPTIONS,
        visibleWhen: oneOf("repaymentHistory", ["occasional", "irregular"]),
        requiredWhen: oneOf("repaymentHistory", ["occasional", "irregular"]),
      }),
    ],
  };
}
