import type { CompassRecommendationCardDto, CompassRecommendationsDto } from "@/types/compass-customer-gateway";
import { categoryGateAllows } from "@/lib/lender-category-gate/category";
import { orderCustomerRecommendations } from "@/lib/customer-recommendation-order/order";
import { assessLap, lapApplicableTenureMonths, type LapAssessment } from "@/lib/lap-assessment";
import {
  cibilBandCategoryAllowance,
  compareCibilBandToMinimum,
  type PublicCibilAnswer,
} from "@/lib/governed-customer-questionnaire/cibil-band";
import { validateLapAnswers, type AnswerBag } from "@/lib/governed-customer-questionnaire/lap-answers";
import { lapLocalProgrammes } from "@/lib/governed-customer-questionnaire/lap-fixtures";
import { localUnpublishedJourneysEnabled } from "@/lib/governed-customer-questionnaire/personal-loan-project";
import { projectGovernedCardCommercials } from "@/lib/governed-customer-questionnaire/published-card-commercials";
import type { StructuredProgrammePayload } from "@/types/product-programme-operations";
import type { RoiCategoryConfigurationRow } from "@/lib/lender-category-gate/roi-category-configuration";
import type { CommercialScoringConfigurationRow } from "@/lib/commercial-intelligence/scoring-configuration";

const ASSISTED = {
  headline: "Assisted offer",
  body: "No suitable programme can be confirmed from the details provided. A Rupee Catalyst specialist can review this Loan Against Property with you.",
};

function inr(value: string | null): string | null {
  if (!value) return null;
  const whole = Number(value);
  if (!Number.isFinite(whole)) return value;
  return `₹${Math.round(whole).toLocaleString("en-IN")}`;
}

function applyBand(assessment: LapAssessment, band: PublicCibilAnswer, minimum: number | null): LapAssessment {
  if (band === "missing" || band === "not_known") return assessment;
  const next: LapAssessment = {
    ...assessment,
    policies: assessment.policies.map((row) => ({ ...row })),
    collateral: { ...assessment.collateral, tentativeEligibleOffer: null },
    funding: { ...assessment.funding, tentativeEligibleOffer: null },
  };
  const comparison = compareCibilBandToMinimum(band, minimum);
  const allowance = cibilBandCategoryAllowance(band);
  next.cibilAllowance = allowance.status === "allowed"
    ? { status: "allowed", categories: allowance.categories }
    : { status: "unverified" };
  next.categoryGate = categoryGateAllows(next.roiCategory, next.cibilAllowance);
  const cibil = next.policies.find((row) => row.id === "cibil");
  if (next.policies.some((row) => row.verdict === "fail")) {
    next.outcome = "failed_mandatory";
    return next;
  }
  if (!cibil) return next;
  if (comparison === "fail") {
    cibil.verdict = "fail";
    cibil.reason = "CIBIL_BAND_DOES_NOT_MEET_MINIMUM";
    next.outcome = "failed_mandatory";
    return next;
  }
  if (comparison === "unverified") {
    cibil.verdict = "missing";
    cibil.reason = "CIBIL_BAND_DOES_NOT_ESTABLISH_MINIMUM";
    next.outcome = "unverified_mandatory";
    return next;
  }
  cibil.verdict = "pass";
  cibil.reason = null;
  next.outcome = next.categoryGate === "excluded" ? "failed_mandatory" : "preliminary";
  return next;
}

export function executeLapJourney(input: {
  answers: AnswerBag;
  programmes?: Array<{ lenderName: string; programme: StructuredProgrammePayload }>;
  roiRows?: readonly RoiCategoryConfigurationRow[];
  scoringRows?: readonly CommercialScoringConfigurationRow[];
  /** Canonical Enterprise Lender Registry id resolved from currentLendingInstitution. */
  incumbentLenderId?: string | null;
}): { recommendations: CompassRecommendationsDto; assessments: LapAssessment[]; errors: string[] } {
  const validated = validateLapAnswers(input.answers, "complete");
  if (!validated.ok) {
    return {
      errors: validated.errors,
      assessments: [],
      recommendations: {
        status: "pending",
        message: "A few details are still needed before we can prepare guidance.",
        cards: [],
        assistedOffer: null,
        dtoSource: "enterprise_compass_recommendations",
      },
    };
  }
  const programmes = input.programmes ?? (localUnpublishedJourneysEnabled() ? lapLocalProgrammes() : []);
  const assessedRows = programmes.flatMap((row) => {
    const assessed = assessLap({
      programme: row.programme,
      facts: validated.facts,
      firstTimeBorrower: validated.firstTimeBorrower,
      roiRows: input.roiRows,
      scoringRows: input.scoringRows,
      cibilBand: validated.cibilBand,
    });
    if (!assessed.scoped) return [];
    return [{
      lenderId: row.programme.lenderId,
      lenderName: row.lenderName,
      assessment: applyBand(assessed, validated.cibilBand, row.programme.minCibil),
    }];
  });
  const incumbentLenderId =
    validated.transaction === "balance_transfer" || validated.transaction === "balance_transfer_top_up"
      ? input.incumbentLenderId ?? validated.facts.existingLender.value?.replace(/^lender:/i, "") ?? null
      : null;
  const visible = assessedRows.filter((row) => {
    if (incumbentLenderId && row.lenderId === incumbentLenderId) return false;
    const outcome = row.assessment.outcome;
    if (outcome !== "preliminary" && outcome !== "unverified_mandatory") return false;
    return row.assessment.categoryGate !== "excluded" && row.assessment.collateral.collateralSupportedFunding != null;
  });
  const ordered = orderCustomerRecommendations(
    visible.map((row) => ({
      programmeId: row.assessment.programmeId,
      lenderName: row.lenderName,
      minRoiExact: row.assessment.publishedMinRoi,
      assessmentState: "preliminary" as const,
      tentativeEligibleOffer: null,
    })),
  );
  const byProgramme = new Map(visible.map((row) => [row.assessment.programmeId, row]));
  const publishedByCode = new Map(programmes.map((row) => [row.programme.code, row.programme]));
  const cards: CompassRecommendationCardDto[] = ordered.flatMap((row) => {
    const source = byProgramme.get(row.programmeId);
    if (!source) return [];
    const supported = source.assessment.collateral.collateralSupportedFunding;
    const unverified = source.assessment.outcome === "unverified_mandatory";
    const caption = unverified
      ? "Collateral-supported funding. This CIBIL band does not establish the lender minimum."
      : "Collateral-supported funding. This is not a confirmed offer.";
    const programme = publishedByCode.get(source.assessment.programmeId);
    const commercials = projectGovernedCardCommercials({
      programme,
      requestedAmount: source.assessment.funding.requestedAmount,
      offerAmount: supported,
      requestedTenureMonths: programme ? lapApplicableTenureMonths(programme, validated.facts) : null,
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
      tentativeOfferLabel: inr(supported),
      tentativeOfferRupees: null,
      requestedAmountLabel: inr(source.assessment.funding.requestedAmount),
      offerCaption: caption,
      whyThisRecommendation: caption,
      programmeId: source.assessment.programmeId,
      dtoSource: "enterprise_compass_recommendations" as const,
    }];
  }).map((card, index) => ({
    ...card,
    rank: index + 1,
    tier: index === 0 ? "best" as const : index === 1 ? "strong" as const : "alternative" as const,
  }));
  const assessments = assessedRows.map((row) => row.assessment);
  if (cards.length === 0) {
    return {
      errors: [],
      assessments,
      recommendations: {
        status: "pending",
        message: ASSISTED.body,
        cards: [],
        assistedOffer: {
          headline: ASSISTED.headline,
          body: ASSISTED.body,
          requestedAmountRupees: validated.facts.requestedAmount.value ? Number(validated.facts.requestedAmount.value) : null,
          ltvSupportedAmountRupees: null,
          incomeSupportedAmountRupees: null,
          eligibilityGapRupees: null,
          enhancementRoutes: [],
          specialistReviewRequired: true,
        },
        cibilNotKnownDisclaimer: validated.cibilBand === "not_known",
        dtoSource: "enterprise_compass_recommendations",
      },
    };
  }
  return {
    errors: [],
    assessments,
    recommendations: {
      status: "ready",
      message: "Collateral-supported funding from the Loan Against Property assessment. These are not confirmed offers.",
      cards,
      assistedOffer: null,
      cibilNotKnownDisclaimer: validated.cibilBand === "not_known",
      dtoSource: "enterprise_compass_recommendations",
    },
  };
}
