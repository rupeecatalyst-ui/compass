import type { CompassJourneyConfigDto, CompassJourneyFieldType } from "@/types/compass-customer-gateway";
import { governedPublicStages, type JourneyCondition, type JourneyDraft, type JourneyFieldType } from "@/lib/product-journey/publication";

function rendererFieldType(fieldType: JourneyFieldType): CompassJourneyFieldType {
  if (fieldType === "mobile") return "tel";
  if (fieldType === "currency") return "currency";
  if (fieldType === "number" || fieldType === "percentage") return "number";
  if (fieldType === "single_select" || fieldType === "yes_no" || fieldType === "radio" || fieldType === "multi_select") return "select";
  if (fieldType === "location") return "city";
  if (fieldType === "repeatable_group") return "repeatable";
  return "text";
}

function equalsGate(condition: JourneyCondition | undefined): { field?: string; values?: string[] } {
  if (!condition || condition.op === "and") return {};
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

export function projectLocalJourneyConfig(draft: JourneyDraft, input: {
  compassProductCode: string;
  enterpriseProductCode: string;
  productLabel: string;
  isSecured: boolean;
  borrowerKind: "individual" | "company";
  otpVerification: "on" | "off";
  otpEnabled: boolean;
  configVersion: string;
}): CompassJourneyConfigDto {
  const stages = governedPublicStages([...draft.stages].sort((left, right) => left.sequence - right.sequence), draft.mobileCapture, input.otpVerification);
  return {
    productCode: input.compassProductCode,
    enterpriseProductCode: input.enterpriseProductCode,
    productLabel: input.productLabel,
    transactionType: "fresh",
    isSecured: input.isSecured,
    borrowerKind: input.borrowerKind,
    configVersion: input.configVersion,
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
        selection: field.fieldType === "multi_select" ? "multiple" as const : "single" as const,
        visibleWhen: field.visibleWhen,
        requiredWhen: field.requiredWhen,
        children: field.children?.map((child) => ({
          fieldId: child.fieldId,
          label: child.label,
          fieldType: rendererFieldType(child.fieldType),
          options: child.options,
          visibleWhen: child.visibleWhen,
          requiredWhen: child.requiredWhen,
        })),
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
    journeyStages: stages.map((stage) => ({ stageId: stage.stageId, kind: stage.kind, label: stage.label, sequence: stage.sequence })),
    advantageEnabled: draft.advantageEnabled,
    consentVersion: draft.consentVersion,
    confirmation: draft.confirmation,
    requestedAmountMax: draft.fields.find((field) => field.fieldId === "fundingRequirement")?.max ?? null,
    requestedAmountMaxLabel: null,
    dtoSource: "local_unpublished_journey",
  };
}
