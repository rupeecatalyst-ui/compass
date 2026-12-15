import { compareExactDecimal, parseExactPercent, type ExactDecimal } from "@/lib/product-programme-operations/money";
import type { LenderRoiCategory } from "@/lib/lender-category-gate/category";
import type { KnownCibilBand, PublicCibilAnswer } from "@/lib/governed-customer-questionnaire/cibil-band";
import { parseMark } from "@/lib/commercial-intelligence/exact-marks";

export type CommercialMark =
  | { status: "scored"; marks: ExactDecimal }
  | { status: "pending"; reason: string }
  | { status: "not_applicable" }
  | { status: "fails_mandatory"; reason: string }
  | { status: "invalid"; reason: string };

const ROI_MARKS: Record<LenderRoiCategory, string> = { A: "20", B: "15", C: "10" };

const STANDARD_CIBIL: readonly { atLeast: number; marks: string }[] = [
  { atLeast: 750, marks: "15" },
  { atLeast: 700, marks: "12" },
  { atLeast: 650, marks: "8" },
  { atLeast: 0, marks: "4" },
];

const FIRST_TIME_CIBIL: readonly { atLeast: number; marks: string }[] = [
  { atLeast: 750, marks: "40" },
  { atLeast: 700, marks: "32" },
  { atLeast: 650, marks: "21.33" },
  { atLeast: 0, marks: "10.67" },
];

const BAND_FLOOR: Record<KnownCibilBand, number> = {
  band_750_plus: 750,
  band_700_749: 700,
  band_650_699: 650,
  band_below_650: 0,
};

const CONDUCT_BY_DELAY: Record<string, string> = {
  "0": "25",
  "1": "20",
  "2": "15",
  "3": "10",
  more_than_3: "5",
};

const WC_CONDUCT_MARKS: Record<string, string> = {
  all_regular: "25",
  interest_delays: "20",
  delayed_emi: "20",
  excess_utilisation: "15",
  lc_devolvement: "10",
  bg_invocation: "10",
  irregular_overdue: "5",
};

function scored(marks: string): CommercialMark {
  const exact = parseMark(marks, "marks");
  if (!exact) return { status: "invalid", reason: "MARK_UNREADABLE" };
  return { status: "scored", marks: exact };
}

export function roiCategoryMarks(category: LenderRoiCategory | null): CommercialMark {
  if (!category) return { status: "pending", reason: "ROI_CATEGORY_UNAVAILABLE" };
  return scored(ROI_MARKS[category]);
}

/** Band selection uses the declared band floor. It does not invent a point score inside the band. */
export function cibilMarks(input: {
  firstTimeBorrower: boolean;
  exactScore: number | null;
  band: PublicCibilAnswer | null;
  state: "known" | "missing" | "explicitly_unknown" | "not_applicable";
}): CommercialMark {
  if (input.state === "explicitly_unknown" || input.band === "not_known") {
    return { status: "pending", reason: "CIBIL_NOT_KNOWN" };
  }
  const table = input.firstTimeBorrower ? FIRST_TIME_CIBIL : STANDARD_CIBIL;
  if (input.state === "known" && input.exactScore != null && Number.isInteger(input.exactScore)) {
    if (input.exactScore < 0) return { status: "invalid", reason: "CIBIL_INVALID" };
    const row = table.find((item) => input.exactScore! >= item.atLeast);
    return row ? scored(row.marks) : { status: "invalid", reason: "CIBIL_INVALID" };
  }
  if (input.band && input.band !== "missing") {
    const floor = BAND_FLOOR[input.band];
    const row = table.find((item) => floor >= item.atLeast);
    return row ? scored(row.marks) : { status: "invalid", reason: "CIBIL_INVALID" };
  }
  return { status: "pending", reason: "CIBIL_UNAVAILABLE" };
}

export function standardConductMarks(input: {
  firstTimeBorrower: boolean;
  repaymentState: "known" | "missing" | "explicitly_unknown" | "not_applicable";
  repaymentValue: string | null;
  delayedState: "known" | "missing" | "explicitly_unknown" | "not_applicable";
  delayedValue: string | null;
}): CommercialMark {
  if (input.firstTimeBorrower && input.repaymentState === "not_applicable") return { status: "not_applicable" };
  if (input.repaymentState === "missing" || input.repaymentState === "explicitly_unknown") {
    return { status: "pending", reason: "REPAYMENT_HISTORY_UNAVAILABLE" };
  }
  if (input.repaymentState !== "known" || !input.repaymentValue) {
    return { status: "pending", reason: "REPAYMENT_HISTORY_UNAVAILABLE" };
  }
  if (input.repaymentValue === "all_on_time") {
    if (input.delayedState === "known") return { status: "pending", reason: "REPAYMENT_DECLARATION_CONTRADICTORY" };
    return scored("25");
  }
  if (input.repaymentValue === "occasional" || input.repaymentValue === "irregular") {
    if (input.delayedState !== "known" || !input.delayedValue) {
      return { status: "pending", reason: "DELAYED_EMI_COUNT_REQUIRED" };
    }
    const marks = CONDUCT_BY_DELAY[input.delayedValue];
    if (!marks) return { status: "pending", reason: "DELAYED_EMI_COUNT_UNRECOGNISED" };
    return scored(marks);
  }
  if (input.repaymentValue === "no_existing_loans") {
    return { status: "pending", reason: "REPAYMENT_DECLARATION_INCOMPLETE" };
  }
  return { status: "pending", reason: "REPAYMENT_HISTORY_UNRECOGNISED" };
}

/** Lowest selected adverse mark. Not Sure stays pending. Exclusive combinations are not averaged. */
export function workingCapitalConductMarks(selected: readonly string[]): CommercialMark {
  if (selected.length === 0) return { status: "pending", reason: "CONDUCT_REQUIRED" };
  if (selected.includes("not_sure")) return { status: "pending", reason: "CONDUCT_NOT_SURE" };
  if (selected.includes("all_regular") && selected.length > 1) {
    return { status: "pending", reason: "CONDUCT_CONTRADICTORY" };
  }
  let lowest: ExactDecimal | null = null;
  for (const value of selected) {
    const marks = WC_CONDUCT_MARKS[value];
    if (!marks) return { status: "pending", reason: "CONDUCT_UNRECOGNISED" };
    const exact = parseMark(marks, "conduct");
    if (!exact) return { status: "invalid", reason: "MARK_UNREADABLE" };
    if (!lowest || compareExactDecimal(exact, lowest) < 0) lowest = exact;
  }
  return lowest ? { status: "scored", marks: lowest } : { status: "pending", reason: "CONDUCT_REQUIRED" };
}

/** Permissible LTV bands. Missing LTV does not receive a mark. */
export function permissibleLtvMarks(permissibleLtv: string | null): CommercialMark {
  if (!permissibleLtv) return { status: "pending", reason: "LTV_UNAVAILABLE" };
  let ltv: ExactDecimal | null;
  try {
    ltv = parseExactPercent(permissibleLtv, "ltv");
  } catch {
    return { status: "invalid", reason: "LTV_INVALID" };
  }
  if (!ltv) return { status: "pending", reason: "LTV_UNAVAILABLE" };
  if (ltv.startsWith("-")) return { status: "invalid", reason: "LTV_INVALID" };
  if (compareExactDecimal(ltv, parseExactPercent("70", "band")!) >= 0) return scored("20");
  if (compareExactDecimal(ltv, parseExactPercent("60", "band")!) >= 0) return scored("17");
  if (compareExactDecimal(ltv, parseExactPercent("50", "band")!) >= 0) return scored("14");
  if (compareExactDecimal(ltv, parseExactPercent("40", "band")!) >= 0) return scored("10");
  return scored("5");
}
