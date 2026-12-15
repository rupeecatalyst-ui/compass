import { compassAdvantageIsDisplayable, type CompassAdvantageResult } from "@/services/catalyst-one/types";

/**
 * How COMPASS presents an assessment Catalyst One has already classified.
 * Fixture outcomes used in certification are not lender eligibility.
 */
export type CompassAssessmentOutcome =
  | "lender_recommendations"
  | "assisted_offer"
  | "technical_failure"
  | "not_ready";

export type AdvantageScreen =
  | "wait"
  | "show_advantage"
  | "lender_recommendations"
  | "assisted_offer"
  | "retry"
  | "not_ready";

/** Same reading as Catalyst One `compassAssessmentOutcome`, for a response that omitted the explicit field. */
export function assessmentOutcomeFromExistingFields(input: {
  recommendationsStatus?: "ready" | "pending" | "unavailable" | null;
  lenderCount: number;
  assistedOffer: boolean;
}): CompassAssessmentOutcome | null {
  if (!input.recommendationsStatus) return null;
  if (input.recommendationsStatus === "unavailable") return "technical_failure";
  if (input.lenderCount > 0) return "lender_recommendations";
  if (input.assistedOffer) return "assisted_offer";
  return "not_ready";
}

export function advantageScreen(input: {
  assessmentOutcome: CompassAssessmentOutcome | null;
  advantageDisplayable: boolean;
}): AdvantageScreen {
  switch (input.assessmentOutcome) {
    case "technical_failure":
      return "retry";
    case "assisted_offer":
      return "assisted_offer";
    case "not_ready":
      return "not_ready";
    case "lender_recommendations":
      return input.advantageDisplayable ? "show_advantage" : "lender_recommendations";
    default:
      return "wait";
  }
}

export function publishedAdvantageIsDisplayable(
  advantage: CompassAdvantageResult | null | undefined,
  currentRequestedAmount: number | null,
): boolean {
  if (!compassAdvantageIsDisplayable(advantage)) return false;
  const requested = advantage?.requestedLoanAmount;
  if (requested == null || requested === "" || !Number.isFinite(Number(requested))) return false;
  // No conflicting declared amount yet. The assessment already names its requested amount.
  if (currentRequestedAmount == null) return true;
  return Math.round(Number(requested)) === currentRequestedAmount;
}

/** Skip the Advantage stage only after a successful assessment with nothing to show there. */
export function shouldSkipUnavailableAdvantageStage(input: {
  assessmentOutcome: CompassAssessmentOutcome | null;
  advantageDisplayable: boolean;
}): boolean {
  const screen = advantageScreen(input);
  return screen === "lender_recommendations" || screen === "assisted_offer";
}
