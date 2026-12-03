/**
 * CO-CATALYST-ONE-REFINEMENT-001 — My Deals Active / Inactive classification (SSOT).
 * Presentation-only — maps existing canonical LenderCaseStage + status overlays.
 */

import {
  lenderCaseStageToPipelineStageProjection,
} from "@/lib/enterprise-deal/deal-lender-stage-map";
import { grossStageToLenderCaseStage } from "@/lib/enterprise-deal/deal-lender-stage-map";
import { countsInActiveOperationalPortfolio } from "@/lib/enterprise-deal/operational-activity";
import type { DealRegistryRow } from "@/types/deal-registry";
import type { LenderCaseStage } from "@/types/catalyst-one";

export type DealActivityClassification = "active" | "inactive";

export type DealActivityFilter = "active" | "inactive" | "all";

/** Canonical lender stages that remain in the operational working queue. */
export const MY_DEALS_ACTIVE_LENDER_STAGES = [
  "identified",
  "prelogin",
  "logged_in_wip",
  "soft_approved",
  "final_approved",
  "closure_wip",
  "disbursed",
] as const satisfies readonly LenderCaseStage[];

/** Canonical lender stages excluded from the default working queue. */
export const MY_DEALS_INACTIVE_LENDER_STAGES = [
  "hold",
  "lost",
  "post_disbursement_confirmation",
] as const satisfies readonly LenderCaseStage[];

/**
 * My Deals working-queue filter.
 * Uses the shared operational classifier. Post-disbursement confirmation and
 * won outcomes stay out of the working queue through their existing exclusions.
 */
export function classifyDealActivity(row: DealRegistryRow): DealActivityClassification {
  return countsInActiveOperationalPortfolio({
    grossStage: row.lenderCaseStage || row.grossStage,
    lifecycleStatus: row.lifecycleStatus,
    status: row.status,
    operationalStatus: row.status,
  })
    ? "active"
    : "inactive";
}

export function matchesDealActivityFilter(
  row: DealRegistryRow,
  activity: DealActivityFilter,
): boolean {
  if (activity === "all") return true;
  return classifyDealActivity(row) === activity;
}

/** Deal Stage filter composes with Activity — matches pipeline or lender canonical ids. */
export function matchesDealStageFilter(
  row: DealRegistryRow,
  grossStage: string,
): boolean {
  if (grossStage === "all") return true;
  if (row.grossStage === grossStage) return true;
  if (row.lenderCaseStage === grossStage) return true;
  if (lenderCaseStageToPipelineStageProjection(row.lenderCaseStage) === grossStage) {
    return true;
  }
  const fromFilter = grossStageToLenderCaseStage(grossStage);
  return row.lenderCaseStage === fromFilter;
}

export function countDealsByActivity(
  rows: DealRegistryRow[],
  activity: DealActivityClassification,
): number {
  let count = 0;
  for (const row of rows) {
    if (classifyDealActivity(row) === activity) count += 1;
  }
  return count;
}
