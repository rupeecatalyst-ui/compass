import { createCriterionEvaluatorRegistry, type CriterionEvaluatorRegistry } from "@/lib/product-recommendation/registry";
import type { ActiveRecommendationRuleSet, CriterionEvaluation } from "@/lib/product-recommendation/types";

export const LAP_SCORE_KEYS = {
  roi: "lap:roi",
  ltv: "lap:ltv",
  financialAssessment: "lap:financialAssessment",
  cibil: "lap:cibil",
  repaymentHistory: "lap:repaymentHistory",
} as const;

export const LAP_UNRESOLVED_SCORE_CONVERSIONS = [
  {
    component: "roi",
    weight: 20,
    missingConfiguration:
      "No LAP ROI-to-score curve is governed. roi_bps_from_best is the Home Loan V1 basis-point curve and is not used.",
  },
  {
    component: "ltv",
    weight: 20,
    missingConfiguration:
      "No LAP LTV-to-score curve is governed. ltv_lower_better_bands is the Home Loan V1 curve and is not a lender LAP LTV policy.",
  },
  {
    component: "financialAssessment",
    weight: 20,
    missingConfiguration:
      "No governed conversion from turnover, profitability, EBITDA, or banking conduct into a LAP financial score. Turnover is not treated as income.",
  },
  {
    component: "cibil",
    weight: 15,
    missingConfiguration:
      "assessment:cibil.exactScore is inputs_wired_scoring_contract_pending. An unavailable CIBIL weight stays on CIBIL.",
  },
  {
    component: "repaymentHistory",
    weight: 25,
    missingConfiguration: "No repayment-history score-conversion evaluator, band, or threshold is governed.",
  },
] as const;

export function lapScoreWeights(input: {
  firstTimeBorrower: boolean;
  cibilAvailable: boolean;
}): { selected: Record<string, number>; total: 100 } {
  void input.cibilAvailable;
  if (input.firstTimeBorrower) {
    return {
      selected: {
        [LAP_SCORE_KEYS.roi]: 20,
        [LAP_SCORE_KEYS.ltv]: 20,
        [LAP_SCORE_KEYS.financialAssessment]: 20,
        [LAP_SCORE_KEYS.cibil]: 40,
        [LAP_SCORE_KEYS.repaymentHistory]: 0,
      },
      total: 100,
    };
  }
  return {
    selected: {
      [LAP_SCORE_KEYS.roi]: 20,
      [LAP_SCORE_KEYS.ltv]: 20,
      [LAP_SCORE_KEYS.financialAssessment]: 20,
      [LAP_SCORE_KEYS.cibil]: 15,
      [LAP_SCORE_KEYS.repaymentHistory]: 25,
    },
    total: 100,
  };
}

export function lapLocalRuleSet(input: {
  firstTimeBorrower: boolean;
  cibilAvailable: boolean;
}): ActiveRecommendationRuleSet {
  return {
    id: "local-lap-rule-set",
    organizationId: "local-certification",
    productCode: "LAP",
    lineageId: "local-lap-rule-set",
    versionNumber: 1,
    weights: lapScoreWeights(input),
    labelledUnapproved: false,
    simulationOnly: false,
    lifecycleStatus: "active",
  };
}

export function lapPendingScoreRegistry(): CriterionEvaluatorRegistry {
  const pending = ({
    criterionKey,
    weightPercent,
  }: {
    criterionKey: string;
    weightPercent: number;
    context: Readonly<Record<string, unknown>>;
  }): CriterionEvaluation => ({
    criterionKey,
    status: "scoring_contract_pending",
    criterionScore: null,
    weightPercent,
    weightedContribution: null,
    reason: "SCORING_CONTRACT_PENDING",
  });
  return createCriterionEvaluatorRegistry({
    [LAP_SCORE_KEYS.roi]: pending,
    [LAP_SCORE_KEYS.ltv]: pending,
    [LAP_SCORE_KEYS.financialAssessment]: pending,
    [LAP_SCORE_KEYS.cibil]: pending,
    [LAP_SCORE_KEYS.repaymentHistory]: pending,
  });
}
