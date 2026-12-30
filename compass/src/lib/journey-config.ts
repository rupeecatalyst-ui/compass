/**
 * COMPASS presentation helpers for Catalyst One journey config.
 * Do not invent field rules here — only apply the projected DTO.
 */

import { presentCustomerJourneyStages } from "@/lib/customer-journey-order";

export type GovernedCondition = {
  op: string;
  fieldId?: string;
  value?: string | number | boolean;
  conditions?: GovernedCondition[];
};

export function governedConditionMatches(condition: GovernedCondition | undefined, answers: Record<string, string>): boolean {
  if (!condition) return true;
  if (condition.op === "and") return (condition.conditions ?? []).every((child) => governedConditionMatches(child, answers));
  if (condition.op === "or") return (condition.conditions ?? []).some((child) => governedConditionMatches(child, answers));
  const current = answers[condition.fieldId ?? ""] ?? "";
  const present = current.trim() !== "";
  if (condition.op === "answered") return present;
  if (condition.op === "not_answered") return !present;
  if (!present && condition.op !== "not_equals") return false;
  const expected = condition.value == null ? "" : String(condition.value);
  if (condition.op === "equals") return current === expected;
  if (condition.op === "not_equals") return current !== expected;
  if (condition.op === "contains") return current.toLowerCase().includes(expected.toLowerCase());
  const leftNumber = Number(current);
  const rightNumber = Number(expected);
  if (!Number.isFinite(leftNumber) || !Number.isFinite(rightNumber)) return false;
  if (condition.op === "gt") return leftNumber > rightNumber;
  if (condition.op === "gte") return leftNumber >= rightNumber;
  if (condition.op === "lt") return leftNumber < rightNumber;
  if (condition.op === "lte") return leftNumber <= rightNumber;
  return false;
}

/** Customer screens must not show operator or registry terminology from published help text. */
export function customerFacingHelpText(helpText?: string | null): string {
  const text = (helpText ?? "").trim();
  if (!text) return "";
  return text
    .replace(/Enterprise City Master/gi, "city list")
    .replace(/Enterprise Lender Registry/gi, "lender list")
    .replace(/Enterprise Customer Registry/gi, "customer records")
    .replace(/Enterprise Product \/ Property Type master/gi, "property type")
    .replace(/Enterprise Occupancy master/gi, "occupancy")
    .replace(/\bGoverned\b/gi, "")
    .replace(/Amount the customer requires\.?/gi, "Amount you need.")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+\./g, ".")
    .trim();
}

export function governedFieldVisible(
  field: { visibleWhen?: GovernedCondition; visibleWhenField?: string; visibleWhenValues?: string[] },
  answers: Record<string, string>,
): boolean {
  if (field.visibleWhen) return governedConditionMatches(field.visibleWhen, answers);
  if (!field.visibleWhenField) return true;
  return (field.visibleWhenValues ?? []).includes(answers[field.visibleWhenField] ?? "");
}

export type CompassJourneySlider = {
  unit: "currency" | "months" | "years" | "years_months" | "count";
  min: number;
  max: number;
  responsiveTo?: { fieldIds: string[]; multiplier: number };
  combinedWith?: { fieldId: string; min: number; max: number };
  notAbove?: { fieldId: string; message: string };
};

export type CompassJourneyConfigField = {
  fieldId: string;
  label: string;
  helpText?: string;
  fieldType: string;
  required: boolean;
  options?: { value: string; label: string; parentId?: string; exclusive?: boolean; applicableFacilityTypes?: string[] }[];
  selection?: "single" | "multiple";
  visibleWhen?: GovernedCondition;
  requiredWhen?: GovernedCondition;
  children?: Array<{
    fieldId: string;
    label: string;
    fieldType: string;
    options?: { value: string; label: string }[];
    visibleWhen?: GovernedCondition;
    requiredWhen?: GovernedCondition;
    min?: number;
    max?: number;
    slider?: CompassJourneySlider;
  }>;
  min?: number;
  max?: number;
  slider?: CompassJourneySlider;
  profileVariants?: Array<{
    when: GovernedCondition;
    label?: string;
    helpText?: string;
    options?: { value: string; label?: string }[];
  }>;
  visibleWhenField?: string;
  visibleWhenValues?: string[];
  requiredWhenField?: string;
  requiredWhenValues?: string[];
  notRequiredWhenFilled?: string[];
  maxWhenField?: string;
  maxWhenMap?: Record<string, number>;
  capture?: boolean;
  mandatoryForRecommendation?: boolean;
  applicability?: "all" | "salaried" | "self_employed";
  captureStepId?: string | null;
  sequence?: number;
  purpose?: "identity" | "recommendation" | "application" | "document" | "enrichment";
  purposeSource?: "configured" | "legacy_key";
  stageId?: string;
};

export type CompassJourneyConfig = {
  productCode: string;
  enterpriseProductCode: string;
  productLabel: string;
  borrowerKind: "individual" | "company";
  configVersion: string;
  fields: CompassJourneyConfigField[];
  stages?: string[];
  journeyVersion?: number;
  journeyUnavailable?: boolean;
  journeyStages?: { stageId: string; kind: string; label: string; sequence: number }[];
  mobileCapture?: "required" | "optional" | "off";
  otpVerification?: "on" | "off";
  /** True only when the published journey requires OTP and a provider can send it. */
  otpEnabled?: boolean;
  otpMode?: "off" | "staging_test" | "live";
  otpDigitLength?: 4 | 6;
  otpSimulated?: boolean;
  campaignHandoff?: {
    valid: boolean;
    emailOnFile: boolean;
    emailIndependentlyVerified: false;
  };
  requestedAmountMax?: number | null;
  requestedAmountMaxLabel?: string | null;
  requestedAmountMin?: number | null;
  requestedTenureRange?: { min: number; max: number } | null;
  dtoSource: string;
};

/** Apply the published wording and option subset for the customer's profile. */
export function presentProfileField(
  field: CompassJourneyConfigField,
  answers: Record<string, string>,
): CompassJourneyConfigField {
  const variant = field.profileVariants?.find((item) => governedConditionMatches(item.when, answers));
  if (!variant) return field;
  const source = new Map((field.options ?? []).map((option) => [option.value, option]));
  const options = variant.options?.length
    ? variant.options.flatMap((item) => {
        const option = source.get(item.value);
        return option ? [{ ...option, label: item.label ?? option.label }] : [];
      })
    : field.options;
  return {
    ...field,
    label: variant.label ?? field.label,
    helpText: variant.helpText ?? field.helpText,
    options,
  };
}

export function findJourneyField(
  config: CompassJourneyConfig | null | undefined,
  ...ids: string[]
): CompassJourneyConfigField | undefined {
  if (!config?.fields?.length) return undefined;
  return config.fields.find((field) => ids.includes(field.fieldId));
}

/**
 * OTP off skips the stage. OTP on without a provider must stop, not skip.
 * Returning "blocked" means the OTP screen must not be shown and the journey must not continue.
 */
export function mobileOtpProgression(
  config: CompassJourneyConfig | null | undefined,
): "skip" | "verify" | "blocked" {
  if (config?.otpVerification !== "on") return "skip";
  if (config.otpEnabled === true) return "verify";
  return "blocked";
}

/**
 * Stage order comes from the published Journey Definition.
 * A product code only selects which definition to render.
 * When no published version is present, the caller keeps the legacy sequence.
 */
/** Published and local unpublished journeys persist only their configured field ids. */
export function governedJourneyFieldIds(
  config: CompassJourneyConfig | null | undefined,
): string[] | undefined {
  if (config?.dtoSource !== "published_product_journey" && config?.dtoSource !== "local_unpublished_journey") {
    return undefined;
  }
  return config.fields.map((field) => field.fieldId);
}
export function isOccupationFieldId(fieldId: string): boolean {
  return fieldId === "occupation" || fieldId === "idc:occupation";
}

const GROUPED_SELF_EMPLOYED = "self-employed";

function rawEmploymentType(value: string | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

function isGroupedSelfEmployed(value: string | undefined): boolean {
  const raw = rawEmploymentType(value);
  return raw === "self-employed" || raw === "self_employed" || raw === "self employed";
}

/** Align customer employment answers with Catalyst One occupation parents. */
export function normalizeJourneyEmploymentType(value: string | undefined): string {
  const raw = rawEmploymentType(value);
  if (!raw) return "";
  if (isGroupedSelfEmployed(value)) return GROUPED_SELF_EMPLOYED;
  if (raw === "professional") return "self-employed-professional";
  return (value ?? "").trim();
}

function uniqueOccupationLabels(
  options: NonNullable<CompassJourneyConfigField["options"]>,
): NonNullable<CompassJourneyConfigField["options"]> {
  const seen = new Set<string>();
  return options.filter((option) => {
    const key = option.label.trim().toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function occupationOptionsForEmployment(
  options: CompassJourneyConfigField["options"],
  employmentType: string | undefined,
): NonNullable<CompassJourneyConfigField["options"]> {
  const parent = normalizeJourneyEmploymentType(employmentType);
  const list = options ?? [];
  if (!parent) return [];
  const parented = list.filter((option) => Boolean(option.parentId));
  if (parented.length === 0) return [];
  if (parent === GROUPED_SELF_EMPLOYED) {
    return uniqueOccupationLabels(
      parented.filter(
        (option) =>
          option.parentId === "self-employed-business" || option.parentId === "self-employed-professional",
      ),
    );
  }
  return parented.filter((option) => option.parentId === parent);
}

export function occupationQuestionLabel(
  field: CompassJourneyConfigField,
  employmentType: string | undefined,
): string {
  if (!isOccupationFieldId(field.fieldId)) return field.label;
  const parent = normalizeJourneyEmploymentType(employmentType);
  if (
    parent === "self-employed-professional" ||
    parent === "self-employed-business" ||
    parent === GROUPED_SELF_EMPLOYED
  ) {
    return "Nature of Business / Profession";
  }
  return field.label;
}

export function clearIncompatibleOccupationAnswer(
  fields: readonly CompassJourneyConfigField[],
  bag: Record<string, string>,
): Record<string, string> {
  const occupation = fields.find((field) => isOccupationFieldId(field.fieldId));
  if (!occupation) return bag;
  const selected = (bag[occupation.fieldId] ?? "").trim();
  if (!selected) return bag;
  const allowed = occupationOptionsForEmployment(occupation.options, bag.employmentTypeCode);
  if (allowed.some((option) => option.value === selected)) return bag;
  const next = { ...bag };
  delete next[occupation.fieldId];
  return next;
}

export function clearInapplicablePublishedAnswers(
  fields: readonly CompassJourneyConfigField[],
  bag: Record<string, string>,
): Record<string, string> {
  const next = { ...bag };
  let changed = true;
  while (changed) {
    changed = false;
    for (const field of fields) {
      if (governedFieldVisible(field, next)) continue;
      if ((next[field.fieldId] ?? "").trim()) {
        delete next[field.fieldId];
        changed = true;
      }
    }
    for (const field of fields) {
      const value = (next[field.fieldId] ?? "").trim();
      if (!value || !field.profileVariants?.length) continue;
      const presented = presentProfileField(field, next);
      if (presented === field || !presented.options?.length) continue;
      if (!presented.options.some((option) => option.value === value)) {
        delete next[field.fieldId];
        changed = true;
      }
    }
    for (const field of fields) {
      const value = (next[field.fieldId] ?? "").trim();
      if (!value || !field.slider) continue;
      const numeric = Number(value);
      const ceiling = field.slider.notAbove ? (next[field.slider.notAbove.fieldId] ?? "").trim() : "";
      const combined = field.slider.combinedWith;
      const other = combined ? (next[combined.fieldId] ?? "").trim() : "";
      const total = other ? numeric + Number(other) : null;
      if (
        (ceiling && numeric > Number(ceiling) + 1e-6) ||
        (combined && total != null && (total < combined.min || total > combined.max))
      ) {
        delete next[field.fieldId];
        changed = true;
      }
    }
  }
  return clearIncompatibleOccupationAnswer(fields, next);
}

/** A required published field whose stage is absent is still asked. It is not dropped. */
export function ensurePublishedFieldsAreReached(
  order: readonly string[],
  config: CompassJourneyConfig | null | undefined,
): string[] {
  if (
    !config ||
    (config.dtoSource !== "published_product_journey" && config.dtoSource !== "local_unpublished_journey")
  ) {
    return [...order];
  }
  const present = new Set(order);
  const missing = (config.fields ?? []).filter((field) => {
    if (field.capture === false || !field.required) return false;
    if (field.stageId && present.has(field.stageId)) return false;
    if (present.has(field.fieldId) || present.has(`field:${field.fieldId}`)) return false;
    return true;
  });
  if (missing.length === 0) return [...order];
  const extras = missing.map((field) => `field:${field.fieldId}`);
  const insertAt = order.findIndex((step) => step === "advantage" || step === "email" || step === "lenders");
  if (insertAt < 0) return [...order, ...extras];
  return [...order.slice(0, insertAt), ...extras, ...order.slice(insertAt)];
}

export function publicStageOrder(
  productCode: string,
  config: CompassJourneyConfig | null | undefined,
): string[] | null {
  if (!config?.journeyVersion) return null;
  if (config.dtoSource !== "published_product_journey" && config.dtoSource !== "local_unpublished_journey") {
    return null;
  }
  const stages = (config.stages ?? []).filter((stageId) => {
    if (stageId === "otp" && config.otpVerification !== "on") return false;
    if (stageId === "mobile" && config.mobileCapture === "off") return false;
    return true;
  });
  if (!stages.length) return null;
  return presentCustomerJourneyStages(productCode, stages);
}

export function formatJourneyInrLabel(amount: number): string {
  if (amount >= 1_00_00_000 && amount % 1_00_00_000 === 0) {
    return `₹${(amount / 1_00_00_000).toLocaleString("en-IN")} Crore`;
  }
  if (amount >= 1_00_000 && amount % 1_00_000 === 0) {
    return `₹${(amount / 1_00_000).toLocaleString("en-IN")} Lakh`;
  }
  if (amount >= 1_00_000) {
    const lakh = amount / 1_00_000;
    const text = Number.isInteger(lakh) ? String(lakh) : lakh.toFixed(1).replace(/\.0$/, "");
    return `₹${text} Lakh`;
  }
  return `₹${amount.toLocaleString("en-IN")}`;
}

export function toIntegerRupees(value: unknown): number | null {
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value <= 0) return null;
    return Math.round(value);
  }
  const digits = String(value ?? "").replace(/[^0-9]/g, "");
  if (!digits) return null;
  const n = Number(digits);
  if (!Number.isFinite(n) || n <= 0 || !Number.isSafeInteger(n)) return null;
  return n;
}

export function formatIndianRupees(amount: number): string {
  return Math.round(amount).toLocaleString("en-IN");
}

/**
 * Requested-amount slider bounds from Catalyst One journey config.
 * Widget min/max fallbacks are presentation-only — they never invent a product ceiling.
 */
export function resolveRequestedAmountBounds(
  config: CompassJourneyConfig | null | undefined,
  fallback: { min: number; max: number },
): { min: number; max: number; maxLabel: string | null; hasApprovedMax: boolean } {
  const field = findJourneyField(config, "requestedAmountLabel", "loanAmount");
  const approvedMax = config?.requestedAmountMax ?? field?.max ?? null;
  const hasApprovedMax = typeof approvedMax === "number" && Number.isInteger(approvedMax) && approvedMax > 0;
  const max = hasApprovedMax ? approvedMax : fallback.max;
  const min = field?.min ?? config?.requestedAmountMin ?? fallback.min;
  return {
    min,
    max,
    maxLabel: config?.requestedAmountMaxLabel ?? null,
    hasApprovedMax,
  };
}

export function requestedAmountExceedsLimit(
  amount: number,
  config: CompassJourneyConfig | null | undefined,
): boolean {
  const max = config?.requestedAmountMax ?? findJourneyField(config, "requestedAmountLabel", "loanAmount")?.max;
  if (typeof max !== "number" || !Number.isInteger(max) || max <= 0) return false;
  return Math.round(amount) > max;
}

export function resolveMonthlyIncomeBounds(
  config: CompassJourneyConfig | null | undefined,
  employmentType: string | undefined,
  fallback: { min: number; max: number },
): { min: number; max: number } {
  const field = findJourneyField(config, "monthlyIncomeLabel", "monthlyIncome");
  const min = field?.min ?? fallback.min;
  const mapped = employmentType && field?.maxWhenMap
    ? field.maxWhenMap[employmentType]
    : undefined;
  const max = mapped ?? field?.max ?? fallback.max;
  return { min, max };
}

function hasFilledValue(value: string | number | boolean | null | undefined): boolean {
  if (value == null) return false;
  if (typeof value === "number") return Number.isFinite(value) && value > 0;
  if (typeof value === "boolean") return value;
  const digits = value.replace(/[^0-9.]/g, "");
  if (digits && Number(digits) > 0) return true;
  return value.trim().length > 0;
}

export function isMonthlyIncomeStepRequired(
  config: CompassJourneyConfig | null | undefined,
  answers: {
    incomeType?: string;
    employmentTypeCode?: string;
    annualTurnover?: number | string | null;
    annualTurnoverLabel?: string | null;
  },
): boolean {
  const field = findJourneyField(config, "monthlyIncomeLabel", "monthlyIncome", "assessment:incomeAndObligations.monthlyIncome");
  if (!field) return false;
  const employment = String(answers.incomeType || answers.employmentTypeCode || "").trim();
  if (field.applicability === "salaried") return employment === "salaried";
  if (field.applicability === "self_employed") {
    return (
      employment === "self-employed-professional" ||
      employment === "self-employed-business" ||
      employment === "professional" ||
      employment === "business"
    );
  }
  const turnoverFilled = (field.notRequiredWhenFilled ?? ["annualTurnover", "annualTurnoverLabel"]).some(
    (key) =>
      key === "annualTurnover"
        ? hasFilledValue(answers.annualTurnover)
        : key === "annualTurnoverLabel"
          ? hasFilledValue(answers.annualTurnoverLabel)
          : false,
  );
  if (employment === "salaried") return true;
  if (
    employment === "self-employed-professional" ||
    employment === "self-employed-business" ||
    employment === "professional" ||
    employment === "business"
  ) {
    if (turnoverFilled) return false;
    return true;
  }
  return field.required;
}

export function cibilFieldOptions(
  config: CompassJourneyConfig | null | undefined,
): { value: string; label: string }[] {
  return findJourneyField(config, "approxCibilScore")?.options ?? [];
}

/** An application stage with no configured questions is not a customer action. */
export function isVacantApplicationStage(
  stageId: string,
  config: CompassJourneyConfig | null | undefined,
): boolean {
  if (stageId !== "application") return false;
  return !(config?.fields ?? []).some(
    (field) => field.stageId === "application" || field.purpose === "application",
  );
}

const SHELL_BEFORE = ["welcome"] as const;
const IDENTITY = ["mobile"] as const;
const SHELL_AFTER = ["analysing", "advantage", "lenders", "documents", "review", "confirmation"] as const;

export function governedDiscoveryStepOrder<T extends string>(
  config: CompassJourneyConfig | null | undefined,
  fallback: readonly T[],
): T[] {
  const captureSteps = (config?.fields ?? [])
    .filter((field) => field.capture !== false && field.captureStepId)
    .sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0))
    .map((field) => field.captureStepId as T);
  if (captureSteps.length === 0) return [...fallback];
  const seen = new Set<string>();
  const ordered: T[] = [];
  for (const step of [...SHELL_BEFORE, ...IDENTITY, ...captureSteps, ...SHELL_AFTER]) {
    if (seen.has(step)) continue;
    seen.add(step);
    ordered.push(step as T);
  }
  return ordered;
}
