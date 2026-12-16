import { approvedCommercialScoringContract, transferredWeights, type CommercialScoringContract } from "@/lib/commercial-intelligence/scoring-configuration";
import { createCriterionEvaluatorRegistry, type CriterionEvaluatorRegistry } from "@/lib/product-recommendation/registry";
import type { ActiveRecommendationRuleSet, CriterionEvaluation } from "@/lib/product-recommendation/types";

export const PERSONAL_LOAN_SCORE_KEYS = {
  roi: "personalLoan:roi",
  incomeDbr: "personalLoan:incomeDbr",
  cibil: "personalLoan:cibil",
  repaymentHistory: "personalLoan:repaymentHistory",
} as const;

export const PERSONAL_LOAN_UNRESOLVED_SCORE_CONVERSIONS = [
  {
    component: "roi",
    weight: 20,
    missingConfiguration:
      "No Personal Loan ROI-to-score curve is governed. roi_bps_from_best is the Home Loan V1 basis-point curve and is not used.",
  },
  {
    component: "incomeDbr",
    weight: 40,
    missingConfiguration:
      "No Personal Loan DBR-to-score curve is governed. foir_lower_better_bands is the Home Loan V1 FOIR curve and is not used.",
  },
  {
    component: "cibil",
    weight: 15,
    missingConfiguration:
      "assessment:cibil.exactScore is inputs_wired_scoring_contract_pending. An unavailable CIBIL weight stays on CIBIL and is not moved to another component.",
  },
  {
    component: "repaymentHistory",
    weight: 25,
    missingConfiguration: "No repayment-history score-conversion evaluator, band, or threshold is governed.",
  },
] as const;

function pendingEvaluator(): CriterionEvaluation["status"] {
  return "scoring_contract_pending";
}

/**
 * Approved weights only. First-time borrowers move the whole repayment-history weight onto CIBIL.
 * A missing CIBIL score does not change the weights.
 */
export function personalLoanScoreWeights(input: {
  firstTimeBorrower: boolean;
  cibilAvailable: boolean;
  contract: CommercialScoringContract;
}): { selected: Record<string, number>; total: 100 } {
  void input.cibilAvailable;
  const weights = transferredWeights(input.contract, input.firstTimeBorrower);
  return {
    selected: {
      [PERSONAL_LOAN_SCORE_KEYS.roi]: weights.roi,
      [PERSONAL_LOAN_SCORE_KEYS.incomeDbr]: weights.financial,
      [PERSONAL_LOAN_SCORE_KEYS.cibil]: weights.bureau,
      [PERSONAL_LOAN_SCORE_KEYS.repaymentHistory]: weights.conduct,
    },
    total: 100,
  };
}

export function personalLoanLocalRuleSet(input: {
  firstTimeBorrower: boolean;
  cibilAvailable: boolean;
}): ActiveRecommendationRuleSet {
  return {
    id: "local-personal-loan-rule-set",
    organizationId: "local-certification",
    productCode: "PERSONAL_LOAN",
    lineageId: "local-personal-loan-rule-set",
    versionNumber: 1,
    weights: personalLoanScoreWeights({ ...input, contract: approvedCommercialScoringContract("PERSONAL_LOAN", "unsecured")! }),
    labelledUnapproved: false,
    simulationOnly: false,
    lifecycleStatus: "active",
  };
}

/** Local fixture registry. Every approved weight resolves to a pending contract, not a Home Loan curve. */
export function personalLoanPendingScoreRegistry(): CriterionEvaluatorRegistry {
  const pending = ({
    criterionKey,
    weightPercent,
  }: {
    criterionKey: string;
    weightPercent: number;
    context: Readonly<Record<string, unknown>>;
  }): CriterionEvaluation => ({
    criterionKey,
    status: pendingEvaluator(),
    criterionScore: null,
    weightPercent,
    weightedContribution: null,
    reason: "SCORING_CONTRACT_PENDING",
  });
  return createCriterionEvaluatorRegistry({
    [PERSONAL_LOAN_SCORE_KEYS.roi]: pending,
    [PERSONAL_LOAN_SCORE_KEYS.incomeDbr]: pending,
    [PERSONAL_LOAN_SCORE_KEYS.cibil]: pending,
    [PERSONAL_LOAN_SCORE_KEYS.repaymentHistory]: pending,
  });
}
