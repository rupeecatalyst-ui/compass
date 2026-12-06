import type { GovernedFact } from "@/lib/lender-policy-evaluation/facts";
import { compareExactDecimal, parseExactPercent } from "@/lib/product-programme-operations/money";

export const LENDER_ROI_CATEGORIES = ["A", "B", "C"] as const;
export type LenderRoiCategory = (typeof LENDER_ROI_CATEGORIES)[number];

export type RoiCategoryLimits = {
  categoryAAtMost: string;
  categoryBAtMost: string;
};

export function categoryFromMinimumRoi(
  minRoiExact: string | null,
  limits: RoiCategoryLimits,
): LenderRoiCategory | null {
  if (!minRoiExact) return null;
  try {
    const roi = parseExactPercent(minRoiExact, "roi");
    const categoryA = parseExactPercent(limits.categoryAAtMost, "categoryA");
    const categoryB = parseExactPercent(limits.categoryBAtMost, "categoryB");
    if (!roi || !categoryA || !categoryB) return null;
    if (compareExactDecimal(roi, categoryA) <= 0) return "A";
    if (compareExactDecimal(roi, categoryB) <= 0) return "B";
    return "C";
  } catch {
    return null;
  }
}

export type CibilCategoryAllowance =
  | { status: "unverified" }
  | { status: "allowed"; categories: readonly LenderRoiCategory[] };

/**
 * Explicit Not Known is Category A only.
 * A known score below 700 is Category C only.
 * A known score of 700 or above may see A, B, and C.
 * An unanswered score stays unverified and is not treated as Not Known.
 */
export function cibilCategoryAllowance(fact: GovernedFact<number>): CibilCategoryAllowance {
  if (fact.state === "explicitly_unknown") return { status: "allowed", categories: ["A"] };
  if (fact.state !== "known" || fact.value == null || !Number.isFinite(fact.value)) {
    return { status: "unverified" };
  }
  if (fact.value < 700) return { status: "allowed", categories: ["C"] };
  return { status: "allowed", categories: ["A", "B", "C"] };
}

export function categoryGateAllows(
  category: LenderRoiCategory | null,
  allowance: CibilCategoryAllowance,
): "included" | "excluded" | "unverified" {
  if (allowance.status === "unverified") return "unverified";
  if (category == null) return "unverified";
  return allowance.categories.includes(category) ? "included" : "excluded";
}
