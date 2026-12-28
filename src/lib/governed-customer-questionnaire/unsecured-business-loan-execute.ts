import type { CompassRecommendationCardDto, CompassRecommendationsDto } from "@/types/compass-customer-gateway";
import { categoryGateAllows } from "@/lib/lender-category-gate/category";
import { orderCustomerRecommendations } from "@/lib/customer-recommendation-order/order";
import type { RoiCategoryConfigurationRow } from "@/lib/lender-category-gate/roi-category-configuration";
import type { CommercialScoringConfigurationRow } from "@/lib/commercial-intelligence/scoring-configuration";
import {
  cibilBandCategoryAllowance,
  compareCibilBandToMinimum,
  type PublicCibilAnswer,
} from "@/lib/governed-customer-questionnaire/cibil-band";
import { localUnpublishedJourneysEnabled } from "@/lib/governed-customer-questionnaire/personal-loan-project";
import {
  validateUnsecuredBusinessLoanAnswers,
  type AnswerBag,
} from "@/lib/governed-customer-questionnaire/unsecured-business-loan-answers";
import { unsecuredBusinessLoanLocalProgrammes } from "@/lib/governed-customer-questionnaire/unsecured-business-loan-fixtures";
import {
  assessUnsecuredBusinessLoan,
  type UnsecuredBusinessLoanAssessment,
} from "@/lib/unsecured-business-loan-assessment/calculate";
import { projectGovernedCardCommercials } from "@/lib/governed-customer-questionnaire/published-card-commercials";
import type { StructuredProgrammePayload } from "@/types/product-programme-operations";

const ASSISTED = {
  headline: "Assisted offer",
  body: "No suitable programme can be confirmed from the details provided. A Rupee Catalyst specialist can review this Unsecured Business Loan with you.",
};

function inr(value: string | null): string | null {
  if (!value) return null;
  const whole = Number(value);
  if (!Number.isFinite(whole)) return value;
  return `₹${Math.round(whole).toLocaleString("en-IN")}`;
}

function applyBand(
  assessment: UnsecuredBusinessLoanAssessment,
  band: PublicCibilAnswer,
  minimum: number | null,
): UnsecuredBusinessLoanAssessment {
  const next: UnsecuredBusinessLoanAssessment = {
    ...assessment,
    policies: assessment.policies.map((row) => ({ ...row })),
    funding: { ...assessment.funding, tentativeEligibleOffer: null, fundingShortfall: null },
  };
  if (band === "missing" || band === "not_known") return next;
  const comparison = compareCibilBandToMinimum(band, minimum);
  const allowance = cibilBandCategoryAllowance(band);
  const gate = categoryGateAllows(
    next.roiCategory,
    allowance.status === "allowed" ? { status: "allowed", categories: allowance.categories } : { status: "unverified" },
  );
  const cibil = next.policies.find((row) => row.id === "cibil");
  if (cibil && comparison === "fail") {
    cibil.verdict = "fail";
    cibil.reason = "CIBIL_BAND_DOES_NOT_MEET_MINIMUM";
    next.outcome = "failed_mandatory";
    return next;
  }
  if (cibil && comparison === "unverified") {
    cibil.verdict = "missing";
    cibil.reason = "CIBIL_BAND_DOES_NOT_ESTABLISH_MINIMUM";
    next.outcome = "unverified_mandatory";
    return next;
  }
  if (gate === "excluded") {
    next.outcome = "failed_mandatory";
    return next;
  }
  if (next.outcome === "failed_mandatory" || next.outcome === "configuration_invalid") return next;
  next.outcome = comparison === "pass" && gate === "included" ? "preliminary" : next.outcome;
  return next;
}

export function executeUnsecuredBusinessLoanJourney(input: {
  answers: AnswerBag;
  programmes?: Array<{ lenderName: string; programme: StructuredProgrammePayload }>;
  roiRows?: readonly RoiCategoryConfigurationRow[];
  scoringRows?: readonly CommercialScoringConfigurationRow[];
}): {
  recommendations: CompassRecommendationsDto;
  assessments: UnsecuredBusinessLoanAssessment[];
  errors: string[];
  scoring: string | null;
} {
  const validated = validateUnsecuredBusinessLoanAnswers(input.answers, "complete");
  if (!validated.ok) {
    return {
      errors: validated.errors,
      assessments: [],
      scoring: null,
      recommendations: {
        status: "pending",
        message: "Those answers cannot be assessed together.",
        cards: [],
        assistedOffer: null,
        dtoSource: "enterprise_compass_recommendations",
      },
    };
  }
  const ambiguousProfile = validated.facts.legalConstitution.value === "other_approved";
  const requestedTenure = Number(input.answers.requestedTenureMonths);
  const programmes = ambiguousProfile
    ? []
    : input.programmes ?? (localUnpublishedJourneysEnabled() ? unsecuredBusinessLoanLocalProgrammes() : []);
  const assessedRows = programmes.flatMap((row) => {
    const assessed = assessUnsecuredBusinessLoan({
      programme: row.programme,
      facts: validated.facts,
      roiRows: input.roiRows,
      scoringRows: input.scoringRows,
      cibilBand: validated.cibilBand,
      firstTimeBorrower: validated.firstTimeBorrower,
    });
    if (!assessed.scoped || assessed.productCode !== "BUSINESS_LOAN_UNSECURED") return [];
    return [{ lenderName: row.lenderName, assessment: applyBand(assessed, validated.cibilBand, row.programme.minCibil) }];
  });
  const commercial = assessedRows[0]?.assessment.commercialScore;
  const scoring = commercial && commercial.status !== "complete"
    ? { ok: false as const, code: commercial.reason }
    : { ok: true as const, code: null };
  const visible = assessedRows.filter((row) => {
    const outcome = row.assessment.outcome;
    return outcome === "preliminary" || outcome === "unverified_mandatory";
  });
  const ordered = orderCustomerRecommendations(visible.map((row) => ({
    programmeId: row.assessment.programmeId,
    lenderName: row.lenderName,
    minRoiExact: row.assessment.publishedMinRoi,
    assessmentState: "preliminary" as const,
    tentativeEligibleOffer: null,
  })));
  const byProgramme = new Map(visible.map((row) => [row.assessment.programmeId, row]));
  const publishedByCode = new Map(programmes.map((row) => [row.programme.code, row.programme]));
  const cards: CompassRecommendationCardDto[] = ordered.flatMap((row) => {
    const source = byProgramme.get(row.programmeId);
    if (!source) return [];
    const unverified = source.assessment.outcome === "unverified_mandatory";
    const caption = unverified
      ? "Preliminary potential — this CIBIL band does not establish the lender minimum"
      : "Preliminary potential — not a confirmed offer";
    const commercials = projectGovernedCardCommercials({
      programme: publishedByCode.get(source.assessment.programmeId),
      requestedAmount: source.assessment.funding.requestedAmount,
      requestedTenureMonths: Number.isInteger(requestedTenure) && requestedTenure > 0 ? requestedTenure : null,
    });
    return [{
      lenderRef: `lender:${source.assessment.programmeId}`,
      displayName: source.lenderName,
      rank: 0,
      tier: "alternative" as const,
      interestRateLabel: source.assessment.publishedMinRoi ? `${source.assessment.publishedMinRoi}%` : null,
      estimatedEmiLabel: commercials.estimatedEmiLabel,
      tenureLabel: commercials.tenureLabel,
      processingTimeLabel: commercials.processingTimeLabel,
      reasons: [caption],
      benefits: [],
      tentativeOfferLabel: null,
      tentativeOfferRupees: null,
      requestedAmountLabel: inr(source.assessment.funding.requestedAmount),
      offerCaption: caption,
      whyThisRecommendation: caption,
      programmeId: source.assessment.programmeId,
      dtoSource: "enterprise_compass_recommendations" as const,
    }];
  }).map((card, index) => ({ ...card, rank: index + 1, tier: index === 0 ? "best" as const : "alternative" as const }));
  if (cards.length === 0) {
    return {
      errors: [],
      assessments: assessedRows.map((row) => row.assessment),
      scoring: scoring.ok ? null : scoring.code,
      recommendations: {
        status: "pending",
        message: ASSISTED.body,
        cards: [],
        assistedOffer: { headline: ASSISTED.headline, body: ASSISTED.body, requestedAmountRupees: null, ltvSupportedAmountRupees: null, incomeSupportedAmountRupees: null, eligibilityGapRupees: null, enhancementRoutes: [], specialistReviewRequired: true },
        dtoSource: "enterprise_compass_recommendations",
      },
    };
  }
  return {
    errors: [],
    assessments: assessedRows.map((row) => row.assessment),
    scoring: scoring.ok ? null : scoring.code,
    recommendations: {
      status: "ready",
      message: "Preliminary recommendations from the Unsecured Business Loan assessment.",
      cards,
      assistedOffer: null,
      dtoSource: "enterprise_compass_recommendations",
    },
  };
}
