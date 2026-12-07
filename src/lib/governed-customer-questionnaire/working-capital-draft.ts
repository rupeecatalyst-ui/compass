import type { JourneyDraft, JourneyFieldDraft } from "@/lib/product-journey/publication";
import { lapJourneyDraft } from "@/lib/governed-customer-questionnaire/lap-draft";
import { personalLoanJourneyDraft } from "@/lib/governed-customer-questionnaire/personal-loan-draft";
import { WORKING_CAPITAL_PUBLIC_DISCOVERY } from "@/lib/governed-customer-questionnaire/working-capital-policy";

const FACILITY_OPTIONS = [
  { value: "cash_credit", label: "Cash Credit (CC)" },
  { value: "overdraft", label: "Overdraft (OD)" },
  { value: "wcdl", label: "Working Capital Demand Loan (WCDL)" },
  { value: "letter_of_credit", label: "Letter of Credit (LC)" },
  { value: "bank_guarantee", label: "Bank Guarantee (BG)" },
  { value: "term_loan", label: "Term Loan" },
  { value: "bill_discounting", label: "Bill Discounting" },
  { value: "packing_credit", label: "Export Packing Credit" },
  { value: "post_shipment", label: "Post-shipment Finance" },
  { value: "supply_chain", label: "Supply Chain Finance" },
  { value: "other", label: "Other Facility" },
];

const PURPOSE_OPTIONS = [
  { value: "stock", label: "Purchase of stock / inventory" },
  { value: "raw_materials", label: "Purchase of raw materials" },
  { value: "day_to_day", label: "Regular day-to-day working capital requirements" },
  { value: "suppliers", label: "Payment to suppliers / creditors" },
  { value: "receivables", label: "Funding against outstanding receivables" },
  { value: "machinery", label: "Purchase of machinery / equipment" },
  { value: "expansion", label: "Business expansion" },
  { value: "new_orders", label: "Execution of new orders / contracts" },
  { value: "seasonal", label: "Seasonal business requirements" },
  { value: "imports", label: "Import-related funding" },
  { value: "exports", label: "Export-related funding" },
  { value: "project_execution", label: "Project execution" },
  { value: "growth", label: "Additional working capital due to business growth" },
  { value: "refinancing", label: "Refinancing existing business borrowings" },
  { value: "other", label: "Other business requirements" },
];

export const WORKING_CAPITAL_BINDINGS: Record<string, string> = {
  mobile: "identity",
  displayName: "identity",
  businessConstitution: "legalConstitution",
  natureOfBusiness: "natureOfBusiness",
  natureOfBusinessOther: "captured_not_consumed",
  businessVintageYears: "businessVintageMonths",
  businessCity: "geographyCity",
  hasExistingFacilities: "captured_not_consumed",
  existingFacilities: "captured_not_consumed",
  fundingObjective: "captured_not_consumed",
  fundingRequirement: "requestedAmount",
  fundingPurpose: "captured_not_consumed",
  fundingPurposeOther: "captured_not_consumed",
};

function copied(source: JourneyDraft, fieldId: string, patch: Partial<JourneyFieldDraft>): JourneyFieldDraft {
  const found = source.fields.find((field) => field.fieldId === fieldId);
  if (!found) throw new Error(`WORKING_CAPITAL_SOURCE_FIELD_MISSING:${fieldId}`);
  return { ...found, ...patch, options: patch.options ?? found.options };
}

export function workingCapitalJourneyDraft(): JourneyDraft {
  const personal = personalLoanJourneyDraft();
  const lap = lapJourneyDraft();
  const existing = { op: "equals" as const, fieldId: "hasExistingFacilities", value: "yes" };
  return {
    productCode: "WORKING_CAPITAL_SECURED",
    productLabel: "Working Capital",
    lifecycle: "draft",
    previewed: true,
    publiclyEnabled: false,
    advantageEnabled: false,
    recommendationBinding: "governed_chanakya",
    consentVersion: personal.consentVersion,
    lodSource: "opportunity_lod",
    documentCollection: "opportunity_documents",
    confirmation: personal.confirmation,
    sourceReference: "local-unpublished-working-capital",
    mobileCapture: "required",
    otpVerification: "on",
    stages: personal.stages,
    fields: [
      copied(personal, "mobile", { sequence: 10 }),
      copied(personal, "displayName", { sequence: 20 }),
      copied(lap, "businessConstitution", { sequence: 30 }),
      copied(lap, "natureOfBusiness", { sequence: 40 }),
      copied(lap, "natureOfBusinessOther", { sequence: 50 }),
      copied(lap, "businessVintageYears", { sequence: 60 }),
      copied(lap, "propertyCity", {
        fieldId: "businessCity",
        label: "Where is your business located?",
        sequence: 70,
        visibleWhen: undefined,
        requiredWhen: undefined,
      }),
      {
        fieldId: "hasExistingFacilities",
        stageId: "questions",
        label: "Do you currently have any existing business loans or working capital facilities?",
        fieldType: "yes_no",
        required: true,
        sequence: 80,
        purpose: "recommendation",
        options: [
          { value: "yes", label: "Yes" },
          { value: "no", label: "No" },
        ],
      },
      {
        fieldId: "existingFacilities",
        stageId: "questions",
        label: "Who is your existing lender?",
        fieldType: "repeatable_group",
        required: true,
        sequence: 90,
        purpose: "recommendation",
        visibleWhen: existing,
        requiredWhen: existing,
        children: [
          { fieldId: "lenderId", stageId: "questions", label: "Who is your existing lender?", fieldType: "searchable_master", required: true, sequence: 1, purpose: "recommendation" },
          { fieldId: "facilityType", stageId: "questions", label: "What types of facilities are you currently availing?", fieldType: "single_select", required: true, sequence: 2, purpose: "recommendation", options: FACILITY_OPTIONS },
          { fieldId: "sanctionedAmount", stageId: "questions", label: "Sanctioned amount", fieldType: "currency", required: true, sequence: 3, purpose: "recommendation" },
          { fieldId: "outstandingOrUtilisation", stageId: "questions", label: "Outstanding or utilised amount", fieldType: "currency", required: true, sequence: 4, purpose: "recommendation" },
          { fieldId: "rateOrCommission", stageId: "questions", label: "ROI or commission", fieldType: "short_text", required: true, sequence: 5, purpose: "recommendation" },
        ],
      },
      {
        fieldId: "fundingObjective",
        stageId: "questions",
        label: "What would you like to achieve with your working capital facilities?",
        fieldType: "single_select",
        required: true,
        sequence: 100,
        purpose: "recommendation",
        visibleWhen: existing,
        requiredWhen: existing,
        options: [
          { value: "reduce_roi", label: "Reduce my existing rate of interest" },
          { value: "additional_funding", label: "Obtain additional funding" },
          { value: "both", label: "Reduce my rate of interest and obtain additional funding" },
          { value: "retain_institution", label: "Obtain additional funding without changing my existing institution" },
          { value: "explore", label: "Explore the best available opportunities" },
        ],
      },
      {
        fieldId: "fundingRequirement",
        stageId: "questions",
        label: "How much funding do you require?",
        helpText: "Additional funding is captured as the additional amount only.",
        fieldType: "currency",
        required: true,
        sequence: 110,
        purpose: "recommendation",
        min: Number(WORKING_CAPITAL_PUBLIC_DISCOVERY.min),
        max: Number(WORKING_CAPITAL_PUBLIC_DISCOVERY.max),
      },
      {
        fieldId: "fundingPurpose",
        stageId: "questions",
        label: "What is the purpose of your funding requirement?",
        fieldType: "multi_select",
        required: true,
        sequence: 120,
        purpose: "recommendation",
        options: PURPOSE_OPTIONS,
      },
      {
        fieldId: "fundingPurposeOther",
        stageId: "questions",
        label: "Please specify the other business requirement",
        fieldType: "short_text",
        required: true,
        sequence: 130,
        purpose: "recommendation",
        visibleWhen: { op: "contains", fieldId: "fundingPurpose", value: "other" },
        requiredWhen: { op: "contains", fieldId: "fundingPurpose", value: "other" },
      },
    ],
  };
}
