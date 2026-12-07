/**
 * Authoritative reading of an analysis that Catalyst One has already produced.
 * This does not assess eligibility and does not calculate Advantage.
 * HTTP status is not an input: a 200 response can still be a technical failure.
 */
export const COMPASS_ASSESSMENT_OUTCOMES = [
  "lender_recommendations",
  "assisted_offer",
  "technical_failure",
  "not_ready",
] as const;

export type CompassAssessmentOutcome = (typeof COMPASS_ASSESSMENT_OUTCOMES)[number];

export function compassAssessmentOutcome(recommendations: {
  status: "ready" | "pending" | "unavailable";
  cards?: readonly unknown[] | null;
  assistedOffer?: unknown | null;
}): CompassAssessmentOutcome {
  if (recommendations.status === "unavailable") return "technical_failure";
  if ((recommendations.cards?.length ?? 0) > 0) return "lender_recommendations";
  if (recommendations.assistedOffer) return "assisted_offer";
  return "not_ready";
}
