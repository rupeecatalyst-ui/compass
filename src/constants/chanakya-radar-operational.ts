/**
 * CHANAKYA Radar operational classification configuration.
 * One source for inactivity thresholds.
 * Product category follows Product Master security, with Car Loan as the
 * explicit fast-processing exception. See resolveRadarOperationalCategory.
 */

export type RadarOperationalCategoryId = "secured_standard" | "unsecured_fast";

export type RadarOperationalQuadrantId =
  | "on_track"
  | "follow_up_required"
  | "needs_attention"
  | "at_risk";

export type RadarInactivityBand = {
  onTrackMax: number;
  followUpMax: number;
  needsAttentionMax: number;
};

/**
 * Approved working-day inactivity bands.
 * Creation and forward progression use the On Track window.
 * Activity without progression is Follow-up Required through followUpMax,
 * then Needs Attention, then At Risk.
 */
export const RADAR_INACTIVITY_BANDS: Record<
  RadarOperationalCategoryId,
  RadarInactivityBand
> = {
  secured_standard: { onTrackMax: 3, followUpMax: 6, needsAttentionMax: 9 },
  unsecured_fast: { onTrackMax: 2, followUpMax: 4, needsAttentionMax: 6 },
};

/**
 * Car Loan is fast processing even though Product Master marks VEHICLE_LOAN secured.
 * No other secured product is moved by this exception.
 */
export const RADAR_FAST_PROCESSING_EXCEPTIONS = ["VEHICLE_LOAN"] as const;

/** Governed forward lifecycle. Hold, Lost and post-disbursement confirmation are not steps on this line. */
export const RADAR_FORWARD_STAGE_ORDER = [
  "identified",
  "prelogin",
  "logged_in_wip",
  "soft_approved",
  "final_approved",
  "closure_wip",
  "disbursed",
] as const;

export const RADAR_NON_QUALIFYING_EVENT_TYPES = [
  "soft_deleted",
  "archived",
  "deal_updated",
  "snapshot_generated",
  "viewed",
  "opened",
  "page_refresh",
  "heartbeat",
  "sync",
] as const;

export const RADAR_EXCLUDED_GROSS_STAGES = [
  "lost",
  "post_disbursement_confirmation",
  "cancelled",
  "withdrawn",
  "archived",
  "completed",
  "rejected",
] as const;
