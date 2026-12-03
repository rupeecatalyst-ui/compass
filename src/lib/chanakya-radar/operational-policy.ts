/**
 * Production gate for the revised Radar classification.
 *
 * Organisation settings can store a Monday–Friday list, an empty holiday
 * calendar, and Asia/Kolkata. Management has not approved Saturday or
 * public-holiday treatment for Radar, and no elapsed-working-day utility
 * previously existed. The certified snapshot therefore keeps the legacy
 * classifier until this function returns a policy.
 */

import type { RadarWorkingDayPolicy } from "@/lib/chanakya-radar/working-days";

export const RADAR_WORKING_DAY_POLICY_STATUS =
  "pending_saturday_and_holiday_approval" as const;

export function resolveApprovedRadarWorkingDayPolicy(): RadarWorkingDayPolicy | null {
  return null;
}

/**
 * Explicit calendar used only by the Radar acceptance tests.
 * It is not the production policy.
 */
export const RADAR_ACCEPTANCE_TEST_POLICY: RadarWorkingDayPolicy = {
  timeZone: "Asia/Kolkata",
  workingWeekdays: [1, 2, 3, 4, 5],
  holidays: [],
};
