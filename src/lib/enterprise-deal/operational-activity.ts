/**
 * R04-B — Operational Active / Inactive classification.
 *
 * Derived only. Hold, Lost, and Cancelled are Inactive. Every other governed
 * lender stage is operationally Active. Won, archived, deleted, completed, and
 * post-disbursement confirmation stay on their existing exclusions and are not
 * rewritten as a stored Active or Inactive value.
 */
import { resolveStatusOverlay } from "@/constants/enterprise-deal-journey-progress";
import { tryCanonicalLenderCaseStage } from "@/constants/lender-pipeline";

export const DEAL_CANCELLED_STAGE_SELECTION = "cancelled" as const;

export type DealOperationalActivity = "active" | "inactive";

export type DealOperationalActivityInput = {
  grossStage?: string | null;
  lifecycleStatus?: string | null;
  status?: string | null;
  operationalStatus?: string | null;
  archived?: boolean | null;
  isDeleted?: boolean | null;
  accountingLinked?: boolean | null;
};

export type DealOperationalActivityResult = {
  activity: DealOperationalActivity;
  /** Existing completed, archived, deleted, won, or post-disbursement exclusion. */
  protectedExclusion: boolean;
  /** Active operational book used by working-queue and portfolio counts. */
  countsInActivePortfolio: boolean;
  reason: string;
};

function normalizedToken(value: string | null | undefined): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

function stageToken(value: string | null | undefined): string {
  const canonical = tryCanonicalLenderCaseStage(value);
  if (canonical) return canonical;
  const raw = normalizedToken(value);
  if (raw === "canceled") return "cancelled";
  return raw;
}

function completedStatus(value: string | null | undefined): boolean {
  const raw = normalizedToken(value);
  return raw === "completed" || raw.includes("closed");
}

/**
 * One classification for every operational surface.
 * Lifecycle `cancelled` or `lost` is Inactive even when the gross stage was
 * never changed, which is how historical cancellations are stored.
 */
export function resolveDealOperationalActivity(
  input: DealOperationalActivityInput,
): DealOperationalActivityResult {
  const stage = stageToken(input.grossStage);
  const lifecycle = normalizedToken(input.lifecycleStatus);
  const overlay = resolveStatusOverlay(input.status, input.grossStage);

  const stageInactive = stage === "hold" || stage === "lost" || stage === "cancelled";
  const lifecycleInactive = lifecycle === "cancelled" || lifecycle === "lost";
  const overlayInactive = overlay === "hold" || overlay === "lost";
  const inactive = stageInactive || lifecycleInactive || overlayInactive;

  const protectedExclusion =
    input.isDeleted === true ||
    input.archived === true ||
    lifecycle === "archived" ||
    lifecycle === "won" ||
    stage === "post_disbursement_confirmation" ||
    completedStatus(input.operationalStatus) ||
    completedStatus(input.status);

  let reason = "operational_stage";
  if (input.isDeleted) reason = "deleted";
  else if (input.archived || lifecycle === "archived") reason = "archived";
  else if (lifecycle === "won") reason = "won";
  else if (lifecycle === "cancelled" || stage === "cancelled") reason = "cancelled";
  else if (lifecycle === "lost" || stage === "lost" || overlay === "lost") reason = "lost";
  else if (stage === "hold" || overlay === "hold") reason = "hold";
  else if (stage === "post_disbursement_confirmation") reason = "post_disbursement_confirmation";
  else if (protectedExclusion) reason = "completed";

  return {
    activity: inactive ? "inactive" : "active",
    protectedExclusion,
    countsInActivePortfolio: !inactive && !protectedExclusion,
    reason,
  };
}

export function countsInActiveOperationalPortfolio(
  input: DealOperationalActivityInput,
): boolean {
  return resolveDealOperationalActivity(input).countsInActivePortfolio;
}

/** Read-only Deal Control label. Does not write the Deal lifecycle. */
export function dealOperationalIndicatorLabel(
  input: DealOperationalActivityInput,
): "Active" | "Inactive" {
  return resolveDealOperationalActivity(input).activity === "inactive"
    ? "Inactive"
    : "Active";
}

/**
 * Cancelled is a lifecycle transition on the current gross stage.
 * Disbursed, post-disbursement, won, lost, archived, and accounting-linked
 * deals cannot take that transition.
 */
export function dealCancellationPermitted(
  input: DealOperationalActivityInput,
): boolean {
  if (input.accountingLinked) return false;
  if (input.isDeleted || input.archived) return false;
  const stage = stageToken(input.grossStage);
  const lifecycle = normalizedToken(input.lifecycleStatus);
  if (!tryCanonicalLenderCaseStage(input.grossStage)) return false;
  if (
    stage === "lost" ||
    stage === "disbursed" ||
    stage === "post_disbursement_confirmation" ||
    stage === "cancelled"
  ) {
    return false;
  }
  if (
    lifecycle === "won" ||
    lifecycle === "lost" ||
    lifecycle === "cancelled" ||
    lifecycle === "archived"
  ) {
    return false;
  }
  return true;
}
