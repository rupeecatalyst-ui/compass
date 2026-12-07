/** Applicability only. These mappings do not create eligibility, savings, or allocations. */
export const WORKING_CAPITAL_PURPOSE_FACILITIES = {
  stock: ["cash_credit", "overdraft"],
  raw_materials: ["cash_credit", "overdraft", "letter_of_credit"],
  receivables: ["bill_discounting", "receivable_finance"],
  machinery: ["machinery_loan", "term_loan"],
  expansion: ["term_loan", "working_capital"],
  new_orders: ["cash_credit", "overdraft", "bank_guarantee"],
  seasonal: ["seasonal_working_capital", "wcdl"],
  imports: ["letter_of_credit", "import_finance"],
  exports: ["packing_credit", "post_shipment_finance"],
  suppliers: ["cash_credit", "overdraft", "supply_chain_finance"],
  project_execution: ["term_loan", "cash_credit", "bank_guarantee"],
  growth: ["working_capital_enhancement"],
  refinancing: ["takeover", "refinancing"],
} as const;

export const WORKING_CAPITAL_EXECUTIVE_MESSAGE =
  "Based on your current business profile, our executive shall get in touch with you to explore other suitable funding products and opportunities.";

export const WORKING_CAPITAL_PUBLIC_DISCOVERY = { min: "2500000.00", max: "1000000000.00" } as const;

export const WORKING_CAPITAL_PENDING = ["BUREAU_SCORING_PENDING", "SCORE_CONVERSION_PENDING"] as const;

export const WORKING_CAPITAL_COLLATERAL_OPTIONS = [
  { value: "yes", label: "Yes, I can offer property." },
  { value: "no", label: "No, I require funding without property collateral." },
  { value: "either", label: "Open to both options." },
] as const;

const INTEREST_FACILITY_TYPES = ["cash_credit", "overdraft", "wcdl", "term_loan", "bill_discounting", "packing_credit", "post_shipment", "supply_chain"] as const;

export const WORKING_CAPITAL_CONDUCT_OPTIONS = [
  { value: "all_regular", label: "All accounts have been regular.", exclusive: true },
  { value: "interest_delays", label: "Occasional delays in interest servicing.", facilityTypes: [...INTEREST_FACILITY_TYPES] },
  { value: "delayed_emi", label: "Delayed EMI payments.", facilityTypes: ["term_loan"] },
  { value: "excess_utilisation", label: "Excess utilisation of sanctioned limits.", facilityTypes: ["cash_credit", "overdraft", "wcdl"] },
  { value: "lc_devolvement", label: "Letter of Credit devolvement.", facilityTypes: ["letter_of_credit"] },
  { value: "bg_invocation", label: "Bank Guarantee invocation.", facilityTypes: ["bank_guarantee"] },
  { value: "irregular_overdue", label: "Irregular or overdue accounts." },
  { value: "not_sure", label: "Not Sure.", exclusive: true },
] as const;

export const WORKING_CAPITAL_SCORING_WEIGHTS = {
  secured: { roi: 20, collateral: 20, financialAssessment: 20, bureau: 15, conduct: 25 },
  unsecured: { roi: 20, financialAssessment: 40, bureau: 15, conduct: 25 },
} as const;

export type WorkingCapitalGate =
  | { status: "missing" }
  | { status: "executive_follow_up" }
  | { status: "continue" };

export function financialYearStartYear(reference: Date, startMonth = 4): number {
  const month = reference.getMonth() + 1;
  return month >= startMonth ? reference.getFullYear() : reference.getFullYear() - 1;
}

export function formatFinancialYearLabel(startYear: number): string {
  return `FY ${startYear}-${String(startYear + 1).slice(-2)}`;
}

/** Labels follow the applicable financial year. They are not permanent FY text. */
export function workingCapitalTurnoverQuestionLabels(reference = new Date(), startMonth = 4): {
  prior: string;
  lastCompleted: string;
  projected: string;
} {
  const currentStart = financialYearStartYear(reference, startMonth);
  return {
    prior: `What was your annual business turnover in ${formatFinancialYearLabel(currentStart - 2)}?`,
    lastCompleted: `What was your annual business turnover in ${formatFinancialYearLabel(currentStart - 1)}?`,
    projected: `What is your projected business turnover for ${formatFinancialYearLabel(currentStart)}?`,
  };
}

export function evaluateWorkingCapitalPreliminaryGate(input: {
  vintageYears?: string;
  historicalTurnover?: readonly [string | undefined, string | undefined];
}): WorkingCapitalGate {
  const vintage = input.vintageYears?.trim() ?? "";
  if (!vintage) return { status: "missing" };
  const years = Number(vintage);
  if (!Number.isFinite(years)) return { status: "missing" };
  if (years <= 1) return { status: "executive_follow_up" };
  const [first, second] = input.historicalTurnover ?? [undefined, undefined];
  if (!first?.trim() || !second?.trim()) return { status: "missing" };
  return { status: "continue" };
}

export function validateWorkingCapitalConduct(
  selected: readonly string[],
  facilityTypes: readonly string[],
): { ok: true } | { ok: false; errors: string[] } {
  if (selected.length === 0) return { ok: false, errors: ["CONDUCT_REQUIRED"] };
  const known = new Set(WORKING_CAPITAL_CONDUCT_OPTIONS.map((option) => option.value));
  if (selected.some((value) => !known.has(value as (typeof WORKING_CAPITAL_CONDUCT_OPTIONS)[number]["value"]))) {
    return { ok: false, errors: ["CONDUCT_INVALID"] };
  }
  const exclusive = selected.filter((value) => value === "all_regular" || value === "not_sure");
  if (exclusive.length > 0 && selected.length > 1) return { ok: false, errors: ["CONDUCT_EXCLUSIVE"] };
  for (const value of selected) {
    const option = WORKING_CAPITAL_CONDUCT_OPTIONS.find((item) => item.value === value);
    const types = option && "facilityTypes" in option ? option.facilityTypes : undefined;
    if (types && !types.some((type) => facilityTypes.includes(type))) return { ok: false, errors: ["CONDUCT_NOT_APPLICABLE"] };
  }
  return { ok: true };
}

export function applicableFacilities(purposes: string[]): string[] {
  const selected = new Set<string>();
  for (const purpose of purposes) {
    const mapped = WORKING_CAPITAL_PURPOSE_FACILITIES[purpose as keyof typeof WORKING_CAPITAL_PURPOSE_FACILITIES];
    if (mapped) mapped.forEach((facility) => selected.add(facility));
  }
  return [...selected];
}

export function lowerComparableRate(input: { existingRoi: string | null; offeredRoi: string | null }): "lower" | "not_lower" | "unverified" {
  if (!input.existingRoi || !input.offeredRoi) return "unverified";
  const existing = Number(input.existingRoi);
  const offered = Number(input.offeredRoi);
  if (!Number.isFinite(existing) || !Number.isFinite(offered)) return "unverified";
  return offered < existing ? "lower" : "not_lower";
}
