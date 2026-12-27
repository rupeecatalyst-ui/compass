/**
 * HOME_LOAN v2 draft builder.
 * Copies a published definition and adds the approved recommendation facts.
 * It does not publish, and it does not mutate the published object.
 */

import {
  HOME_LOAN_AGE_ENTRY_MAX,
  HOME_LOAN_AGE_ENTRY_MIN,
  HOME_LOAN_AGE_FIELD_ID,
  HOME_LOAN_PROPERTY_CITY_FIELD_ID,
  HOME_LOAN_RESIDENCY_FIELD_ID,
  HOME_LOAN_RESIDENCY_OPTIONS,
} from "@/lib/compass-customer-gateway/public-programme-match";
import type {
  JourneyDraft,
  JourneyFieldDraft,
  PublishedJourneyDefinition,
} from "@/lib/product-journey/publication";

export const HOME_LOAN_V2_RECOMMENDATION_ORDER = [
  "employmentTypeCode",
  "employerName",
  "occupation",
  HOME_LOAN_AGE_FIELD_ID,
  HOME_LOAN_RESIDENCY_FIELD_ID,
  "propertyCategory",
  "constructionStatus",
  HOME_LOAN_PROPERTY_CITY_FIELD_ID,
  "monthlyIncomeLabel",
  "annualTurnoverLabel",
  "approxCibilScore",
  "requestedAmountLabel",
] as const;

function residencyOptions() {
  return HOME_LOAN_RESIDENCY_OPTIONS.map((item) => ({ value: item.value, label: item.label }));
}

function restoreApprovedResidency(field: JourneyFieldDraft): JourneyFieldDraft {
  if (field.fieldId !== HOME_LOAN_RESIDENCY_FIELD_ID && field.fieldId !== "residency") return field;
  if (Array.isArray(field.options) && field.options.length > 0) return field;
  return {
    ...field,
    fieldType: "single_select",
    required: true,
    options: residencyOptions(),
  };
}

function recommendationField(
  stageId: string,
  field: Omit<JourneyFieldDraft, "stageId" | "sequence" | "purpose" | "includeOnReview">,
): JourneyFieldDraft {
  return {
    ...field,
    stageId,
    sequence: 0,
    purpose: "recommendation",
    includeOnReview: true,
  };
}

function v2Additions(stageId: string): JourneyFieldDraft[] {
  return [
    recommendationField(stageId, {
      fieldId: HOME_LOAN_AGE_FIELD_ID,
      label: "Your age",
      helpText: "Your age in years. Lender programmes apply their own age limits.",
      fieldType: "number",
      required: true,
      min: HOME_LOAN_AGE_ENTRY_MIN,
      max: HOME_LOAN_AGE_ENTRY_MAX,
    }),
    recommendationField(stageId, {
      fieldId: HOME_LOAN_RESIDENCY_FIELD_ID,
      label: "Residency status",
      helpText: "Select the residency status that applies to you.",
      fieldType: "single_select",
      required: true,
      options: residencyOptions(),
    }),
    recommendationField(stageId, {
      fieldId: HOME_LOAN_PROPERTY_CITY_FIELD_ID,
      label: "Property city",
      helpText: "City where the property is located.",
      fieldType: "location",
      required: true,
    }),
  ];
}

/**
 * The approved HLBT profile uses the same property-city fact as Home Loan.
 * A published HLBT book that omitted the reference keeps every other field and
 * gains that one field after construction status.
 */
export function insertGovernedPropertyCity(published: PublishedJourneyDefinition): JourneyDraft {
  const source = structuredClone(published);
  const fields = source.fields.map((field) => structuredClone(field));
  if (!fields.some((field) => field.fieldId === HOME_LOAN_PROPERTY_CITY_FIELD_ID)) {
    const anchor = fields.findIndex((field) => field.fieldId === "constructionStatus");
    const stageId = (anchor >= 0 ? fields[anchor]?.stageId : fields[0]?.stageId) ?? "recommendation";
    const city: JourneyFieldDraft = {
      fieldId: HOME_LOAN_PROPERTY_CITY_FIELD_ID,
      stageId,
      label: "Property city",
      helpText: "City where the property is located.",
      fieldType: "location",
      required: true,
      sequence: 0,
      purpose: "recommendation",
      includeOnReview: true,
    };
    fields.splice(anchor >= 0 ? anchor + 1 : fields.length, 0, city);
  }
  return {
    productCode: source.productCode,
    productLabel: source.productLabel,
    lifecycle: "draft",
    previewed: false,
    publiclyEnabled: source.publiclyEnabled,
    effectiveFrom: source.effectiveFrom,
    advantageEnabled: source.advantageEnabled,
    recommendationBinding: source.recommendationBinding,
    consentVersion: source.consentVersion,
    lodSource: source.lodSource,
    documentCollection: source.documentCollection,
    confirmation: structuredClone(source.confirmation),
    sourceReference: source.sourceReference,
    mobileCapture: source.mobileCapture,
    otpVerification: source.otpVerification,
    stages: structuredClone(source.stages),
    fields: fields.map((field, index) => ({ ...field, sequence: index + 1 })),
  };
}

const HLBT_RECOMMENDATION_FIELD_IDS = new Set([
  "occupation",
  HOME_LOAN_AGE_FIELD_ID,
  HOME_LOAN_RESIDENCY_FIELD_ID,
  "repaymentTrack",
  "delayedEmiCount",
]);

function hlbtRecommendationStage(source: PublishedJourneyDefinition): string {
  return (
    source.fields.find((field) => field.fieldId === "employmentTypeCode")?.stageId ??
    source.stages.find((stage) => stage.stageId === "recommendation")?.stageId ??
    "recommendation"
  );
}

/** Restores the approved Home Loan age and residency questions on an HLBT book. */
export function insertGovernedHlbtBorrowerProfile(published: PublishedJourneyDefinition): JourneyDraft {
  const source = structuredClone(published);
  const fields = source.fields.map((field) => structuredClone(field));
  const stageId = hlbtRecommendationStage(source);
  const profile = v2Additions(stageId).filter((field) => field.fieldId !== HOME_LOAN_PROPERTY_CITY_FIELD_ID);
  let insertAt = fields.findIndex((field) => field.fieldId === "occupation");
  insertAt = insertAt >= 0 ? insertAt + 1 : 0;
  for (const field of profile) {
    const existing = fields.find((row) => row.fieldId === field.fieldId);
    if (existing) {
      existing.stageId = stageId;
      existing.purpose = "recommendation";
      Object.assign(existing, restoreApprovedResidency(existing));
      continue;
    }
    fields.splice(insertAt, 0, field);
    insertAt += 1;
  }
  for (const field of fields) {
    if (!HLBT_RECOMMENDATION_FIELD_IDS.has(field.fieldId)) continue;
    field.stageId = stageId;
    field.purpose = "recommendation";
  }
  return insertGovernedPropertyCity({ ...source, fields });
}

export function buildHomeLoanV2Draft(published: PublishedJourneyDefinition): JourneyDraft {
  const source = structuredClone(published);
  const stageId =
    source.fields.find((field) => field.fieldId === "employmentTypeCode")?.stageId ??
    source.stages.find((stage) => stage.stageId === "recommendation")?.stageId ??
    "recommendation";
  const byId = new Map(source.fields.map((field) => [field.fieldId, restoreApprovedResidency(structuredClone(field))]));
  for (const field of v2Additions(stageId)) {
    if (!byId.has(field.fieldId)) byId.set(field.fieldId, field);
    else byId.set(field.fieldId, restoreApprovedResidency(byId.get(field.fieldId)!));
  }
  const propertyValue = byId.get("propertyValueLabel");
  if (propertyValue) {
    propertyValue.required = true;
    propertyValue.requiredWhen = undefined;
  }
  const orderedIds = [
    ...HOME_LOAN_V2_RECOMMENDATION_ORDER,
    ...(propertyValue ? ["propertyValueLabel"] : []),
  ];
  const used = new Set<string>();
  const fields: JourneyFieldDraft[] = [];
  for (const fieldId of orderedIds) {
    const field = byId.get(fieldId);
    if (!field) continue;
    used.add(fieldId);
    fields.push({ ...field, stageId, sequence: fields.length + 1 });
  }
  for (const field of source.fields) {
    if (used.has(field.fieldId)) continue;
    fields.push(structuredClone(field));
  }
  return {
    productCode: source.productCode,
    productLabel: source.productLabel,
    lifecycle: "draft",
    previewed: false,
    publiclyEnabled: source.publiclyEnabled,
    advantageEnabled: source.advantageEnabled,
    recommendationBinding: source.recommendationBinding,
    consentVersion: source.consentVersion,
    lodSource: source.lodSource,
    mobileCapture: source.mobileCapture,
    otpVerification: source.otpVerification,
    sourceReference: source.sourceReference,
    confirmation: structuredClone(source.confirmation),
    stages: structuredClone(source.stages),
    fields,
  };
}
