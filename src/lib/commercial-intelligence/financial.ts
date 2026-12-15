import { compareExactDecimal, parseExactPercent, type ExactDecimal } from "@/lib/product-programme-operations/money";
import { moneyPaise, percentMillionths } from "@/lib/published-programme-funding/exact";
import type { CommercialMark } from "@/lib/commercial-intelligence/bands";
import { capacityRatioPercent, formatMarkMillionths, parseMark } from "@/lib/commercial-intelligence/exact-marks";

export type FinancialSecurity = "secured" | "unsecured";

const FINANCIAL_BANDS: Record<FinancialSecurity, readonly { marks: string; floor: string; exclusiveAbove100?: boolean; exactly?: boolean }[]> = {
  secured: [
    { marks: "20", floor: "150" },
    { marks: "17", floor: "125" },
    { marks: "14", floor: "110" },
    { marks: "10", floor: "100", exclusiveAbove100: true },
    { marks: "5", floor: "100", exactly: true },
  ],
  unsecured: [
    { marks: "40", floor: "150" },
    { marks: "34", floor: "125" },
    { marks: "28", floor: "110" },
    { marks: "20", floor: "100", exclusiveAbove100: true },
    { marks: "10", floor: "100", exactly: true },
  ],
};

export function financialMarksForRatio(ratio: ExactDecimal, security: FinancialSecurity): CommercialMark {
  if (ratio.startsWith("-")) return { status: "invalid", reason: "NEGATIVE_RATIO" };
  const hundred = parseExactPercent("100", "hundred");
  if (!hundred) return { status: "invalid", reason: "MARK_UNREADABLE" };
  if (compareExactDecimal(ratio, hundred) < 0) return { status: "fails_mandatory", reason: "FINANCIAL_CAPACITY_BELOW_MINIMUM" };
  for (const band of FINANCIAL_BANDS[security]) {
    const floor = parseExactPercent(band.floor, "floor");
    const marks = parseMark(band.marks, "marks");
    if (!floor || !marks) return { status: "invalid", reason: "MARK_UNREADABLE" };
    if (band.exactly) {
      if (compareExactDecimal(ratio, floor) === 0) return { status: "scored", marks };
      continue;
    }
    if (band.exclusiveAbove100) {
      if (compareExactDecimal(ratio, floor) > 0 && compareExactDecimal(ratio, parseExactPercent("110", "next")!) < 0) {
        return { status: "scored", marks };
      }
      continue;
    }
    if (compareExactDecimal(ratio, floor) >= 0) return { status: "scored", marks };
  }
  return { status: "invalid", reason: "FINANCIAL_BAND_UNRESOLVED" };
}

export function weakestFinancialMark(parts: readonly CommercialMark[]): CommercialMark {
  const applicable = parts.filter((part) => part.status !== "not_applicable");
  if (applicable.length === 0) return { status: "pending", reason: "FINANCIAL_CRITERIA_UNAVAILABLE" };
  if (applicable.some((part) => part.status === "invalid")) return applicable.find((part) => part.status === "invalid")!;
  if (applicable.some((part) => part.status === "fails_mandatory")) {
    return applicable.find((part) => part.status === "fails_mandatory")!;
  }
  if (applicable.some((part) => part.status === "pending")) return applicable.find((part) => part.status === "pending")!;
  let weakest = applicable[0]!;
  for (const part of applicable) {
    if (part.status !== "scored" || weakest.status !== "scored") continue;
    if (compareExactDecimal(part.marks, weakest.marks) < 0) weakest = part;
  }
  return weakest;
}

/**
 * Maximum-permitted positive metric.
 * Zero actual exposure with a positive permitted maximum takes the highest band and does not divide.
 */
export function maximumPermittedCapacity(input: {
  actual: string | null;
  permitted: string | null;
  security: FinancialSecurity;
  kind: "money" | "percent";
}): CommercialMark {
  if (!input.permitted) return { status: "pending", reason: "PERMITTED_MAXIMUM_UNAVAILABLE" };
  if (!input.actual) return { status: "pending", reason: "ACTUAL_METRIC_UNAVAILABLE" };
  const actual = input.kind === "money" ? moneyPaise(input.actual) : percentMillionths(input.actual);
  const permitted = input.kind === "money" ? moneyPaise(input.permitted) : percentMillionths(input.permitted);
  if (actual == null || permitted == null) return { status: "invalid", reason: "FINANCIAL_METRIC_UNREADABLE" };
  if (actual < 0n || permitted < 0n) return { status: "invalid", reason: "NEGATIVE_FINANCIAL_METRIC" };
  if (permitted === 0n) return { status: "pending", reason: "UNDEFINED_FINANCIAL_RATIO" };
  if (actual === 0n) return financialMarksForRatio(parseExactPercent("150", "highest")!, input.security);
  const ratio = capacityRatioPercent(permitted, actual);
  if (!ratio) return { status: "pending", reason: "UNDEFINED_FINANCIAL_RATIO" };
  return financialMarksForRatio(ratio, input.security);
}

/** Minimum-required positive metric: actual / required. */
export function minimumRequiredCapacity(input: {
  actual: string | null;
  required: string | null;
  security: FinancialSecurity;
  kind: "money" | "percent";
}): CommercialMark {
  if (!input.required) return { status: "not_applicable" };
  if (!input.actual) return { status: "pending", reason: "ACTUAL_METRIC_UNAVAILABLE" };
  const actual = input.kind === "money" ? moneyPaise(input.actual) : percentMillionths(input.actual);
  const required = input.kind === "money" ? moneyPaise(input.required) : percentMillionths(input.required);
  if (actual == null || required == null) return { status: "invalid", reason: "FINANCIAL_METRIC_UNREADABLE" };
  if (required < 0n || actual < 0n) return { status: "invalid", reason: "NEGATIVE_FINANCIAL_METRIC" };
  if (required === 0n) return { status: "pending", reason: "UNDEFINED_FINANCIAL_RATIO" };
  const ratio = capacityRatioPercent(actual, required);
  if (!ratio) return { status: "pending", reason: "UNDEFINED_FINANCIAL_RATIO" };
  return financialMarksForRatio(ratio, input.security);
}

export function dbrCapacity(input: {
  netIncome: string | null;
  existingObligations: string | null;
  permittedDbr: string | null;
  security: FinancialSecurity;
}): CommercialMark {
  if (!input.permittedDbr) return { status: "pending", reason: "DBR_LIMIT_UNAVAILABLE" };
  if (!input.netIncome || !input.existingObligations) return { status: "pending", reason: "INCOME_OR_OBLIGATIONS_UNAVAILABLE" };
  const income = moneyPaise(input.netIncome);
  const obligations = moneyPaise(input.existingObligations);
  const permitted = percentMillionths(input.permittedDbr);
  if (income == null || obligations == null || permitted == null) return { status: "invalid", reason: "FINANCIAL_METRIC_UNREADABLE" };
  if (income < 0n) return { status: "invalid", reason: "NEGATIVE_INCOME" };
  if (obligations < 0n || permitted < 0n) return { status: "invalid", reason: "NEGATIVE_FINANCIAL_METRIC" };
  if (income === 0n || permitted === 0n) return { status: "pending", reason: "UNDEFINED_FINANCIAL_RATIO" };
  if (obligations === 0n) return financialMarksForRatio(parseExactPercent("150", "highest")!, input.security);
  const actualDbr = (obligations * 100n * 1_000_000n) / income;
  const ratio = capacityRatioPercent(permitted, actualDbr);
  if (!ratio) return { status: "pending", reason: "UNDEFINED_FINANCIAL_RATIO" };
  return financialMarksForRatio(ratio, input.security);
}

export function zeroProfitAgainstMinimum(input: {
  actualProfit: string | null;
  requiredMinimum: string | null;
  security: FinancialSecurity;
}): CommercialMark {
  if (!input.actualProfit) return { status: "pending", reason: "PROFIT_UNAVAILABLE" };
  const actual = moneyPaise(input.actualProfit);
  if (actual == null) return { status: "invalid", reason: "FINANCIAL_METRIC_UNREADABLE" };
  if (actual < 0n) {
    if (!input.requiredMinimum) return { status: "not_applicable" };
    return { status: "fails_mandatory", reason: "PROFIT_BELOW_LENDER_MINIMUM" };
  }
  if (actual === 0n && !input.requiredMinimum) return { status: "not_applicable" };
  return minimumRequiredCapacity({
    actual: input.actualProfit,
    required: input.requiredMinimum,
    security: input.security,
    kind: "money",
  });
}

export function ratioText(value: bigint): string {
  return formatMarkMillionths(value);
}
