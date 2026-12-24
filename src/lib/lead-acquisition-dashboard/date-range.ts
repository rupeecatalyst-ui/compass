/**
 * User Home lead-acquisition date range (local calendar days).
 * Date = selected day (default today) · Week = Monday–today · Month = 1st–today.
 */

import {
  newArrivalsRangeToDateBounds,
  toLocalDateKey,
} from "@/lib/user-home-dashboard/new-arrivals/date-range";
import type {
  LeadAcquisitionDatePresetId,
  LeadAcquisitionDateRange,
} from "@/types/lead-acquisition-dashboard";

export type { LeadAcquisitionDatePresetId };

export const LEAD_ACQUISITION_DATE_PRESETS: ReadonlyArray<{
  id: LeadAcquisitionDatePresetId;
  label: string;
}> = [
  { id: "date", label: "Date" },
  { id: "week", label: "Week" },
  { id: "month", label: "Month" },
  { id: "custom", label: "Custom" },
];

export const LEAD_ACQUISITION_DEFAULT_PRESET: LeadAcquisitionDatePresetId = "date";

function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
}

function addLocalDays(date: Date, delta: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + delta);
  return next;
}

function mondayOfLocalWeek(date: Date): Date {
  const start = startOfLocalDay(date);
  const weekday = start.getDay();
  const delta = weekday === 0 ? -6 : 1 - weekday;
  return addLocalDays(start, delta);
}

export function resolveLeadAcquisitionDateRange(input: {
  preset: LeadAcquisitionDatePresetId;
  date?: string;
  customFrom?: string;
  customTo?: string;
  now?: Date;
}): LeadAcquisitionDateRange {
  const now = input.now ?? new Date();
  const todayStart = startOfLocalDay(now);
  const todayKey = toLocalDateKey(todayStart);

  if (input.preset === "custom") {
    const fromRaw = input.customFrom?.trim() || todayKey;
    const toRaw = input.customTo?.trim() || fromRaw;
    const from = fromRaw <= toRaw ? fromRaw : toRaw;
    const to = fromRaw <= toRaw ? toRaw : fromRaw;
    return {
      preset: "custom",
      from,
      to,
      label: from === to ? from : `${from} → ${to}`,
    };
  }

  if (input.preset === "week") {
    return {
      preset: "week",
      from: toLocalDateKey(mondayOfLocalWeek(todayStart)),
      to: todayKey,
      label: "This week",
    };
  }

  if (input.preset === "month") {
    const monthStart = new Date(todayStart.getFullYear(), todayStart.getMonth(), 1);
    return {
      preset: "month",
      from: toLocalDateKey(monthStart),
      to: todayKey,
      label: "This month",
    };
  }

  const selected = input.date?.trim() || todayKey;
  return {
    preset: "date",
    from: selected,
    to: selected,
    label: selected === todayKey ? "Today" : selected,
  };
}

export function leadAcquisitionRangeToDateBounds(range: Pick<LeadAcquisitionDateRange, "from" | "to">) {
  return newArrivalsRangeToDateBounds(range);
}

export function isIsoInLeadAcquisitionRange(
  iso: string | undefined,
  range: Pick<LeadAcquisitionDateRange, "from" | "to">,
): boolean {
  if (!iso) return false;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return false;
  const key = toLocalDateKey(date);
  return key >= range.from && key <= range.to;
}
