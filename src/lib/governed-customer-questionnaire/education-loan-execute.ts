import type { CompassRecommendationsDto } from "@/types/compass-customer-gateway";
import type { StructuredProgrammePayload } from "@/types/product-programme-operations";
import { securityPosture } from "@/lib/lender-policy-evaluation/products";
import { compareMoney } from "@/lib/lender-policy-evaluation/funding";
import { resolveEffectiveRoiCategoryConfiguration, type RoiCategoryConfigurationRow, type RoiCategoryResolution } from "@/lib/lender-category-gate/roi-category-configuration";
import {
  EDUCATION_COURSE_OPTIONS,
  EDUCATION_FIELD_OPTIONS,
  EDUCATION_LOAN_PENDING,
  EDUCATION_LOAN_PUBLIC_DISCOVERY,
  EDUCATION_LOAN_SCORING_WEIGHTS,
  educationLoanJourneyDraft,
} from "@/lib/governed-customer-questionnaire/education-loan-draft";
import type { AnswerBag } from "@/lib/governed-customer-questionnaire/personal-loan-answers";

function text(answers: AnswerBag, key: string): string {
  const value = answers[key];
  return value == null ? "" : String(value);
}

const PENDING = [...EDUCATION_LOAN_PENDING];

function matches(answers: AnswerBag, condition: { op: string; fieldId?: string; value?: string | number | boolean; conditions?: unknown[] }): boolean {
  if (condition.op === "and" && Array.isArray(condition.conditions)) {
    return condition.conditions.every((child) => matches(answers, child as typeof condition));
  }
  if (condition.op === "or" && Array.isArray(condition.conditions)) {
    return condition.conditions.some((child) => matches(answers, child as typeof condition));
  }
  if (condition.op === "equals") return text(answers, condition.fieldId ?? "") === String(condition.value ?? "");
  return false;
}

function visible(answers: AnswerBag, fieldId: string): boolean {
  const field = educationLoanJourneyDraft().fields.find((item) => item.fieldId === fieldId);
  if (!field?.visibleWhen) return true;
  return matches(answers, field.visibleWhen);
}

export function validateEducationLoanAnswers(
  answers: AnswerBag,
  mode: "partial" | "complete" = "complete",
): { ok: true } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const employment = text(answers, "employmentType");
  if (employment === "salaried" && text(answers, "annualTurnover")) errors.push("SALARIED_PROFILE_CONTRADICTS_TURNOVER");
  if (employment === "self_employed" && text(answers, "netMonthlySalary")) errors.push("SELF_EMPLOYED_INCOME_NOT_AUTHORISED");
  if (text(answers, "collateralChoice") === "no" && (text(answers, "propertyType") || text(answers, "propertyMarketValue"))) {
    errors.push("UNSECURED_PROFILE_CONTRADICTS_PROPERTY");
  }
  const course = text(answers, "courseType");
  if (course && !EDUCATION_COURSE_OPTIONS.some((option) => option.value === course)) errors.push("INVALID_COURSE_OPTION");
  const fieldOfStudy = text(answers, "fieldOfStudy");
  if (fieldOfStudy && !EDUCATION_FIELD_OPTIONS.some((option) => option.value === fieldOfStudy)) errors.push("INVALID_FIELD_OF_STUDY");
  if (fieldOfStudy === "other" && !text(answers, "fieldOfStudyOther")) errors.push("FIELD_OF_STUDY_OTHER_REQUIRED");
  const funding = text(answers, "fundingRequirement");
  if (funding) {
    const below = compareMoney(funding, EDUCATION_LOAN_PUBLIC_DISCOVERY.min);
    const above = compareMoney(funding, EDUCATION_LOAN_PUBLIC_DISCOVERY.max);
    if (below == null || above == null || below < 0 || above > 0) errors.push("OUTSIDE_PUBLIC_DISCOVERY_RANGE");
  }
  if (mode === "complete") {
    for (const field of educationLoanJourneyDraft().fields) {
      if (!field.required || !visible(answers, field.fieldId)) continue;
      if (!text(answers, field.fieldId)) errors.push("MISSING_REQUIRED");
    }
  }
  return errors.length ? { ok: false, errors: [...new Set(errors)] } : { ok: true };
}

export function educationProfilesConsidered(
  collateralChoice: string,
  programmes: StructuredProgrammePayload[],
): string[] {
  const wanted = collateralChoice === "yes" ? "secured" : collateralChoice === "no" ? "unsecured" : "unspecified";
  return programmes
    .filter((programme) => programme.productCode === "EDUCATION_LOAN" && securityPosture(programme) === wanted)
    .map((programme) => programme.code);
}

export function executeEducationLoanJourney(input: {
  answers: AnswerBag;
  programmes?: StructuredProgrammePayload[];
  roiCategoryRows?: readonly RoiCategoryConfigurationRow[];
}): {
  errors: string[];
  pending: string[];
  consideredProgrammeIds: string[];
  scoringWeights: typeof EDUCATION_LOAN_SCORING_WEIGHTS | null;
  roiCategoryConfiguration: RoiCategoryResolution;
  recommendations: CompassRecommendationsDto;
} {
  const checked = validateEducationLoanAnswers(input.answers, "complete");
  if (!checked.ok) {
    return {
      errors: checked.errors,
      pending: PENDING,
      consideredProgrammeIds: [],
      scoringWeights: null,
      roiCategoryConfiguration: { status: "missing" },
      recommendations: {
        status: "unavailable",
        message: checked.errors[0] ?? "INVALID_ANSWER",
        cards: [],
        assistedOffer: null,
        dtoSource: "enterprise_compass_recommendations",
      },
    };
  }
  const considered = educationProfilesConsidered(text(input.answers, "collateralChoice"), input.programmes ?? []);
  const profile = text(input.answers, "collateralChoice") === "yes" ? "secured" : "unsecured";
  const resolution = resolveEffectiveRoiCategoryConfiguration(input.roiCategoryRows ?? [], "EDUCATION_LOAN", profile);
  return {
    errors: [],
    pending: PENDING,
    consideredProgrammeIds: considered,
    scoringWeights: EDUCATION_LOAN_SCORING_WEIGHTS,
    roiCategoryConfiguration: resolution,
    recommendations: {
      status: "pending",
        message: "Education Loan recommendations stay closed until the score-conversion contract is approved.",
      cards: [],
      assistedOffer: null,
      dtoSource: "enterprise_compass_recommendations",
    },
  };
}
