import type { JourneyCondition, JourneyDraft, JourneyFieldDraft } from "@/lib/product-journey/publication";
import { lapJourneyDraft } from "@/lib/governed-customer-questionnaire/lap-draft";
import { personalLoanJourneyDraft } from "@/lib/governed-customer-questionnaire/personal-loan-draft";
import {
  WORKING_CAPITAL_COLLATERAL_OPTIONS,
  WORKING_CAPITAL_CONDUCT_OPTIONS,
  WORKING_CAPITAL_PUBLIC_DISCOVERY,
  workingCapitalTurnoverQuestionLabels,
} from "@/lib/governed-customer-questionnaire/working-capital-policy";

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
  turnoverTwoYearsPrior: "captured_not_consumed",
  turnoverLastCompletedYear: "captured_not_consumed",
  projectedTurnover: "captured_not_consumed",
  netProfitStatus: "captured_not_consumed",
  netProfitAmount: "captured_not_consumed",
  businessCity: "geographyCity",
  hasExistingFacilities: "captured_not_consumed",
  existingFacilities: "captured_not_consumed",
  fundingObjective: "captured_not_consumed",
  fundingRequirement: "requestedAmount",
  fundingPurpose: "captured_not_consumed",
  fundingPurposeOther: "captured_not_consumed",
  collateralChoice: "captured_not_consumed",
  collateralProperties: "captured_not_consumed",
  bankingConduct: "captured_not_consumed",
  companyName: "captured_not_consumed",
};

function oneOf(fieldId: string, values: string[]): JourneyCondition {
  if (values.length === 1) return { op: "equals", fieldId, value: values[0] };
  return { op: "or", conditions: values.map((value) => ({ op: "equals", fieldId, value })) };
}

function copied(source: JourneyDraft, fieldId: string, patch: Partial<JourneyFieldDraft>): JourneyFieldDraft {
  const found = source.fields.find((field) => field.fieldId === fieldId);
  if (!found) throw new Error(`WORKING_CAPITAL_SOURCE_FIELD_MISSING:${fieldId}`);
  return { ...found, ...patch, options: patch.options ?? found.options };
}

export function workingCapitalJourneyDraft(reference = new Date()): JourneyDraft {
  const personal = personalLoanJourneyDraft();
  const lap = lapJourneyDraft();
  const turnoverLabels = workingCapitalTurnoverQuestionLabels(reference);
  const existing = { op: "equals" as const, fieldId: "hasExistingFacilities", value: "yes" };
  const collateralOffered = oneOf("collateralChoice", ["yes", "either"]);
  const amountKnown = oneOf("netProfitStatus", ["amount"]);
  const propertyChild = (fieldId: string, sequence: number, patch: Partial<JourneyFieldDraft> = {}): JourneyFieldDraft =>
    copied(lap, fieldId, { sequence, visibleWhen: undefined, requiredWhen: undefined, required: true, ...patch });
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
    stages: personal.stages.flatMap((stage) =>
      stage.stageId === "email"
        ? [
            stage,
            {
              stageId: "companyName",
              kind: "questions" as const,
              label: "Business Name",
              sequence: stage.sequence + 5,
            },
          ]
        : [stage],
    ),
    fields: [
      copied(personal, "mobile", { sequence: 10 }),
      copied(personal, "displayName", { sequence: 20 }),
      copied(lap, "businessConstitution", { sequence: 30 }),
      copied(lap, "natureOfBusiness", { sequence: 40 }),
      copied(lap, "natureOfBusinessOther", { sequence: 50 }),
      copied(lap, "businessVintageYears", { sequence: 60 }),
      {
        fieldId: "turnoverTwoYearsPrior",
        stageId: "questions",
        label: turnoverLabels.prior,
        fieldType: "currency",
        required: true,
        sequence: 62,
        purpose: "recommendation",
      },
      {
        fieldId: "turnoverLastCompletedYear",
        stageId: "questions",
        label: turnoverLabels.lastCompleted,
        fieldType: "currency",
        required: true,
        sequence: 64,
        purpose: "recommendation",
      },
      {
        fieldId: "projectedTurnover",
        stageId: "questions",
        label: turnoverLabels.projected,
        fieldType: "currency",
        required: true,
        sequence: 66,
        purpose: "recommendation",
      },
      {
        fieldId: "netProfitStatus",
        stageId: "questions",
        label: "What was your net profit in the last completed financial year?",
        fieldType: "single_select",
        required: true,
        sequence: 68,
        purpose: "recommendation",
        options: [
          { value: "amount", label: "Amount" },
          { value: "not_known", label: "Not Known" },
        ],
      },
      {
        fieldId: "netProfitAmount",
        stageId: "questions",
        label: "Amount",
        fieldType: "currency",
        required: true,
        sequence: 69,
        purpose: "recommendation",
        visibleWhen: amountKnown,
        requiredWhen: amountKnown,
      },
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
      {
        fieldId: "collateralChoice",
        stageId: "questions",
        label: "Would you like to offer any property as collateral for your working capital facility?",
        fieldType: "single_select",
        required: true,
        sequence: 140,
        purpose: "recommendation",
        options: WORKING_CAPITAL_COLLATERAL_OPTIONS.map((option) => ({ value: option.value, label: option.label })),
      },
      {
        fieldId: "collateralProperties",
        stageId: "questions",
        label: "Tell us about the property you can offer",
        fieldType: "repeatable_group",
        required: true,
        sequence: 150,
        purpose: "recommendation",
        visibleWhen: collateralOffered,
        requiredWhen: collateralOffered,
        children: [
          propertyChild("propertyType", 1),
          propertyChild("propertyOccupancy", 2),
          propertyChild("propertyCity", 3),
          propertyChild("propertyMarketValue", 4),
          propertyChild("existingMortgage", 5),
          propertyChild("currentLendingInstitution", 6, {
            visibleWhen: oneOf("existingMortgage", ["yes"]),
            requiredWhen: oneOf("existingMortgage", ["yes"]),
            required: true,
          }),
          propertyChild("outstandingLoanAmount", 7, {
            visibleWhen: oneOf("existingMortgage", ["yes"]),
            requiredWhen: oneOf("existingMortgage", ["yes"]),
            required: true,
          }),
        ],
      },
      {
        fieldId: "bankingConduct",
        stageId: "questions",
        label: "How has your existing banking conduct been during the last 12 months?",
        fieldType: "multi_select",
        required: true,
        sequence: 160,
        purpose: "recommendation",
        options: WORKING_CAPITAL_CONDUCT_OPTIONS.map((option) => ({
          value: option.value,
          label: option.label,
          ...("exclusive" in option && option.exclusive ? { exclusive: true } : {}),
          ...("facilityTypes" in option ? { applicableFacilityTypes: [...option.facilityTypes] } : {}),
        })),
      },
      {
        fieldId: "companyName",
        stageId: "companyName",
        label: "Company Name",
        helpText: "Registered / trading name.",
        fieldType: "short_text",
        required: true,
        sequence: 200,
        purpose: "application",
      },
    ],
  };
}
