/**
 * Working-day elapsed count for Radar.
 * The caller supplies the week and holiday list. This module has no default calendar.
 */

export type RadarWorkingDayPolicy = {
  /** IANA timezone. Catalyst One organisation settings use Asia/Kolkata. */
  timeZone: string;
  /** ISO weekday numbers: 1 Monday … 7 Sunday. */
  workingWeekdays: readonly number[];
  /** Civil dates YYYY-MM-DD in `timeZone`. */
  holidays: readonly string[];
};

export type ZonedCivilDate = {
  ymd: string;
  /** 1 Monday … 7 Sunday. */
  isoWeekday: number;
};

const WEEKDAY_INDEX: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

export function zonedCivilDate(instant: Date, timeZone: string): ZonedCivilDate | null {
  if (Number.isNaN(instant.getTime())) return null;
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      weekday: "short",
    }).formatToParts(instant);
  } catch {
    return null;
  }
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  const year = read("year");
  const month = read("month");
  const day = read("day");
  const weekday = WEEKDAY_INDEX[read("weekday")] ?? 0;
  if (!year || !month || !day || !weekday) return null;
  return { ymd: `${year}-${month}-${day}`, isoWeekday: weekday };
}

function addCivilDays(ymd: string, days: number, timeZone: string): string | null {
  const [year, month, day] = ymd.split("-").map((part) => Number(part));
  if (!year || !month || !day) return null;
  const next = new Date(Date.UTC(year, month - 1, day + days, 12, 0, 0));
  return zonedCivilDate(next, timeZone)?.ymd ?? null;
}

/**
 * Working days elapsed after `from`, through `to`, in the policy timezone.
 * The start civil date is not counted. Same civil date returns 0.
 * Returns null when either instant is invalid or `to` is before `from`.
 */
export function countWorkingDaysElapsed(
  from: Date,
  to: Date,
  policy: RadarWorkingDayPolicy,
): number | null {
  const start = zonedCivilDate(from, policy.timeZone);
  const end = zonedCivilDate(to, policy.timeZone);
  if (!start || !end) return null;
  if (end.ymd < start.ymd) return null;
  if (end.ymd === start.ymd) return 0;
  const holidays = new Set(policy.holidays);
  const working = new Set(policy.workingWeekdays);
  let cursor = start.ymd;
  let count = 0;
  for (let guard = 0; guard < 4000; guard += 1) {
    const next = addCivilDays(cursor, 1, policy.timeZone);
    if (!next) return null;
    cursor = next;
    const civil = zonedCivilDate(
      new Date(`${cursor}T12:00:00.000Z`),
      policy.timeZone,
    );
    if (!civil) return null;
    if (working.has(civil.isoWeekday) && !holidays.has(civil.ymd)) count += 1;
    if (cursor === end.ymd) return count;
    if (cursor > end.ymd) return null;
  }
  return null;
}
