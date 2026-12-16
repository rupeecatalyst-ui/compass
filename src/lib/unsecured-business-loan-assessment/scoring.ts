import { approvedCommercialScoringContract, transferredWeights, type CommercialScoringContract } from "@/lib/commercial-intelligence/scoring-configuration";
import { createCriterionEvaluatorRegistry, type CriterionEvaluatorRegistry } from "@/lib/product-recommendation/registry";
import type { ActiveRecommendationRuleSet, CriterionEvaluation } from "@/lib/product-recommendation/types";

export const UNSECURED_BUSINESS_LOAN_SCORE_KEYS = {
  roi: "unsecuredBusinessLoan:roi",
  financialAssessment: "unsecuredBusinessLoan:financialAssessment",
  cibil: "unsecuredBusinessLoan:cibil",
  repaymentHistory: "unsecuredBusinessLoan:repaymentHistory",
} as const;

export function unsecuredBusinessLoanScoreWeights(firstTimeBorrower: boolean, contract: CommercialScoringContract): { selected: Record<string, number>; total: 100 } {
  const weights = transferredWeights(contract, firstTimeBorrower);
  return {
    selected: {
      [UNSECURED_BUSINESS_LOAN_SCORE_KEYS.roi]: weights.roi,
      [UNSECURED_BUSINESS_LOAN_SCORE_KEYS.financialAssessment]: weights.financial,
      [UNSECURED_BUSINESS_LOAN_SCORE_KEYS.cibil]: weights.bureau,
      [UNSECURED_BUSINESS_LOAN_SCORE_KEYS.repaymentHistory]: weights.conduct,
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
    weights: unsecuredBusinessLoanScoreWeights(firstTimeBorrower, approvedCommercialScoringContract("BUSINESS_LOAN_UNSECURED", "unsecured")!),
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
