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

export type IncomeKind = "salaried" | "assessed_business";

/**
 * Negative income is not one outcome.
 * A negative salaried figure is not a valid salary.
 * Negative assessed business income is compared with the lender minimum and is not turned into a ratio.
 */
export function negativeIncomeAgainstPolicy(input: {
  actual: string | null;
  kind: IncomeKind;
  lenderMinimum: string | null;
}): CommercialMark {
  if (!input.actual) return { status: "pending", reason: "ACTUAL_METRIC_UNAVAILABLE" };
  const actual = moneyPaise(input.actual);
  if (actual == null) return { status: "invalid", reason: "FINANCIAL_METRIC_UNREADABLE" };
  if (actual >= 0n) return { status: "not_applicable" };
  if (input.kind === "salaried") return { status: "invalid", reason: "NEGATIVE_SALARIED_INCOME" };
  if (!input.lenderMinimum) return { status: "pending", reason: "UNDEFINED_FINANCIAL_RATIO" };
  const required = moneyPaise(input.lenderMinimum);
  if (required == null) return { status: "invalid", reason: "FINANCIAL_METRIC_UNREADABLE" };
  if (required < 0n) return { status: "invalid", reason: "NEGATIVE_FINANCIAL_METRIC" };
  return { status: "fails_mandatory", reason: "INCOME_BELOW_LENDER_MINIMUM" };
}

export function dbrCapacity(input: {
  netIncome: string | null;
  existingObligations: string | null;
  permittedDbr: string | null;
  security: FinancialSecurity;
  incomeKind?: IncomeKind;
}): CommercialMark {
  if (!input.permittedDbr) return { status: "pending", reason: "DBR_LIMIT_UNAVAILABLE" };
  if (!input.netIncome || !input.existingObligations) return { status: "pending", reason: "INCOME_OR_OBLIGATIONS_UNAVAILABLE" };
  const income = moneyPaise(input.netIncome);
  const obligations = moneyPaise(input.existingObligations);
  const permitted = percentMillionths(input.permittedDbr);
  if (income == null || obligations == null || permitted == null) return { status: "invalid", reason: "FINANCIAL_METRIC_UNREADABLE" };
  if (obligations < 0n || permitted < 0n) return { status: "invalid", reason: "NEGATIVE_DBR" };
  if (income < 0n) {
    const classified = negativeIncomeAgainstPolicy({
      actual: input.netIncome,
      kind: input.incomeKind ?? "salaried",
      lenderMinimum: null,
    });
    if (classified.status === "invalid") return classified;
    return { status: "pending", reason: "UNDEFINED_FINANCIAL_RATIO" };
  }
  if (income === 0n || permitted === 0n) return { status: "pending", reason: "UNDEFINED_FINANCIAL_RATIO" };
  if (obligations === 0n) return financialMarksForRatio(parseExactPercent("150", "highest")!, input.security);
  const actualDbr = (obligations * 100n * 1_000_000n) / income;
  const ratio = capacityRatioPercent(permitted, actualDbr);
  if (!ratio) return { status: "pending", reason: "UNDEFINED_FINANCIAL_RATIO" };
  return financialMarksForRatio(ratio, input.security);
}

/** Negative turnover is invalid. A configured minimum is a ratio only when turnover is zero or positive. */
export function minimumTurnoverCapacity(input: {
  actual: string | null;
  required: string | null;
  security: FinancialSecurity;
}): CommercialMark {
  if (!input.required) return { status: "not_applicable" };
  if (!input.actual) return { status: "pending", reason: "TURNOVER_UNAVAILABLE" };
  const actual = moneyPaise(input.actual);
  if (actual == null) return { status: "invalid", reason: "FINANCIAL_METRIC_UNREADABLE" };
  if (actual < 0n) return { status: "invalid", reason: "NEGATIVE_TURNOVER" };
  return minimumRequiredCapacity({
    actual: input.actual,
    required: input.required,
    security: input.security,
    kind: "money",
  });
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

export type NamedFinancialCriterion =
  | { id: "minimum_turnover"; actual: string | null; required: string | null; security: FinancialSecurity }
  | { id: "minimum_profitability"; actual: string | null; required: string | null; security: FinancialSecurity }
  | { id: "minimum_income"; actual: string | null; required: string | null; security: FinancialSecurity; kind: IncomeKind }
  | { id: "maximum_dbr"; netIncome: string | null; existingObligations: string | null; permittedDbr: string | null; security: FinancialSecurity; incomeKind?: IncomeKind }
  | { id: "maximum_permitted"; actual: string | null; permitted: string | null; security: FinancialSecurity; kind: "money" | "percent" }
  | { id: "non_ratio" };

/** Non-ratio criteria are eligibility checks. They do not receive an artificial capacity ratio. */
export function evaluateNamedFinancialCriterion(criterion: NamedFinancialCriterion): CommercialMark {
  if (criterion.id === "minimum_turnover") return minimumTurnoverCapacity(criterion);
  if (criterion.id === "minimum_profitability") {
    return zeroProfitAgainstMinimum({
      actualProfit: criterion.actual,
      requiredMinimum: criterion.required,
      security: criterion.security,
    });
  }
  if (criterion.id === "minimum_income") {
    const negative = negativeIncomeAgainstPolicy({
      actual: criterion.actual,
      kind: criterion.kind,
      lenderMinimum: criterion.required,
    });
    if (negative.status !== "not_applicable") return negative;
    return minimumRequiredCapacity({
      actual: criterion.actual,
      required: criterion.required,
      security: criterion.security,
      kind: "money",
    });
  }
  if (criterion.id === "maximum_dbr") return dbrCapacity(criterion);
  if (criterion.id === "maximum_permitted") return maximumPermittedCapacity(criterion);
  return { status: "not_applicable" };
}
