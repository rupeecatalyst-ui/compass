import {
  governedConditionMatches,
  governedFieldVisible,
  type CompassJourneyConfig,
  type CompassJourneyConfigField,
} from "@/lib/journey-config";
import { isGovernedMonetaryField } from "@/lib/governed-monetary-answer";

/** Published stages rendered by the configured-question screen. */
const CONFIGURED_STAGE_IDS = new Set(["application", "recommendation", "questions", "companyName"]);

function visible(field: CompassJourneyConfigField, answers: Record<string, string>): boolean {
  return governedFieldVisible(field, answers);
}

function required(field: CompassJourneyConfigField, answers: Record<string, string>): boolean {
  if (!visible(field, answers)) return false;
  if (field.notRequiredWhenFilled?.some((key) => (answers[key] ?? "").trim())) return false;
  if (field.requiredWhen) return governedConditionMatches(field.requiredWhen, answers);
  if (field.requiredWhenField) {
    return (field.requiredWhenValues ?? []).includes(answers[field.requiredWhenField] ?? "");
  }
  return field.required;
}

/** Server-declared gaps stay open only for an incomplete assessment. */
export function notReadyOpenFieldIds(input: {
  assessmentOutcome?: string | null;
  missingPublicFieldKeys?: readonly string[] | null;
}): ReadonlySet<string> {
  if (input.assessmentOutcome !== "not_ready") return new Set();
  return new Set((input.missingPublicFieldKeys ?? []).map((id) => id.trim()).filter(Boolean));
}

/** A stored answer hides a question unless this assessment still requires that field. */
export function storedAnswerHidesQuestion(
  fieldId: string,
  answers: Record<string, string>,
  openFieldIds?: ReadonlySet<string>,
): boolean {
  if (openFieldIds?.has(fieldId)) return false;
  return Boolean((answers[fieldId] ?? "").trim());
}

function fieldsForConfiguredStage(
  stageId: string,
  config: CompassJourneyConfig | null | undefined,
): CompassJourneyConfigField[] {
  const all = [...(config?.fields ?? [])].sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0));
  const staged = all.filter((item) => item.stageId === stageId);
  if (staged.length) return staged;
  const purpose = stageId === "application" ? "application" : "recommendation";
  return all.filter((item) => item.purpose === purpose);
}

export function configuredStageHasRemainingQuestion(
  stageId: string,
  config: CompassJourneyConfig | null | undefined,
  fieldAnswers: Record<string, string> | undefined,
  openFieldIds?: ReadonlySet<string>,
): boolean {
  const bag = fieldAnswers ?? {};
  const monetary = (config?.journeyVersion ?? 0) >= 2;
  return fieldsForConfiguredStage(stageId, config).some((item) => {
    if (!visible(item, bag) || storedAnswerHidesQuestion(item.fieldId, bag, openFieldIds)) return false;
    return (
      openFieldIds?.has(item.fieldId) ||
      required(item, bag) ||
      Boolean(item.visibleWhenField) ||
      Boolean(item.visibleWhen) ||
      (monetary && isGovernedMonetaryField(item.fieldId))
    );
  });
}

/** A published configured stage with nothing left to ask is not a customer action. */
export function shouldBypassEmptyConfiguredStage(
  stageId: string,
  config: CompassJourneyConfig | null | undefined,
  fieldAnswers: Record<string, string> | undefined,
  openFieldIds?: ReadonlySet<string>,
): boolean {
  if (!CONFIGURED_STAGE_IDS.has(stageId)) return false;
  return !configuredStageHasRemainingQuestion(stageId, config, fieldAnswers, openFieldIds);
}
