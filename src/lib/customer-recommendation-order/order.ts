import { compareExactDecimal, parseExactPercent } from "@/lib/product-programme-operations/money";

export type CustomerRecommendationIdentity = {
  programmeId: string;
  lenderName: string;
  minRoiExact: string | null;
  assessmentState: "fully_assessed_eligible" | "preliminary";
  tentativeEligibleOffer: string | null;
};

function exactRoi(value: string | null): string | null {
  if (!value) return null;
  try {
    return parseExactPercent(value, "roi");
  } catch {
    return null;
  }
}

/**
 * Customer-facing order only. Internal Match % ranking is unchanged.
 * Minimum published ROI, then lender name, then programme id.
 */
export function compareCustomerRecommendationOrder(
  left: CustomerRecommendationIdentity,
  right: CustomerRecommendationIdentity,
): number {
  const leftRoi = exactRoi(left.minRoiExact);
  const rightRoi = exactRoi(right.minRoiExact);
  if (leftRoi == null && rightRoi != null) return 1;
  if (leftRoi != null && rightRoi == null) return -1;
  if (leftRoi != null && rightRoi != null) {
    const compared = compareExactDecimal(leftRoi, rightRoi);
    if (compared !== 0) return compared;
  }
  const name = left.lenderName.localeCompare(right.lenderName, "en");
  if (name !== 0) return name;
  return left.programmeId.localeCompare(right.programmeId, "en");
}

export function orderCustomerRecommendations<T extends CustomerRecommendationIdentity>(rows: readonly T[]): T[] {
  return [...rows].sort(compareCustomerRecommendationOrder);
}
