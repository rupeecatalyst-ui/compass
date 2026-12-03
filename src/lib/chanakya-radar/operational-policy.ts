/**
 * Radar-specific working-day policy.
 * Monday–Saturday are working days. Sunday is not.
 * Approved company holidays are excluded when the organisation calendar has them.
 * This does not write or replace organisation-wide working-week settings.
 */

import type { RadarWorkingDayPolicy } from "@/lib/chanakya-radar/working-days";

export const RADAR_BUSINESS_TIME_ZONE = "Asia/Kolkata";

/** ISO weekdays: 1 Monday … 6 Saturday. Sunday is 7 and is not included. */
export const RADAR_APPROVED_WORKING_WEEKDAYS = [1, 2, 3, 4, 5, 6] as const;

export const RADAR_WORKING_DAY_POLICY_STATUS = "monday_to_saturday_approved" as const;

const HOLIDAY_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Reads dates already stored on the company holiday calendar.
 * Returns an empty list when no approved holiday records exist.
 */
export function extractApprovedHolidayDates(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const dates = new Set<string>();
  for (const item of value) {
    if (typeof item === "string" && HOLIDAY_DATE.test(item.trim())) {
      dates.add(item.trim());
      continue;
    }
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    for (const key of ["date", "holidayDate", "on", "ymd"]) {
      const raw = record[key];
      if (typeof raw !== "string") continue;
      const date = raw.slice(0, 10);
      if (HOLIDAY_DATE.test(date)) dates.add(date);
    }
  }
  return [...dates].sort();
}

export function resolveApprovedRadarWorkingDayPolicy(
  holidays: readonly string[] | unknown = [],
): RadarWorkingDayPolicy {
  return {
    timeZone: RADAR_BUSINESS_TIME_ZONE,
    workingWeekdays: RADAR_APPROVED_WORKING_WEEKDAYS,
    holidays: extractApprovedHolidayDates(Array.isArray(holidays) ? holidays : []),
  };
}

/** Approved calendar with no holiday rows. Tests that need a holiday pass one explicitly. */
export const RADAR_ACCEPTANCE_TEST_POLICY: RadarWorkingDayPolicy =
  resolveApprovedRadarWorkingDayPolicy();
