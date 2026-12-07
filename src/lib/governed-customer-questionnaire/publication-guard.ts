import { validateJourneyDraft, type JourneyDraft, type JourneyFieldType } from "@/lib/product-journey/publication";

/**
 * Facts the certified calculators already consume, plus identity and
 * answers that are captured but have no calculator consumer.
 * A required question without one of these bindings cannot be governed.
 */
export const GOVERNED_ASSESSMENT_BINDINGS = [
  "identity",
  "ageYears",
  "organisationClassification",
  "totalWorkExperienceMonths",
  "currentOrganisationExperienceMonths",
  "monthlyIncome",
  "geographyCity",
  "requestedAmount",
  "existingMonthlyObligations",
  "cibilScore",
  "repaymentHistory",
  "legalConstitution",
  "natureOfBusiness",
  "businessVintageMonths",
  "annualTurnover",
  "propertyCategory",
  "propertyOccupancy",
  "propertyValue",
  "existingMortgage",
  "existingLender",
  "outstandingPrincipal",
  "requestedAdditionalFunding",
  "transactionType",
  "residenceClassification",
  "delayedEmiCount",
  "captured_not_consumed",
] as const;

const RENDERABLE_FIELD_TYPES = new Set<JourneyFieldType>([
  "short_text",
  "mobile",
  "email",
  "number",
  "currency",
  "single_select",
  "multi_select",
  "yes_no",
  "location",
  "repeatable_group",
]);

export function assertGovernedQuestionnairePublication(
  draft: JourneyDraft,
  bindings: Readonly<Record<string, string>>,
): { ok: boolean; errors: string[] } {
  const validated = validateJourneyDraft(draft);
  const errors = [...validated.errors];
  for (const field of draft.fields) {
    if (!field.required) continue;
    const binding = bindings[field.fieldId];
    if (!binding) errors.push(`UNBOUND_REQUIRED_QUESTION:${field.fieldId}`);
    else if (!(GOVERNED_ASSESSMENT_BINDINGS as readonly string[]).includes(binding)) {
      errors.push(`UNSUPPORTED_ASSESSMENT_BINDING:${field.fieldId}`);
    }
    if (!RENDERABLE_FIELD_TYPES.has(field.fieldType)) {
      errors.push(`UNSUPPORTED_REQUIRED_FIELD_TYPE:${field.fieldId}`);
    }
  }
  const unique = [...new Set(errors)];
  return { ok: unique.length === 0, errors: unique };
}
