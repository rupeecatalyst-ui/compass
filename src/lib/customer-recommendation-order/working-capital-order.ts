import { compareMoney } from "@/lib/lender-policy-evaluation/funding";
import { compareExactDecimal, parseExactPercent } from "@/lib/product-programme-operations/money";

export type WorkingCapitalRankingIdentity = {
  programmeId: string;
  lenderId?: string | null;
  lenderName: string;
  minRoiExact: string | null;
  maxLoanAmountExact?: string | null;
};

export type WorkingCapitalRankingContext = {
  fundingObjective: string;
  hasExistingFacilities: boolean;
  existingLenderIds: readonly string[];
  existingLenderNames: readonly string[];
  existingRateExact: string | null;
  requestedAmount: string | null;
  fundingPurposes: readonly string[];
};

function exactRoi(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    return parseExactPercent(value, "roi");
  } catch {
    return null;
  }
}

function reducesExistingRoi(programmeRoi: string | null, existingRoi: string | null): boolean {
  const left = exactRoi(programmeRoi);
  const right = exactRoi(existingRoi);
  if (!left || !right) return false;
  return compareExactDecimal(left, right) < 0;
}

function supportsRequestedAmount(maxAmount: string | null | undefined, requested: string | null): boolean {
  if (!requested) return true;
  if (!maxAmount) return false;
  const compared = compareMoney(maxAmount, requested);
  return compared != null && compared >= 0;
}

function retainsExistingInstitution(
  row: WorkingCapitalRankingIdentity,
  context: WorkingCapitalRankingContext,
): boolean {
  const lenderId = row.lenderId?.trim() ?? "";
  if (lenderId && context.existingLenderIds.some((id) => id === lenderId)) return true;
  const name = row.lenderName.trim().toLowerCase();
  return context.existingLenderNames.some((item) => item.trim().toLowerCase() === name);
}

function objectiveRank(row: WorkingCapitalRankingIdentity, context: WorkingCapitalRankingContext): number {
  const renewal = context.fundingPurposes.includes("refinancing");
  if (renewal && retainsExistingInstitution(row, context)) return 0;
  if (context.fundingObjective === "retain_institution" && retainsExistingInstitution(row, context)) return 0;
  if (context.fundingObjective === "reduce_roi" && reducesExistingRoi(row.minRoiExact, context.existingRateExact)) return 0;
  if (context.fundingObjective === "additional_funding" && supportsRequestedAmount(row.maxLoanAmountExact, context.requestedAmount)) {
    return 0;
  }
  if (
    context.fundingObjective === "both"
    && reducesExistingRoi(row.minRoiExact, context.existingRateExact)
    && supportsRequestedAmount(row.maxLoanAmountExact, context.requestedAmount)
  ) {
    return 0;
  }
  if (!context.hasExistingFacilities || context.fundingObjective === "explore" || !context.fundingObjective) return 1;
  return 1;
}

/**
 * Working Capital customer order follows the approved funding objective.
 * It is not a universal lowest-ROI sort. Lender name and programme id break remaining ties.
 */
export function compareWorkingCapitalRecommendationOrder(
  left: WorkingCapitalRankingIdentity,
  right: WorkingCapitalRankingIdentity,
  context: WorkingCapitalRankingContext,
): number {
  const objective = objectiveRank(left, context) - objectiveRank(right, context);
  if (objective !== 0) return objective;
  const name = left.lenderName.localeCompare(right.lenderName, "en");
  if (name !== 0) return name;
  return left.programmeId.localeCompare(right.programmeId, "en");
}

export function orderWorkingCapitalRecommendations<T extends WorkingCapitalRankingIdentity>(
  rows: readonly T[],
  context: WorkingCapitalRankingContext,
): T[] {
  return [...rows].sort((left, right) => compareWorkingCapitalRecommendationOrder(left, right, context));
}
