import { compareExactDecimal, parseExactPercent, type ExactDecimal } from "@/lib/product-programme-operations/money";
import type { LenderRoiCategory } from "@/lib/lender-category-gate/category";
import type { KnownCibilBand, PublicCibilAnswer } from "@/lib/governed-customer-questionnaire/cibil-band";
import { parseMark } from "@/lib/commercial-intelligence/exact-marks";
import type { CommercialScoringContract } from "@/lib/commercial-intelligence/scoring-configuration";

export type CommercialMark =
  | { status: "scored"; marks: ExactDecimal }
  | { status: "pending"; reason: string }
  | { status: "not_applicable" }
  | { status: "fails_mandatory"; reason: string }
  | { status: "invalid"; reason: string };

const BAND_FLOOR: Record<KnownCibilBand, number> = {
  band_750_plus: 750,
  band_700_749: 700,
  band_650_699: 650,
  band_below_650: 0,
};

function unavailable(): CommercialMark {
  return { status: "invalid", reason: "SCORING_CONFIGURATION_NOT_EFFECTIVE" };
}

function scored(marks: string): CommercialMark {
  const exact = parseMark(marks, "marks");
  if (!exact) return { status: "invalid", reason: "MARK_UNREADABLE" };
  return { status: "scored", marks: exact };
}

export function roiCategoryMarks(category: LenderRoiCategory | null, contract: CommercialScoringContract | null): CommercialMark {
  if (!contract) return unavailable();
  if (!category) return { status: "pending", reason: "ROI_CATEGORY_UNAVAILABLE" };
  return scored(contract.roiMarks[category]);
}

/** Band selection uses the declared band floor. It does not invent a point score inside the band. */
export function cibilMarks(input: {
  firstTimeBorrower: boolean;
  exactScore: number | null;
  band: PublicCibilAnswer | null;
  state: "known" | "missing" | "explicitly_unknown" | "not_applicable";
  contract: CommercialScoringContract | null;
}): CommercialMark {
  if (!input.contract) return unavailable();
  if (input.state === "explicitly_unknown" || input.band === "not_known") {
    return { status: "pending", reason: "CIBIL_NOT_KNOWN" };
  }
  const table = input.firstTimeBorrower ? input.contract.firstTimeCibil : input.contract.standardCibil;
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
  contract: CommercialScoringContract | null;
}): CommercialMark {
  if (!input.contract) return unavailable();
  if (input.firstTimeBorrower && input.repaymentState === "not_applicable") return { status: "not_applicable" };
  if (input.repaymentState === "missing" || input.repaymentState === "explicitly_unknown") {
    return { status: "pending", reason: "REPAYMENT_HISTORY_UNAVAILABLE" };
  }
  if (input.repaymentState !== "known" || !input.repaymentValue) {
    return { status: "pending", reason: "REPAYMENT_HISTORY_UNAVAILABLE" };
  }
  if (input.repaymentValue === "all_on_time") {
    if (input.delayedState === "known") return { status: "pending", reason: "REPAYMENT_DECLARATION_CONTRADICTORY" };
    return scored(input.contract.conductOnTime);
  }
  if (input.repaymentValue === "occasional" || input.repaymentValue === "irregular") {
    if (input.delayedState !== "known" || !input.delayedValue) {
      return { status: "pending", reason: "DELAYED_EMI_COUNT_REQUIRED" };
    }
    const marks = input.delayedValue === "0"
      ? input.contract.conductOnTime
      : input.contract.conductByDelay[input.delayedValue as "1" | "2" | "3" | "more_than_3"];
    if (!marks) return { status: "pending", reason: "DELAYED_EMI_COUNT_UNRECOGNISED" };
    return scored(marks);
  }
  if (input.repaymentValue === "no_existing_loans") {
    return { status: "pending", reason: "REPAYMENT_DECLARATION_INCOMPLETE" };
  }
  return { status: "pending", reason: "REPAYMENT_HISTORY_UNRECOGNISED" };
}

/** Lowest selected adverse mark. Not Sure stays pending. Exclusive combinations are not averaged. */
export function workingCapitalConductMarks(selected: readonly string[], contract: CommercialScoringContract | null): CommercialMark {
  if (selected.length === 0) return { status: "pending", reason: "CONDUCT_REQUIRED" };
  if (selected.includes("not_sure")) return { status: "pending", reason: "CONDUCT_NOT_SURE" };
  if (selected.includes("all_regular") && selected.length > 1) {
    return { status: "pending", reason: "CONDUCT_CONTRADICTORY" };
  }
  if (!contract) return unavailable();
  let lowest: ExactDecimal | null = null;
  for (const value of selected) {
    const marks = contract.wcConduct[value as keyof CommercialScoringContract["wcConduct"]];
    if (!marks) return { status: "pending", reason: "CONDUCT_UNRECOGNISED" };
    const exact = parseMark(marks, "conduct");
    if (!exact) return { status: "invalid", reason: "MARK_UNREADABLE" };
    if (!lowest || compareExactDecimal(exact, lowest) < 0) lowest = exact;
  }
  return lowest ? { status: "scored", marks: lowest } : { status: "pending", reason: "CONDUCT_REQUIRED" };
}

export const WORKING_CAPITAL_BUREAU_BANDS = ["strong", "satisfactory", "moderate", "elevated"] as const;
export type WorkingCapitalBureauBand = (typeof WORKING_CAPITAL_BUREAU_BANDS)[number];

/**
 * Internal Working Capital bureau assessment.
 * These bands are Credit & Risk marks, not official CMR equivalents.
 * Unavailable information stays pending. The customer is not asked for CMR.
 */
export function workingCapitalBureauMarks(
  band: string | null | undefined,
  contract: CommercialScoringContract | null,
): CommercialMark {
  if (!contract) return unavailable();
  if (!band) return { status: "pending", reason: "BUREAU_ASSESSMENT_UNAVAILABLE" };
  if (!contract.wcBureau) return { status: "pending", reason: "BUREAU_CONFIGURATION_UNAVAILABLE" };
  if (!(WORKING_CAPITAL_BUREAU_BANDS as readonly string[]).includes(band)) {
    return { status: "invalid", reason: "BUREAU_ASSESSMENT_INVALID" };
  }
  return scored(contract.wcBureau[band as WorkingCapitalBureauBand]);
}

/** Permissible LTV bands. Missing LTV does not receive a mark. */
export function permissibleLtvMarks(permissibleLtv: string | null, contract: CommercialScoringContract | null): CommercialMark {
  if (!contract) return unavailable();
  if (!permissibleLtv) return { status: "pending", reason: "LTV_UNAVAILABLE" };
  let ltv: ExactDecimal | null;
  try {
    ltv = parseExactPercent(permissibleLtv, "ltv");
  } catch {
    return { status: "invalid", reason: "LTV_INVALID" };
  }
  if (!ltv) return { status: "pending", reason: "LTV_UNAVAILABLE" };
  if (ltv.startsWith("-")) return { status: "invalid", reason: "LTV_INVALID" };
  for (const band of contract.ltvAtLeast) {
    const floor = parseExactPercent(band.floor, "band");
    if (!floor) return { status: "invalid", reason: "MARK_UNREADABLE" };
    if (compareExactDecimal(ltv, floor) >= 0) return scored(band.marks);
  }
  return scored(contract.ltvBelowAll);
}
