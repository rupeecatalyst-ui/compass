import type {
  CompassJourneyConfigDto,
  CompassJourneyFieldType,
} from "@/types/compass-customer-gateway";
import {
  governedPublicStages,
  type JourneyCondition,
  type JourneyFieldType,
} from "@/lib/product-journey/publication";
import { personalLoanJourneyDraft } from "@/lib/governed-customer-questionnaire/personal-loan-draft";
import { PERSONAL_LOAN_PUBLIC_DISCOVERY } from "@/lib/personal-loan-assessment";

export function localUnpublishedJourneysEnabled(): boolean {
  if (process.env.GOVERNED_LOCAL_JOURNEY_FIXTURES === "0") return false;
  if (process.env.GOVERNED_LOCAL_JOURNEY_FIXTURES === "1") return true;
  return process.env.NODE_ENV !== "production";
}

function rendererFieldType(fieldType: JourneyFieldType): CompassJourneyFieldType {
  if (fieldType === "mobile") return "tel";
  if (fieldType === "currency") return "currency";
  if (fieldType === "number" || fieldType === "percentage") return "number";
  if (fieldType === "single_select" || fieldType === "yes_no" || fieldType === "radio" || fieldType === "multi_select") {
    return "select";
  }
  if (fieldType === "location") return "city";
  return "text";
}

function equalsGate(condition: JourneyCondition | undefined): { field?: string; values?: string[] } {
  if (!condition) return {};
  if (condition.op === "equals" && condition.fieldId && condition.value != null) {
    return { field: condition.fieldId, values: [String(condition.value)] };
  }
  if (condition.op !== "or") return {};
  const parts = condition.conditions.map((child) => equalsGate(child));
  if (parts.some((part) => !part.field || !part.values?.length)) return {};
  const field = parts[0]?.field;
  if (!field || parts.some((part) => part.field !== field)) return {};
  return { field, values: parts.flatMap((part) => part.values ?? []) };
}

export function projectPersonalLoanJourneyConfig(input: {
  compassProductCode: string;
  enterpriseProductCode: string;
  productLabel: string;
  transactionType: "fresh" | "balance_transfer";
  isSecured: boolean;
  borrowerKind: "individual" | "company";
  otpVerification: "on" | "off";
  otpEnabled: boolean;
}): CompassJourneyConfigDto {
  const draft = personalLoanJourneyDraft();
  const stages = governedPublicStages(
    [...draft.stages].sort((left, right) => left.sequence - right.sequence),
    draft.mobileCapture,
    input.otpVerification,
  );
  const maximum = Number(PERSONAL_LOAN_PUBLIC_DISCOVERY.max);
  return {
    productCode: input.compassProductCode,
    enterpriseProductCode: input.enterpriseProductCode,
    productLabel: input.productLabel,
    transactionType: input.transactionType,
    isSecured: input.isSecured,
    borrowerKind: input.borrowerKind,
    configVersion: "local-unpublished-personal-loan",
    fields: draft.fields.map((field) => {
      const visible = equalsGate(field.visibleWhen);
      const required = equalsGate(field.requiredWhen);
      return {
        fieldId: field.fieldId,
        label: field.label,
        helpText: field.helpText,
        fieldType: rendererFieldType(field.fieldType),
        required: field.required,
        options: field.options,
        min: field.min,
        max: field.max,
        sequence: field.sequence,
        groupId: field.stageId,
        purpose: field.purpose || "application",
        purposeSource: "configured" as const,
        stageId: field.stageId,
        visibleWhenField: visible.field,
        visibleWhenValues: visible.values,
        requiredWhenField: required.field,
        requiredWhenValues: required.values,
      };
    }),
    mobileCapture: "required",
    otpVerification: input.otpVerification,
    otpEnabled: input.otpVerification === "on" && input.otpEnabled,
    stages: stages.map((stage) => stage.stageId),
    journeyVersion: 1,
    journeyStages: stages.map((stage) => ({
      stageId: stage.stageId,
      kind: stage.kind,
      label: stage.label,
      sequence: stage.sequence,
    })),
    advantageEnabled: draft.advantageEnabled,
    consentVersion: draft.consentVersion,
    confirmation: draft.confirmation,
    requestedAmountMax: Number.isInteger(maximum) ? maximum : null,
    requestedAmountMaxLabel: null,
    dtoSource: "local_unpublished_journey",
  };
}
