import {
  categoryFromMinimumRoi,
  type LenderRoiCategory,
  type RoiCategoryLimits,
} from "@/lib/lender-category-gate/category";
import { compareExactDecimal, parseExactPercent } from "@/lib/product-programme-operations/money";

/**
 * Published ROI category thresholds.
 * Category A is at or below the first threshold.
 * Category B is above the first and at or below the second.
 * Category C is above the second.
 * There is no product fallback. A missing or unapproved row does not categorise.
 */
export const ROI_CATEGORY_CONFIGURATION_PROFILES = [
  { productCode: "PERSONAL_LOAN", securityProfile: "unsecured" },
  { productCode: "LAP", securityProfile: "secured" },
  { productCode: "BUSINESS_LOAN_UNSECURED", securityProfile: "unsecured" },
  { productCode: "WORKING_CAPITAL_SECURED", securityProfile: "secured" },
  { productCode: "WORKING_CAPITAL_UNSECURED", securityProfile: "unsecured" },
  { productCode: "EDUCATION_LOAN", securityProfile: "secured" },
  { productCode: "EDUCATION_LOAN", securityProfile: "unsecured" },
] as const;

export type RoiCategorySecurityProfile = "secured" | "unsecured";

export type RoiCategoryConfigurationRow = {
  id: string;
  productCode: string;
  securityProfile: RoiCategorySecurityProfile;
  categoryAAtMost: string;
  categoryBAtMost: string;
  lineageId: string;
  versionNumber: number;
  previousVersionId: string | null;
  lifecycleStatus: "draft" | "checker_review" | "approved" | "rejected" | "active" | "superseded";
  labelledUnapproved: boolean;
  simulationOnly: boolean;
  makerUserId: string;
  checkerUserId?: string | null;
  isDeleted?: boolean;
};

export type RoiCategoryResolution =
  | { status: "effective"; configurationId: string; versionNumber: number; limits: RoiCategoryLimits }
  | { status: "missing" }
  | { status: "unapproved" }
  | { status: "invalid"; reason: string };

const NON_FUNDED_FACILITIES = new Set(["letter_of_credit", "bank_guarantee"]);

export function isConfigurableRoiCategoryProfile(productCode: string, securityProfile: string): boolean {
  return ROI_CATEGORY_CONFIGURATION_PROFILES.some(
    (profile) => profile.productCode === productCode && profile.securityProfile === securityProfile,
  );
}

export function validateRoiCategoryThresholds(categoryAAtMost: string, categoryBAtMost: string): { ok: true; limits: RoiCategoryLimits } | { ok: false; reason: string } {
  let categoryA: string | null;
  let categoryB: string | null;
  try {
    categoryA = parseExactPercent(categoryAAtMost, "categoryA");
    categoryB = parseExactPercent(categoryBAtMost, "categoryB");
  } catch {
    return { ok: false, reason: "ROI_CATEGORY_PRECISION_INVALID" };
  }
  if (!categoryA || !categoryB) return { ok: false, reason: "ROI_CATEGORY_PRECISION_INVALID" };
  if (categoryA.startsWith("-") || categoryB.startsWith("-")) return { ok: false, reason: "ROI_CATEGORY_PRECISION_INVALID" };
  if (compareExactDecimal(categoryA, categoryB) >= 0) return { ok: false, reason: "ROI_CATEGORY_RANGE_GAP_OR_OVERLAP" };
  return { ok: true, limits: { categoryAAtMost: categoryA, categoryBAtMost: categoryB } };
}

export function planRoiCategoryConfigurationDraft(input: {
  productCode: string;
  securityProfile: string;
  categoryAAtMost: string;
  categoryBAtMost: string;
  existing: RoiCategoryConfigurationRow[];
}): { ok: true; row: Omit<RoiCategoryConfigurationRow, "id" | "makerUserId" | "labelledUnapproved" | "simulationOnly"> } | { ok: false; reason: string } {
  if (!isConfigurableRoiCategoryProfile(input.productCode, input.securityProfile)) {
    return { ok: false, reason: "ROI_CATEGORY_PROFILE_NOT_CONFIGURABLE" };
  }
  const validated = validateRoiCategoryThresholds(input.categoryAAtMost, input.categoryBAtMost);
  if (!validated.ok) return validated;
  const profile = input.securityProfile as RoiCategorySecurityProfile;
  const rows = input.existing.filter(
    (row) => row.productCode === input.productCode && row.securityProfile === profile && row.isDeleted !== true,
  );
  const inFlight = rows.find((row) => row.lifecycleStatus === "draft" || row.lifecycleStatus === "checker_review" || row.lifecycleStatus === "approved");
  if (inFlight) return { ok: false, reason: "ROI_CATEGORY_VERSION_IN_FLIGHT" };
  const latest = [...rows].sort((left, right) => right.versionNumber - left.versionNumber)[0];
  return {
    ok: true,
    row: {
      productCode: input.productCode,
      securityProfile: profile,
      categoryAAtMost: validated.limits.categoryAAtMost,
      categoryBAtMost: validated.limits.categoryBAtMost,
      lineageId: latest?.lineageId ?? `${input.productCode}:${profile}`,
      versionNumber: latest ? latest.versionNumber + 1 : 1,
      previousVersionId: latest?.id ?? null,
      lifecycleStatus: "draft",
      checkerUserId: null,
    },
  };
}

export type RoiCategoryTransitionAction = "submit_review" | "approve" | "reject" | "activate";

export function createRoiCategoryDraftRow(input: {
  id: string;
  makerUserId: string;
  productCode: string;
  securityProfile: string;
  categoryAAtMost: string;
  categoryBAtMost: string;
  existing: RoiCategoryConfigurationRow[];
}): { ok: true; row: RoiCategoryConfigurationRow } | { ok: false; reason: string } {
  const planned = planRoiCategoryConfigurationDraft(input);
  if (!planned.ok) return planned;
  return {
    ok: true,
    row: {
      ...planned.row,
      id: input.id,
      makerUserId: input.makerUserId,
      labelledUnapproved: true,
      simulationOnly: true,
    },
  };
}

export function transitionRoiCategoryConfiguration(input: {
  rows: RoiCategoryConfigurationRow[];
  rowId: string;
  action: RoiCategoryTransitionAction;
  actorUserId: string;
}): { ok: true; rows: RoiCategoryConfigurationRow[] } | { ok: false; reason: string } {
  const row = input.rows.find((item) => item.id === input.rowId && item.isDeleted !== true);
  if (!row) return { ok: false, reason: "ROI_CATEGORY_VERSION_MISSING" };
  if (input.action === "submit_review" && row.lifecycleStatus !== "draft") {
    return { ok: false, reason: "ROI_CATEGORY_TRANSITION_INVALID" };
  }
  if ((input.action === "approve" || input.action === "reject") && row.lifecycleStatus !== "checker_review") {
    return { ok: false, reason: "ROI_CATEGORY_TRANSITION_INVALID" };
  }
  if ((input.action === "approve" || input.action === "activate") && row.makerUserId === input.actorUserId) {
    return { ok: false, reason: "ROI_CATEGORY_MAKER_CHECKER" };
  }
  if (input.action === "activate") {
    return activateRoiCategoryConfiguration({
      rows: input.rows,
      rowId: input.rowId,
      checkerUserId: input.actorUserId,
    });
  }
  return {
    ok: true,
    rows: input.rows.map((item) => {
      if (item.id !== row.id) return item;
      if (input.action === "submit_review") return { ...item, lifecycleStatus: "checker_review" };
      if (input.action === "reject") {
        return { ...item, lifecycleStatus: "rejected", checkerUserId: input.actorUserId };
      }
      return {
        ...item,
        lifecycleStatus: "approved",
        checkerUserId: input.actorUserId,
        labelledUnapproved: false,
        simulationOnly: false,
      };
    }),
  };
}

export function roiCategoryAuthorityStatement(resolution: RoiCategoryResolution): string {
  if (resolution.status === "effective") {
    return `ROI category configuration version ${resolution.versionNumber} is in effect.`;
  }
  if (resolution.status === "unapproved") return "ROI category configuration is not approved.";
  if (resolution.status === "invalid") return "ROI category configuration is invalid.";
  return "ROI category configuration is not published.";
}

export function activateRoiCategoryConfiguration(input: {
  rows: RoiCategoryConfigurationRow[];
  rowId: string;
  checkerUserId: string;
}): { ok: true; rows: RoiCategoryConfigurationRow[] } | { ok: false; reason: string } {
  const row = input.rows.find((item) => item.id === input.rowId && item.isDeleted !== true);
  if (!row) return { ok: false, reason: "ROI_CATEGORY_VERSION_MISSING" };
  if (row.lifecycleStatus !== "approved") return { ok: false, reason: "ROI_CATEGORY_NOT_APPROVED" };
  if (row.labelledUnapproved || row.simulationOnly) return { ok: false, reason: "ROI_CATEGORY_UNAPPROVED" };
  const validated = validateRoiCategoryThresholds(row.categoryAAtMost, row.categoryBAtMost);
  if (!validated.ok) return validated;
  return {
    ok: true,
    rows: input.rows.map((item) => {
      if (item.id === row.id) {
        return { ...item, lifecycleStatus: "active", checkerUserId: input.checkerUserId, categoryAAtMost: validated.limits.categoryAAtMost, categoryBAtMost: validated.limits.categoryBAtMost };
      }
      if (
        item.productCode === row.productCode &&
        item.securityProfile === row.securityProfile &&
        item.lifecycleStatus === "active"
      ) {
        return { ...item, lifecycleStatus: "superseded" };
      }
      return item;
    }),
  };
}

export function resolveEffectiveRoiCategoryConfiguration(
  rows: readonly RoiCategoryConfigurationRow[],
  productCode: string,
  securityProfile: RoiCategorySecurityProfile,
): RoiCategoryResolution {
  const profileRows = rows.filter(
    (row) => row.productCode === productCode && row.securityProfile === securityProfile && row.isDeleted !== true,
  );
  if (profileRows.length === 0) return { status: "missing" };
  const active = profileRows.filter(
    (row) => row.lifecycleStatus === "active" && !row.labelledUnapproved && !row.simulationOnly,
  );
  if (active.length > 1) return { status: "invalid", reason: "ROI_CATEGORY_AMBIGUOUS_ACTIVE_VERSION" };
  if (active.length === 0) return { status: "unapproved" };
  const validated = validateRoiCategoryThresholds(active[0]!.categoryAAtMost, active[0]!.categoryBAtMost);
  if (!validated.ok) return { status: "invalid", reason: validated.reason };
  return {
    status: "effective",
    configurationId: active[0]!.id,
    versionNumber: active[0]!.versionNumber,
    limits: validated.limits,
  };
}

export function categorisePublishedInterestRate(
  rateExact: string | null,
  resolution: RoiCategoryResolution,
): { status: "missing" } | { status: "unapproved" } | { status: "invalid"; reason: string } | { status: "category"; category: LenderRoiCategory | null; versionNumber: number } {
  if (resolution.status !== "effective") return resolution;
  return {
    status: "category",
    category: categoryFromMinimumRoi(rateExact, resolution.limits),
    versionNumber: resolution.versionNumber,
  };
}

export function categoriseFacilityRate(input: {
  facilityType: string;
  rateOrCommission: string | null;
  resolution: RoiCategoryResolution;
}): { status: "not_roi" } | ReturnType<typeof categorisePublishedInterestRate> {
  if (NON_FUNDED_FACILITIES.has(input.facilityType)) return { status: "not_roi" };
  if (input.rateOrCommission === "not_known") {
    if (input.resolution.status !== "effective") return input.resolution;
    return { status: "category", category: null, versionNumber: input.resolution.versionNumber };
  }
  return categorisePublishedInterestRate(input.rateOrCommission, input.resolution);
}
