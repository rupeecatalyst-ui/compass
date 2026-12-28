import type { CompassRecommendationCardDto, CompassRecommendationsDto } from "@/types/compass-customer-gateway";
import { categoryGateAllows } from "@/lib/lender-category-gate/category";
import { orderCustomerRecommendations } from "@/lib/customer-recommendation-order/order";
import { assessPersonalLoan, type PersonalLoanAssessment } from "@/lib/personal-loan-assessment";
import { scorePersonalLoan } from "@/lib/personal-loan-assessment/commercial-score";
import { matchPercentOrNull } from "@/lib/commercial-intelligence/compose";
import type { FoundationCustomerFacts } from "@/lib/lender-policy-evaluation/facts";
import { minKnownMoney, subtractMoney } from "@/lib/published-programme-funding/exact";
import {
  cibilBandCategoryAllowance,
  compareCibilBandToMinimum,
  type PublicCibilAnswer,
} from "@/lib/governed-customer-questionnaire/cibil-band";
import { personalLoanLocalProgrammes } from "@/lib/governed-customer-questionnaire/personal-loan-fixtures";
import { localUnpublishedJourneysEnabled } from "@/lib/governed-customer-questionnaire/personal-loan-project";
import {
  PERSONAL_LOAN_SALARIED_SCOPE_FIELD_ID,
  validatePersonalLoanAnswers,
  type AnswerBag,
} from "@/lib/governed-customer-questionnaire/personal-loan-answers";
import { projectGovernedCardCommercials } from "@/lib/governed-customer-questionnaire/published-card-commercials";
import type { StructuredProgrammePayload } from "@/types/product-programme-operations";
import type { RoiCategoryConfigurationRow } from "@/lib/lender-category-gate/roi-category-configuration";
import type { CommercialScoringConfigurationRow } from "@/lib/commercial-intelligence/scoring-configuration";

const ASSISTED = {
  headline: "Assisted offer",
  body: "No suitable programme can be confirmed from the details provided. A Rupee Catalyst specialist can review this Personal Loan with you.",
};

function inr(value: string | null): string | null {
  if (!value) return null;
  const whole = Number(value);
  if (!Number.isFinite(whole)) return value;
  return `₹${Math.round(whole).toLocaleString("en-IN")}`;
}

function applyBand(
  assessment: PersonalLoanAssessment,
  band: PublicCibilAnswer,
  programme: StructuredProgrammePayload,
  facts: FoundationCustomerFacts,
  rows: readonly RoiCategoryConfigurationRow[] | undefined,
  scoringRows: readonly CommercialScoringConfigurationRow[] | undefined,
): PersonalLoanAssessment {
  if (band === "missing" || band === "not_known") return assessment;
  const next: PersonalLoanAssessment = {
    ...assessment,
    policies: assessment.policies.map((row) => ({ ...row })),
    funding: { ...assessment.funding },
  };
  const comparison = compareCibilBandToMinimum(band, programme.minCibil);
  const allowance = cibilBandCategoryAllowance(band);
  next.cibilAllowance = allowance.status === "allowed"
    ? { status: "allowed", categories: allowance.categories }
    : { status: "unverified" };
  next.categoryGate = categoryGateAllows(next.roiCategory, next.cibilAllowance);
  const cibil = next.policies.find((row) => row.id === "cibil");
  if (!cibil) return next;
  if (comparison === "fail") {
    cibil.verdict = "fail";
    cibil.reason = "CIBIL_BAND_DOES_NOT_MEET_MINIMUM";
    next.outcome = "failed_mandatory";
    next.funding.tentativeEligibleOffer = null;
    next.funding.fundingShortfall = null;
    next.matchPercent = null;
    return next;
  }
  if (comparison === "unverified") {
    cibil.verdict = "missing";
    cibil.reason = "CIBIL_BAND_DOES_NOT_ESTABLISH_MINIMUM";
    if (next.outcome === "fully_assessed_eligible") next.outcome = "unverified_mandatory";
    next.funding.tentativeEligibleOffer = null;
    next.funding.fundingShortfall = null;
    next.matchPercent = null;
    return next;
  }
  cibil.verdict = "pass";
  cibil.reason = null;
  const blocked = next.policies.some((row) => row.verdict === "fail" || row.verdict === "invalid" || row.verdict === "explicitly_unknown");
  const pending = next.policies.some((row) => row.verdict === "missing");
  if (blocked || pending || next.categoryGate !== "included") return next;
  const supported = next.financial.incomeSupportedFunding;
  const requested = next.funding.requestedAmount;
  const cap = next.funding.programmeMaximum;
  if (!supported || !requested || !cap) return next;
  const offer = minKnownMoney([requested, supported, cap]);
  if (!offer) return next;
  next.outcome = "fully_assessed_eligible";
  next.funding.tentativeEligibleOffer = offer;
  next.funding.fundingShortfall = subtractMoney(requested, offer);
  next.matchPercent = matchPercentOrNull(scorePersonalLoan({
    programme,
    facts,
    firstTimeBorrower: assessment.firstTimeBorrower,
    band,
    rows,
    scoringRows,
  }));
  return next;
}

export function executePersonalLoanJourney(input: {
  answers: AnswerBag;
  programmes?: Array<{ lenderName: string; programme: StructuredProgrammePayload }>;
  roiRows?: readonly RoiCategoryConfigurationRow[];
  scoringRows?: readonly CommercialScoringConfigurationRow[];
}): { recommendations: CompassRecommendationsDto; assessments: PersonalLoanAssessment[]; errors: string[] } {
  if (String(input.answers[PERSONAL_LOAN_SALARIED_SCOPE_FIELD_ID] ?? "").trim() === "no") {
    const body = "This Personal Loan is for salaried employees. A Rupee Catalyst specialist can help you find a loan that suits how you earn.";
    return {
      errors: [],
      assessments: [],
      recommendations: {
        status: "pending",
        message: body,
        cards: [],
        assistedOffer: {
          headline: "Let's find the right loan for you",
          body,
          requestedAmountRupees: null,
          ltvSupportedAmountRupees: null,
          incomeSupportedAmountRupees: null,
          eligibilityGapRupees: null,
          enhancementRoutes: [],
          specialistReviewRequired: true,
        },
        dtoSource: "enterprise_compass_recommendations",
      },
    };
  }
  const validated = validatePersonalLoanAnswers(input.answers, "complete");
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
  const programmes = input.programmes ?? (localUnpublishedJourneysEnabled() ? personalLoanLocalProgrammes() : []);
  const assessedRows = programmes.flatMap((row) => {
    const assessed = assessPersonalLoan({
      programme: row.programme,
      facts: validated.facts,
      firstTimeBorrower: validated.firstTimeBorrower,
      cibilBand: validated.cibilBand,
      roiRows: input.roiRows,
      scoringRows: input.scoringRows,
    });
    if (!assessed.scoped) return [];
    return [{ lenderName: row.lenderName, assessment: applyBand(assessed, validated.cibilBand, row.programme, validated.facts, input.roiRows, input.scoringRows) }];
  });
  const assessments = assessedRows.map((row) => row.assessment);
  const visible = assessedRows.filter((row) => {
    const outcome = row.assessment.outcome;
    if (outcome !== "fully_assessed_eligible" && outcome !== "preliminary" && outcome !== "unverified_mandatory") return false;
    return row.assessment.categoryGate !== "excluded";
  });
  const ordered = orderCustomerRecommendations(
    visible.map((row) => ({
      programmeId: row.assessment.programmeId,
      lenderName: row.lenderName,
      minRoiExact: row.assessment.publishedMinRoi,
      assessmentState: row.assessment.outcome === "fully_assessed_eligible" ? "fully_assessed_eligible" as const : "preliminary" as const,
      tentativeEligibleOffer: row.assessment.outcome === "fully_assessed_eligible" ? row.assessment.funding.tentativeEligibleOffer : null,
    })),
  );
  const byProgramme = new Map(visible.map((row) => [row.assessment.programmeId, row]));
  const publishedByCode = new Map(programmes.map((row) => [row.programme.code, row.programme]));
  const cards: CompassRecommendationCardDto[] = ordered.flatMap((row) => {
    const source = byProgramme.get(row.programmeId);
    if (!source) return [];
    const outcome = source.assessment.outcome;
    const offer = outcome === "fully_assessed_eligible" ? source.assessment.funding.tentativeEligibleOffer : null;
    const exactMatch = outcome === "fully_assessed_eligible" ? source.assessment.matchPercent : null;
    const integerMatch = exactMatch?.endsWith(".000000") ? Number(exactMatch.slice(0, exactMatch.indexOf("."))) : null;
    const caption = outcome === "fully_assessed_eligible"
      ? "Eligible recommendation"
      : outcome === "preliminary"
        ? "Preliminary potential — not a confirmed offer"
        : "Unverified — this CIBIL band does not establish the lender minimum";
    const commercials = projectGovernedCardCommercials({
      programme: publishedByCode.get(source.assessment.programmeId),
      requestedAmount: source.assessment.funding.requestedAmount,
      offerAmount: offer,
      requestedTenureMonths: source.assessment.financial.appliedTenureMonths,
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
      tentativeOfferLabel: offer ? inr(offer) : null,
      tentativeOfferRupees: offer ? Number(offer) : null,
      ...(exactMatch ? { matchState: exactMatch } : {}),
      ...(integerMatch != null ? { matchScore: integerMatch } : {}),
      requestedAmountLabel: inr(source.assessment.funding.requestedAmount),
      offerCaption: caption,
      whyThisRecommendation: caption,
      programmeId: source.assessment.programmeId,
      dtoSource: "enterprise_compass_recommendations" as const,
    }];
  }).map((card, index) => ({ ...card, rank: index + 1, tier: index === 0 ? "best" as const : index === 1 ? "strong" as const : "alternative" as const }));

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
      message: "Recommendations from the Personal Loan assessment.",
      cards,
      assistedOffer: null,
      cibilNotKnownDisclaimer: validated.cibilBand === "not_known",
      dtoSource: "enterprise_compass_recommendations",
    },
  };
}
