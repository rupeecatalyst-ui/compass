import {
  governedFieldVisible,
  type CompassJourneyConfig,
  type CompassJourneyConfigField,
} from "@/lib/journey-config";

/** Published stages rendered by the configured-question screen. */
const CONFIGURED_STAGE_IDS = new Set(["application", "recommendation", "questions", "companyName"]);

function visible(field: CompassJourneyConfigField, answers: Record<string, string>): boolean {
  return governedFieldVisible(field, answers);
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

/** Stages whose questions are shown one at a time by the configured-question screen. */
export function isConfiguredQuestionStage(stageId: string): boolean {
  return stageId !== "companyName" && CONFIGURED_STAGE_IDS.has(stageId);
}

export function fieldsForConfiguredStage(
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
  return fieldsForConfiguredStage(stageId, config).some((item) => {
    return visible(item, bag) && !storedAnswerHidesQuestion(item.fieldId, bag, openFieldIds);
  });
}

/** The answered question immediately before `beforeFieldId`, or the last answered one. */
export function previousAnsweredFieldId(
  fields: readonly CompassJourneyConfigField[],
  fieldAnswers: Record<string, string> | undefined,
  beforeFieldId?: string | null,
): string | null {
  const bag = fieldAnswers ?? {};
  const end = beforeFieldId ? fields.findIndex((item) => item.fieldId === beforeFieldId) : fields.length;
  for (let index = end - 1; index >= 0; index -= 1) {
    const item = fields[index];
    if (visible(item, bag) && (bag[item.fieldId] ?? "").trim()) return item.fieldId;
  }
  return null;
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
