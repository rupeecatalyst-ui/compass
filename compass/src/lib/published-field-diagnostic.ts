/**
 * A required published field the customer screen cannot capture stays on screen.
 * It is not skipped and it does not complete the journey.
 */

const SUPPORTED_PUBLISHED_FIELD_TYPES = new Set([
  "text",
  "tel",
  "email",
  "currency",
  "number",
  "select",
  "city",
  "repeatable",
]);

export function unsupportedRequiredFieldDiagnostic(field: {
  fieldId: string;
  fieldType: string;
  required?: boolean;
  options?: readonly unknown[] | null;
} | null | undefined): { message: string; detail: string } | null {
  if (!field?.required) return null;
  if (SUPPORTED_PUBLISHED_FIELD_TYPES.has(field.fieldType)) return null;
  if (field.options && field.options.length > 0) return null;
  return {
    message: `This required question uses “${field.fieldType}”, which cannot be captured on this journey.`,
    detail: `${field.fieldId} remains unanswered. The journey will not skip a required question.`,
  };
}
