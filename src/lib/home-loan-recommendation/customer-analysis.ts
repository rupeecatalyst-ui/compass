/**
 * Customer analysis for Home Loan and Home Loan Balance Transfer.
 * The Home Loan recommendation engine is the authority. COMPASS projects it.
 */

import { calculateAdvantageFromSchedule } from "@/lib/compass-advantage/calculate";
import type { CompassAdvantageScheduleInput } from "@/types/compass-advantage-commercial";
import type { CompassRecommendationsDto } from "@/types/compass-customer-gateway";
import { customerInputFromCompassAnswers } from "./compass-answers";
import {
  runHomeLoanRecommendationEngine,
  type AssessableProgramme,
  type HomeLoanRecommendationEngineResult,
} from "./engine";
import { projectHlBtEngineRecommendations } from "../../../server/services/compass-customer-gateway/compass-recommendations.service";

export const GOVERNED_HOME_LOAN_PRODUCTS = ["HOME_LOAN", "HOME_LOAN_BT"] as const;

export type GovernedHomeLoanProduct = (typeof GOVERNED_HOME_LOAN_PRODUCTS)[number];

export function usesHomeLoanRecommendationEngine(enterpriseProductCode: string): boolean {
  return (GOVERNED_HOME_LOAN_PRODUCTS as readonly string[]).includes(enterpriseProductCode);
}

export type AdvantageBaseDecision =
  | { kind: "tentative_offer"; amountRupees: number; lenderRef: string }
  | { kind: "unavailable"; reason: "assisted_offer_without_eligible_amount" | "tentative_offer_required" };

export function authoritativeAdvantageBase(input: {
  result: HomeLoanRecommendationEngineResult;
  selectedLenderRef?: string | null;
}): AdvantageBaseDecision {
  if (input.result.outcome !== "lender_offers" || input.result.cards.length === 0) {
    return { kind: "unavailable", reason: "assisted_offer_without_eligible_amount" };
  }
  const selected = input.selectedLenderRef
    ? input.result.cards.find((card) => `lender:${card.lenderId}` === input.selectedLenderRef)
    : undefined;
  const card = selected ?? input.result.cards[0];
  if (!card || card.tentativeOfferRupees == null || card.tentativeOfferRupees <= 0) {
    return { kind: "unavailable", reason: "tentative_offer_required" };
  }
  return {
    kind: "tentative_offer",
    amountRupees: card.tentativeOfferRupees,
    lenderRef: `lender:${card.lenderId}`,
  };
}

export function advantageForGovernedCustomer(input: {
  enterpriseProductCode: GovernedHomeLoanProduct;
  schedule: CompassAdvantageScheduleInput | null;
  requestedAmountRupees: number | null;
  base: AdvantageBaseDecision;
}) {
  const requested =
    input.requestedAmountRupees != null && input.requestedAmountRupees > 0
      ? String(input.requestedAmountRupees)
      : null;
  if (input.base.kind !== "tentative_offer") {
    return calculateAdvantageFromSchedule({
      schedule: null,
      productCode: input.enterpriseProductCode,
      requestedLoanAmount: requested,
      unavailableStatus: "required_inputs_unavailable",
      unavailableReason: input.base.reason,
    });
  }
  return calculateAdvantageFromSchedule({
    schedule: input.schedule,
    productCode: input.enterpriseProductCode,
    requestedLoanAmount: requested,
    calculationBaseAmount: String(input.base.amountRupees),
    calculationBaseKind: "tentative_offer",
  });
}

export function composeGovernedCustomerAnalysis(input: {
  productCode: "home-loan" | "home-loan-balance-transfer";
  enterpriseProductCode: GovernedHomeLoanProduct;
  answers: Record<string, unknown>;
  programmes: AssessableProgramme[];
  schedule: CompassAdvantageScheduleInput | null;
  selectedLenderRef?: string | null;
  now?: Date;
}): {
  recommendations: CompassRecommendationsDto;
  engine: HomeLoanRecommendationEngineResult;
  advantageBase: AdvantageBaseDecision;
  advantage: ReturnType<typeof advantageForGovernedCustomer>;
  requestedAmountRupees: number | null;
} {
  const customer = customerInputFromCompassAnswers(input.productCode, input.answers);
  const engine = runHomeLoanRecommendationEngine({
    customer,
    programmes: input.programmes,
    now: input.now,
  });
  const recommendations = projectHlBtEngineRecommendations(engine);
  const advantageBase = authoritativeAdvantageBase({
    result: engine,
    selectedLenderRef: input.selectedLenderRef,
  });
  return {
    recommendations,
    engine,
    advantageBase,
    advantage: advantageForGovernedCustomer({
      enterpriseProductCode: input.enterpriseProductCode,
      schedule: input.schedule,
      requestedAmountRupees: customer.requiredAmountRupees,
      base: advantageBase,
    }),
    requestedAmountRupees: customer.requiredAmountRupees,
  };
}
