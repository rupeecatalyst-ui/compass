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

export const WORKING_CAPITAL_PENDING = [
  "FINANCIAL_QUESTIONS_PENDING",
  "COLLATERAL_OPTIONS_PENDING",
  "CONDUCT_OPTIONS_PENDING",
  "BUREAU_SCORING_PENDING",
  "SCORE_CONVERSION_PENDING",
] as const;

export const WORKING_CAPITAL_SCORING_WEIGHTS = {
  secured: { roi: 20, collateral: 20, financialAssessment: 20, bureau: 15, conduct: 25 },
  unsecured: { roi: 20, financialAssessment: 40, bureau: 15, conduct: 25 },
} as const;

export type WorkingCapitalGate =
  | { status: "missing" }
  | { status: "executive_follow_up" }
  | { status: "continue" };

export function evaluateWorkingCapitalPreliminaryGate(input: {
  vintageYears?: string;
  historicalTurnoverYears?: number;
}): WorkingCapitalGate {
  if (input.vintageYears == null || input.vintageYears.trim() === "" || input.historicalTurnoverYears == null) {
    return { status: "missing" };
  }
  const years = Number(input.vintageYears);
  if (!Number.isFinite(years)) return { status: "missing" };
  if (years <= 1 || input.historicalTurnoverYears <= 1) return { status: "executive_follow_up" };
  return { status: "continue" };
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
