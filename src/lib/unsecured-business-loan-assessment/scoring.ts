import { createCriterionEvaluatorRegistry, type CriterionEvaluatorRegistry } from "@/lib/product-recommendation/registry";
import type { ActiveRecommendationRuleSet, CriterionEvaluation } from "@/lib/product-recommendation/types";

export const UNSECURED_BUSINESS_LOAN_SCORE_KEYS = {
  roi: "unsecuredBusinessLoan:roi",
  financialAssessment: "unsecuredBusinessLoan:financialAssessment",
  cibil: "unsecuredBusinessLoan:cibil",
  repaymentHistory: "unsecuredBusinessLoan:repaymentHistory",
} as const;

export function unsecuredBusinessLoanScoreWeights(firstTimeBorrower: boolean): { selected: Record<string, number>; total: 100 } {
  if (firstTimeBorrower) {
    return {
      selected: {
        [UNSECURED_BUSINESS_LOAN_SCORE_KEYS.roi]: 20,
        [UNSECURED_BUSINESS_LOAN_SCORE_KEYS.financialAssessment]: 40,
        [UNSECURED_BUSINESS_LOAN_SCORE_KEYS.cibil]: 40,
        [UNSECURED_BUSINESS_LOAN_SCORE_KEYS.repaymentHistory]: 0,
      },
      total: 100,
    };
  }
  return {
    selected: {
      [UNSECURED_BUSINESS_LOAN_SCORE_KEYS.roi]: 20,
      [UNSECURED_BUSINESS_LOAN_SCORE_KEYS.financialAssessment]: 40,
      [UNSECURED_BUSINESS_LOAN_SCORE_KEYS.cibil]: 15,
      [UNSECURED_BUSINESS_LOAN_SCORE_KEYS.repaymentHistory]: 25,
    },
    total: 100,
  };
}

export function unsecuredBusinessLoanLocalRuleSet(firstTimeBorrower: boolean): ActiveRecommendationRuleSet {
  return {
    id: "local-unsecured-business-loan-rule-set",
    organizationId: "local-certification",
    productCode: "BUSINESS_LOAN_UNSECURED",
    lineageId: "local-unsecured-business-loan-rule-set",
    versionNumber: 1,
    weights: unsecuredBusinessLoanScoreWeights(firstTimeBorrower),
    labelledUnapproved: false,
    simulationOnly: false,
    lifecycleStatus: "active",
  };
}

export function unsecuredBusinessLoanPendingScoreRegistry(): CriterionEvaluatorRegistry {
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
    [UNSECURED_BUSINESS_LOAN_SCORE_KEYS.roi]: pending,
    [UNSECURED_BUSINESS_LOAN_SCORE_KEYS.financialAssessment]: pending,
    [UNSECURED_BUSINESS_LOAN_SCORE_KEYS.cibil]: pending,
    [UNSECURED_BUSINESS_LOAN_SCORE_KEYS.repaymentHistory]: pending,
  });
}
