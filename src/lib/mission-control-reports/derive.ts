/**
 * Milestone 06 — historical report derive helpers.
 * Opportunity amounts are counted once. Deal amounts stay Deal-level.
 */

import type {
  ReportsConversion,
  ReportsNamedCount,
} from "@/types/mission-control-reports";

export function money(value: unknown): number | null {
  if (value == null || value === "") return null;
  const next = Number(value);
  return Number.isFinite(next) ? next : null;
}

export function inPeriod(iso: string | Date | null | undefined, from: string | null, to: string | null): boolean {
  if (!from && !to) return true;
  if (!iso) return false;
  const time = iso instanceof Date ? iso.getTime() : new Date(iso).getTime();
  if (!Number.isFinite(time)) return false;
  if (from && time < new Date(from).getTime()) return false;
  if (to && time > new Date(`${to}T23:59:59.999`).getTime()) return false;
  return true;
}

export function previousPeriod(from: string | null, to: string | null): { from: string | null; to: string | null } {
  if (!from || !to) return { from: null, to: null };
  const start = new Date(from).getTime();
  const end = new Date(`${to}T23:59:59.999`).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return { from: null, to: null };
  const span = end - start;
  const prevEnd = new Date(start - 1);
  const prevStart = new Date(prevEnd.getTime() - span);
  return {
    from: prevStart.toISOString().slice(0, 10),
    to: prevEnd.toISOString().slice(0, 10),
  };
}

export function countBy(values: string[]): ReportsNamedCount[] {
  const map = new Map<string, number>();
  for (const value of values) {
    const name = value.trim() || "Not Specified";
    map.set(name, (map.get(name) ?? 0) + 1);
  }
  return [...map.entries()]
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
}

export function conversionRate(input: {
  numerator: number;
  denominator: number;
  definition: string;
}): ReportsConversion {
  return {
    numerator: input.numerator,
    denominator: input.denominator,
    ratePct: input.denominator > 0 ? Math.round((input.numerator / input.denominator) * 1000) / 10 : null,
    definition: input.definition,
  };
}

export function sumKnown(values: Array<number | null>): { total: number | null; captured: number } {
  const known = values.filter((value): value is number => value != null);
  if (known.length === 0) return { total: null, captured: 0 };
  return { total: known.reduce((sum, value) => sum + value, 0), captured: known.length };
}

export function ageingBucket(dueDate: Date | null, asOf: Date, outstanding: number): string {
  if (outstanding <= 0) return "Settled";
  if (!dueDate) return "Due date unavailable";
  const days = Math.floor((asOf.getTime() - dueDate.getTime()) / 86_400_000);
  if (days <= 0) return "Current";
  if (days <= 30) return "1-30";
  if (days <= 60) return "31-60";
  if (days <= 90) return "61-90";
  return "90+";
}

export function csvEscape(value: unknown): string {
  const text = value == null ? "" : String(value);
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function toCsv(headers: string[], rows: unknown[][]): string {
  return `\uFEFF${[headers.map(csvEscape).join(","), ...rows.map((row) => row.map(csvEscape).join(","))].join("\r\n")}\r\n`;
}
