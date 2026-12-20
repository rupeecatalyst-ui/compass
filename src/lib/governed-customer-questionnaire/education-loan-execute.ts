import type { CompassRecommendationCardDto, CompassRecommendationsDto } from "@/types/compass-customer-gateway";
import { categoryFromMinimumRoi } from "@/lib/lender-category-gate/category";
import { orderCustomerRecommendations } from "@/lib/customer-recommendation-order/order";
import { cibilMarks, permissibleLtvMarks, roiCategoryMarks, standardConductMarks } from "@/lib/commercial-intelligence/bands";
import { composeCommercialScore, matchPercentOrNull } from "@/lib/commercial-intelligence/compose";
import { assessEducationLoanFinancial } from "@/lib/governed-customer-questionnaire/education-loan-financial";
import { applyPercentToMoney, minKnownMoney, subtractMoney } from "@/lib/published-programme-funding/exact";
import type { StructuredProgrammePayload } from "@/types/product-programme-operations";
import { securityPosture } from "@/lib/lender-policy-evaluation/products";
import { compareMoney } from "@/lib/lender-policy-evaluation/funding";
import { resolveEffectiveRoiCategoryConfiguration, type RoiCategoryConfigurationRow, type RoiCategoryResolution } from "@/lib/lender-category-gate/roi-category-configuration";
import { resolveEffectiveCommercialScoring, type CommercialScoringConfigurationRow, type CommercialScoringContract } from "@/lib/commercial-intelligence/scoring-configuration";
import {
  EDUCATION_COURSE_OPTIONS,
  EDUCATION_FIELD_OPTIONS,
  EDUCATION_LOAN_PENDING,
  EDUCATION_LOAN_PUBLIC_DISCOVERY,
  EDUCATION_LOAN_SCORING_WEIGHTS,
  educationLoanJourneyDraft,
} from "@/lib/governed-customer-questionnaire/education-loan-draft";
import type { AnswerBag } from "@/lib/governed-customer-questionnaire/personal-loan-answers";
import type { PublicCibilAnswer } from "@/lib/governed-customer-questionnaire/cibil-band";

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
  if (employment === "salaried" && text(answers, "assessedMonthlyIncome")) errors.push("SALARIED_PROFILE_CONTRADICTS_BUSINESS_INCOME");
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
  scoringRows?: readonly CommercialScoringConfigurationRow[];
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
  const programmes = input.programmes ?? [];
  const considered = educationProfilesConsidered(text(input.answers, "collateralChoice"), programmes);
  const profile = text(input.answers, "collateralChoice") === "yes" ? "secured" : "unsecured";
  const resolution = resolveEffectiveRoiCategoryConfiguration(input.roiCategoryRows ?? [], "EDUCATION_LOAN", profile);
  const scoring = resolveEffectiveCommercialScoring({
    rows: input.scoringRows ?? [],
    productCode: "EDUCATION_LOAN",
    securityProfile: profile,
  });
  const cards = resolution.status === "effective" && scoring.status === "effective"
    ? projectEducationCards(input.answers, programmes.filter((programme) => considered.includes(programme.code)), resolution.limits, profile, scoring.contract)
    : [];
  return {
    errors: [],
    pending: PENDING,
    consideredProgrammeIds: considered,
    scoringWeights: scoring.status === "effective" ? EDUCATION_LOAN_SCORING_WEIGHTS : null,
    roiCategoryConfiguration: resolution,
    recommendations: cards.length > 0
      ? {
        status: "ready",
        message: cards.every((card) => card.matchState)
          ? "Education Loan guidance from the governed assessment."
          : "Preliminary Education Loan guidance. The governed score is not complete.",
        cards,
        assistedOffer: null,
        dtoSource: "enterprise_compass_recommendations",
      }
      : {
        status: "pending",
        message: "Education Loan guidance is withheld until the governed score is complete.",
        cards: [],
        assistedOffer: null,
        dtoSource: "enterprise_compass_recommendations",
      },
  };
}

function educationTentativeFunding(
  answers: AnswerBag,
  programme: StructuredProgrammePayload | undefined,
  profile: "secured" | "unsecured",
): { offer: string | null; shortfall: string | null } {
  const requested = text(answers, "fundingRequirement") || null;
  if (!requested || !programme) return { offer: null, shortfall: null };
  const caps = [requested, programme.maxLoanAmountExact].filter((value): value is string => Boolean(value));
  if (profile !== "secured") return { offer: null, shortfall: null };
  const propertyValue = text(answers, "propertyMarketValue") || null;
  if (!propertyValue || !programme.maxLtvExact) return { offer: null, shortfall: null };
  const ceiling = applyPercentToMoney(propertyValue, programme.maxLtvExact);
  if (!ceiling) return { offer: null, shortfall: null };
  caps.push(ceiling);
  const offer = minKnownMoney(caps);
  if (!offer) return { offer: null, shortfall: null };
  const shortfall = compareMoney(requested, offer) === 1 ? subtractMoney(requested, offer) : "0.00";
  return { offer, shortfall };
}

function educationBand(value: string): PublicCibilAnswer | null {
  if (
    value === "band_750_plus"
    || value === "band_700_749"
    || value === "band_650_699"
    || value === "band_below_650"
    || value === "not_known"
    || value === "missing"
  ) return value;
  return null;
}

function projectEducationCards(
  answers: AnswerBag,
  programmes: StructuredProgrammePayload[],
  limits: { categoryAAtMost: string; categoryBAtMost: string },
  profile: "secured" | "unsecured",
  contract: CommercialScoringContract,
): CompassRecommendationCardDto[] {
  const requested = text(answers, "fundingRequirement");
  const identities = programmes.map((programme) => ({
    programmeId: programme.code,
    lenderName: programme.label,
    minRoiExact: programme.minRoiExact,
    assessmentState: "preliminary" as const,
    tentativeEligibleOffer: null,
  }));
  const ordered = orderCustomerRecommendations(identities);
  return ordered.map((identity, index) => {
    const programme = programmes.find((row) => row.code === identity.programmeId);
    const category = categoryFromMinimumRoi(programme?.minRoiExact ?? null, limits);
    const financial = programme
      ? assessEducationLoanFinancial({
        employmentType: text(answers, "employmentType"),
        salariedIncome: text(answers, "netMonthlySalary") || null,
        assessedBusinessIncome: text(answers, "assessedMonthlyIncome") || null,
        existingObligations: text(answers, "existingMonthlyEmi") || null,
        programme,
        security: profile,
        contract,
      })
      : { status: "pending" as const, reason: "PROGRAMME_UNAVAILABLE" };
    const requestedOffer = educationTentativeFunding(answers, programme, profile);
    const cibilBand = educationBand(text(answers, "cibilBand"));
    const score = composeCommercialScore([
      roiCategoryMarks(category, contract),
      ...(profile === "secured" ? [permissibleLtvMarks(programme?.maxLtvExact ?? null, contract)] : []),
      financial,
      cibilMarks({
        firstTimeBorrower: text(answers, "repaymentHistory") === "no_existing_loans",
        exactScore: null,
        band: cibilBand,
        state: !cibilBand || cibilBand === "missing" ? "missing" : cibilBand === "not_known" ? "explicitly_unknown" : "known",
        contract,
      }),
      standardConductMarks({
        firstTimeBorrower: text(answers, "repaymentHistory") === "no_existing_loans",
        repaymentState: text(answers, "repaymentHistory") ? "known" : "missing",
        repaymentValue: text(answers, "repaymentHistory") || null,
        delayedState: text(answers, "delayedEmiCount") ? "known" : "not_applicable",
        delayedValue: text(answers, "delayedEmiCount") || null,
        contract,
      }),
    ]);
    const exact = matchPercentOrNull(score);
    const integer = exact?.endsWith(".000000") ? Number(exact.slice(0, exact.indexOf("."))) : null;
    return {
      lenderRef: `lender:${identity.programmeId}`,
      displayName: identity.lenderName,
      rank: index + 1,
      tier: index === 0 ? "best" as const : "alternative" as const,
      interestRateLabel: identity.minRoiExact ? `${identity.minRoiExact}%` : null,
      estimatedEmiLabel: null,
      processingTimeLabel: null,
      reasons: [exact ? "Eligible recommendation" : "Preliminary potential — not a confirmed offer"],
      benefits: [],
      tentativeOfferLabel: requestedOffer.offer ? `₹${Number(requestedOffer.offer).toLocaleString("en-IN")}` : null,
      tentativeOfferRupees: requestedOffer.offer ? Number(requestedOffer.offer) : null,
      ...(exact ? { matchState: exact } : {}),
      ...(integer != null ? { matchScore: integer } : {}),
      requestedAmountLabel: requested ? `₹${Number(requested).toLocaleString("en-IN")}` : null,
      shortfallLabel: requestedOffer.shortfall ? `₹${Number(requestedOffer.shortfall).toLocaleString("en-IN")}` : null,
      offerCaption: exact ? "Eligible recommendation" : "Preliminary potential — not a confirmed offer",
      whyThisRecommendation: exact ? "Eligible recommendation" : "Preliminary potential — not a confirmed offer",
      programmeId: identity.programmeId,
      dtoSource: "enterprise_compass_recommendations" as const,
    };
  });
}
