import type { CompassRecommendationsDto } from "@/types/compass-customer-gateway";
import type { StructuredProgrammePayload } from "@/types/product-programme-operations";
import { securityPosture } from "@/lib/lender-policy-evaluation/products";
import {
  EDUCATION_LOAN_PENDING,
  EDUCATION_LOAN_SCORING_WEIGHTS,
  educationLoanJourneyDraft,
} from "@/lib/governed-customer-questionnaire/education-loan-draft";

const PENDING = [...EDUCATION_LOAN_PENDING];

function matches(answers: Record<string, string>, condition: { op: string; fieldId?: string; value?: string | number | boolean; conditions?: unknown[] }): boolean {
  if (condition.op === "and" && Array.isArray(condition.conditions)) {
    return condition.conditions.every((child) => matches(answers, child as typeof condition));
  }
  if (condition.op === "or" && Array.isArray(condition.conditions)) {
    return condition.conditions.some((child) => matches(answers, child as typeof condition));
  }
  if (condition.op === "equals") return answers[condition.fieldId ?? ""] === String(condition.value ?? "");
  return false;
}

function visible(answers: Record<string, string>, fieldId: string): boolean {
  const field = educationLoanJourneyDraft().fields.find((item) => item.fieldId === fieldId);
  if (!field?.visibleWhen) return true;
  return matches(answers, field.visibleWhen);
}

export function validateEducationLoanAnswers(
  answers: Record<string, string>,
  mode: "partial" | "complete" = "complete",
): { ok: true } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const employment = answers.employmentType;
  if (employment === "salaried" && answers.annualTurnover) errors.push("SALARIED_PROFILE_CONTRADICTS_TURNOVER");
  if (employment === "self_employed" && answers.netMonthlySalary) errors.push("SELF_EMPLOYED_INCOME_NOT_AUTHORISED");
  if (answers.collateralChoice === "no" && (answers.propertyType || answers.propertyMarketValue)) {
    errors.push("UNSECURED_PROFILE_CONTRADICTS_PROPERTY");
  }
  if ((answers.courseType ?? "").trim() || (answers.fieldOfStudy ?? "").trim()) errors.push("COURSE_OPTIONS_PENDING");
  if (mode === "complete") {
    for (const field of educationLoanJourneyDraft().fields) {
      if (!field.required || !visible(answers, field.fieldId)) continue;
      if (!(answers[field.fieldId] ?? "").trim()) errors.push("MISSING_REQUIRED");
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
  answers: Record<string, string>;
  programmes?: StructuredProgrammePayload[];
}): {
  errors: string[];
  pending: string[];
  consideredProgrammeIds: string[];
  scoringWeights: typeof EDUCATION_LOAN_SCORING_WEIGHTS | null;
  recommendations: CompassRecommendationsDto;
} {
  const checked = validateEducationLoanAnswers(input.answers, "complete");
  if (!checked.ok) {
    return {
      errors: checked.errors,
      pending: PENDING,
      consideredProgrammeIds: [],
      scoringWeights: null,
      recommendations: {
        status: "unavailable",
        message: checked.errors[0] ?? "INVALID_ANSWER",
        cards: [],
        assistedOffer: null,
        dtoSource: "enterprise_compass_recommendations",
      },
    };
  }
  const considered = educationProfilesConsidered(input.answers.collateralChoice ?? "", input.programmes ?? []);
  return {
    errors: [],
    pending: PENDING,
    consideredProgrammeIds: considered,
    scoringWeights: EDUCATION_LOAN_SCORING_WEIGHTS,
    recommendations: {
      status: "pending",
      message: "Education Loan recommendations stay closed until the pending business configuration is published.",
      cards: [],
      assistedOffer: null,
      dtoSource: "enterprise_compass_recommendations",
    },
  };
}
