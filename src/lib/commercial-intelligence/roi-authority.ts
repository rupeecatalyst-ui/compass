import {
  resolveEffectiveRoiCategoryConfiguration,
  type RoiCategoryConfigurationRow,
  type RoiCategorySecurityProfile,
} from "@/lib/lender-category-gate/roi-category-configuration";
import type { RoiCategoryLimits } from "@/lib/lender-category-gate/category";

export type RoiAuthority =
  | { status: "governed"; limits: RoiCategoryLimits; versionNumber: number }
  | { status: "preparation"; limits: RoiCategoryLimits }
  | { status: "fail_closed"; reason: "missing" | "unapproved" | "invalid"; detail?: string };

/**
 * An effective active configuration is authoritative.
 * Preparation constants apply only while that product has no configuration rows.
 * A draft, unapproved, ambiguous, or invalid row fails closed and does not return to the constants.
 */
export function resolveRoiAuthority(input: {
  rows: readonly RoiCategoryConfigurationRow[];
  productCode: string;
  securityProfile: RoiCategorySecurityProfile;
  preparationLimits: RoiCategoryLimits | null;
}): RoiAuthority {
  const resolution = resolveEffectiveRoiCategoryConfiguration(input.rows, input.productCode, input.securityProfile);
  if (resolution.status === "effective") {
    return { status: "governed", limits: resolution.limits, versionNumber: resolution.versionNumber };
  }
  if (resolution.status === "missing" && input.preparationLimits) {
    return { status: "preparation", limits: input.preparationLimits };
  }
  if (resolution.status === "missing") return { status: "fail_closed", reason: "missing" };
  if (resolution.status === "invalid") return { status: "fail_closed", reason: "invalid", detail: resolution.reason };
  return { status: "fail_closed", reason: "unapproved" };
}
