import {
  QUICK_COMPARE_OBJECTIVES,
  QUICK_COMPARE_PRODUCT_LABELS,
} from "@/constants/compass-quick-compare";
import type { QuickCompareProductCode } from "@/types/compass-quick-compare";
import type { DigitalLeadAssessmentProfile } from "@/types/digital-lead-workbench";

const NEXT_STEP_LABELS: Record<string, string> = {
  objective: "Customer objective is still being collected.",
  employment: "Employment type is still being collected.",
  name: "Customer name is still being collected.",
  income: "Monthly income is still being collected.",
  expenses: "Monthly expenses are still being collected.",
  lender: "Existing lender details are still being collected.",
  roi: "Existing interest rate is still being collected.",
  outstanding: "Outstanding loan amount is still being collected.",
  tenure: "Remaining tenure is still being collected.",
  mobile: "Contact mobile is still being collected.",
  consentContact: "Contact consent is still being collected.",
  cardBank: "Card issuer is still being collected.",
  cardEmi: "Card obligation is still being collected.",
  funding: "Additional funding amount is still being collected.",
  property: "Property ownership is still being collected.",
  email: "Email is still being collected.",
  consentPromo: "Promotional consent is still being collected.",
  report: "Saarathi conversation has reached the assessment report.",
};

export type SaarathiAssessmentView = {
  statusLabel: string;
  statusTone: "preliminary" | "indicative" | "unknown";
  objective: string;
  employment: string;
  financialProfile: { label: string; value: string }[];
  loanRequirement: { label: string; value: string }[];
  obligations: { label: string; value: string }[];
  currentPosition: string | null;
  calculations: { label: string; value: string }[];
  strategies: string[];
  scenarios: { label: string; detail: string }[];
  pathways: { label: string; reason: string }[];
  lenderMatches: { name: string; rate: string; reason: string }[];
  recommendationClarification: string | null;
  missing: string[];
  nextAction: string;
  assumptions: string[];
  limitations: string[];
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function text(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function numberValue(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => text(item)).filter((item): item is string => Boolean(item));
}

export function formatInr(value: number | null): string {
  if (value == null) return "Not Specified";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(value);
}

function formatPercent(value: number | null): string {
  if (value == null) return "Not Specified";
  return `${value}%`;
}

function formatYesNo(value: boolean | null): string {
  if (value == null) return "Not Specified";
  return value ? "Yes" : "No";
}

function objectiveLabel(value: string | null | undefined): string {
  if (!value) return "Not Specified";
  return QUICK_COMPARE_OBJECTIVES.find((row) => row.id === value)?.label ?? value;
}

function employmentLabel(value: string | null | undefined): string {
  if (!value) return "Not Specified";
  if (value === "salaried") return "Salaried";
  if (value === "self-employed") return "Self-employed";
  return value;
}

const ENTERPRISE_PRODUCT_CODES: Record<string, QuickCompareProductCode> = {
  HOME_LOAN: "home-loan",
  HOME_LOAN_BT: "home-loan-balance-transfer",
  PERSONAL_LOAN: "personal-loan",
  LAP: "loan-against-property",
  BUSINESS_LOAN_UNSECURED: "business-loan",
};

function productLabel(value: string | null | undefined): string {
  if (!value) return "Not Specified";
  if (value in QUICK_COMPARE_PRODUCT_LABELS) {
    return QUICK_COMPARE_PRODUCT_LABELS[value as QuickCompareProductCode];
  }
  const mapped = ENTERPRISE_PRODUCT_CODES[value];
  if (mapped) return QUICK_COMPARE_PRODUCT_LABELS[mapped];
  if (value.startsWith("/")) return "Not Specified";
  return value;
}

function monthsLabel(value: number | null): string {
  if (value == null) return "Not Specified";
  return `${value} months`;
}

export function buildSaarathiAssessmentView(input: {
  report: Record<string, unknown> | null;
  profile: DigitalLeadAssessmentProfile | null;
  fallbackObjective?: string | null;
  fallbackEmployment?: string | null;
  converted?: boolean;
}): SaarathiAssessmentView | null {
  const report = input.report;
  const profile = input.profile;
  if (!report && !profile) return null;

  const status = text(report?.status);
  const statusLabel =
    status === "indicative" ? "Indicative assessment" : status === "preliminary" ? "Preliminary assessment" : "Assessment recorded";
  const statusTone = status === "indicative" ? "indicative" : status === "preliminary" ? "preliminary" : "unknown";

  const objective = objectiveLabel(profile?.objective || input.fallbackObjective);
  const employment = employmentLabel(profile?.employmentType || input.fallbackEmployment);

  const financialProfile = [
    { label: "Employment", value: employment },
    { label: "Monthly income", value: formatInr(profile?.monthlyIncome ?? null) },
    { label: "Monthly expenses", value: formatInr(profile?.monthlyExpenses ?? null) },
    { label: "Property owned", value: formatYesNo(profile?.hasProperty ?? null) },
  ];

  const loanRequirement = [
    { label: "Customer objective", value: objective },
    { label: "Additional funding requested", value: formatInr(profile?.additionalFunding ?? null) },
    { label: "Requested product", value: productLabel(profile?.requestedLaunchProduct) },
  ];

  const obligations: { label: string; value: string }[] = [
    { label: "Existing loans declared", value: formatYesNo(profile?.hasExistingLoans ?? null) },
  ];
  for (const [index, loan] of (profile?.loans ?? []).entries()) {
    obligations.push({
      label: `Loan ${index + 1}`,
      value: [
        loan.lender || "Lender not specified",
        `EMI ${formatInr(loan.monthlyEmi)}`,
        `Rate ${formatPercent(loan.roiPercent)}`,
        `Outstanding ${formatInr(loan.outstanding)}`,
        `Remaining tenure ${monthsLabel(loan.remainingTenureMonths)}`,
      ].join(" · "),
    });
  }
  for (const [index, card] of (profile?.cards ?? []).entries()) {
    obligations.push({
      label: `Card ${index + 1}`,
      value: `${card.issuingBank || "Issuer not specified"} · EMI ${formatInr(card.monthlyEmi)}`,
    });
  }

  const calculations: { label: string; value: string }[] = [];
  if (report) {
    calculations.push(
      { label: "Monthly obligations", value: formatInr(numberValue(report.monthlyObligations)) },
      { label: "Debt burden", value: formatPercent(numberValue(report.debtBurdenPercent)) },
      { label: "Surplus before expenses", value: formatInr(numberValue(report.surplusBeforeExpenses)) },
      { label: "Surplus after expenses", value: formatInr(numberValue(report.surplusAfterExpenses)) },
      { label: "Potential monthly saving", value: formatInr(numberValue(report.potentialMonthlySaving)) },
      { label: "Potential interest saving", value: formatInr(numberValue(report.potentialInterestSaving)) },
    );
  }

  const scenarios = Array.isArray(report?.scenarios)
    ? report.scenarios
        .map((item) => asRecord(item))
        .filter((item): item is Record<string, unknown> => Boolean(item))
        .map((item) => {
          const label = text(item.label) || "Scenario";
          const emi = formatInr(numberValue(item.monthlyEmi));
          const total = formatInr(numberValue(item.totalRepayment));
          const note = text(item.note);
          return {
            label,
            detail: [`Monthly EMI ${emi}`, `Total repayment ${total}`, note].filter(Boolean).join(" · "),
          };
        })
    : [];

  const pathways = Array.isArray(report?.products)
    ? report.products
        .map((item) => asRecord(item))
        .filter((item): item is Record<string, unknown> => Boolean(item))
        .map((item) => ({
          label: text(item.label) || productLabel(text(item.code)),
          reason: text(item.reason) || "Pathway recorded without a stored reason.",
        }))
        .filter((item) => item.label !== "Not Specified")
    : [];

  const lenderMatches = Array.isArray(report?.lenderRecommendations)
    ? report.lenderRecommendations
        .map((item) => asRecord(item))
        .filter((item): item is Record<string, unknown> => Boolean(item))
        .map((item) => ({
          name: text(item.displayName) || "Lender name not specified",
          rate: text(item.interestRateLabel) || "Rate not specified",
          reason: text(item.reason) || "Match recorded without a stored reason.",
        }))
    : [];

  const missing: string[] = [];
  if (objective === "Not Specified") missing.push("Customer objective");
  if (employment === "Not Specified") missing.push("Employment type");
  if ((profile?.monthlyIncome ?? null) == null) missing.push("Monthly income");
  if ((profile?.monthlyExpenses ?? null) == null) missing.push("Monthly expenses");
  if ((profile?.additionalFunding ?? null) == null && (profile?.objective === "additional-funding" || input.fallbackObjective === "additional-funding")) {
    missing.push("Additional funding amount");
  }
  if (profile?.hasExistingLoans == null) missing.push("Existing loan declaration");
  if (profile?.hasExistingLoans === true && (profile.loans?.length ?? 0) === 0) {
    missing.push("Existing loan details");
  }
  if (report && numberValue(report.monthlyObligations) == null) missing.push("Calculated monthly obligations");
  if (report && numberValue(report.surplusAfterExpenses) == null) missing.push("Surplus after expenses");

  const nextStep = profile?.nextStep ? NEXT_STEP_LABELS[profile.nextStep] ?? null : null;
  const nextAction = input.converted
    ? "This arrival is already linked to an Opportunity. Continue operational work on that Opportunity."
    : nextStep || (missing.length ? "Collect the missing assessment information before relying on this report." : "Review the stored assessment with the customer and continue the digital lead.");

  return {
    statusLabel,
    statusTone,
    objective,
    employment,
    financialProfile,
    loanRequirement,
    obligations,
    currentPosition: text(report?.currentPosition),
    calculations,
    strategies: stringList(report?.strategies),
    scenarios,
    pathways,
    lenderMatches,
    recommendationClarification: text(report?.recommendationClarification),
    missing,
    nextAction,
    assumptions: stringList(report?.assumptions),
    limitations: stringList(report?.limitations),
  };
}
