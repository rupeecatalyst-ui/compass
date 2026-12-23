import { calculateReducingBalanceEmi } from "@/lib/home-loan-recommendation/tenure";
import {
  QUICK_COMPARE_PRODUCT_HREFS,
  QUICK_COMPARE_PRODUCT_LABELS,
} from "@/constants/compass-quick-compare";
import type {
  QuickCompareProductCode,
  QuickCompareProfile,
  QuickCompareReport,
} from "@/types/compass-quick-compare";

export type PublishedRateHint = {
  productCode: string;
  minRoiPercent: number | null;
  maxTenureMonths: number | null;
  processingFeePct: number | null;
};

const PRODUCT_CODE_MAP: Record<string, QuickCompareProductCode> = {
  HOME_LOAN: "home-loan",
  HOME_LOAN_BT: "home-loan-balance-transfer",
  PERSONAL_LOAN: "personal-loan",
  LAP: "loan-against-property",
  BUSINESS_LOAN_UNSECURED: "business-loan",
};

function knownNumber(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function sumKnownObligations(profile: QuickCompareProfile): number | null {
  const amounts = [
    ...profile.loans.map((loan) => knownNumber(loan.monthlyEmi)),
    ...profile.cards.map((card) => knownNumber(card.monthlyEmi)),
  ];
  if (amounts.length === 0) return profile.hasExistingLoans === false ? 0 : null;
  if (amounts.some((value) => value == null)) return null;
  return amounts.reduce<number>((sum, value) => sum + (value ?? 0), 0);
}

export function buildQuickCompareReport(
  profile: QuickCompareProfile,
  published: PublishedRateHint[],
  publishedJourneyProductCodes?: readonly string[],
): QuickCompareReport {
  const income = knownNumber(profile.monthlyIncome);
  const expenses = knownNumber(profile.monthlyExpenses);
  const obligations = sumKnownObligations(profile);
  const surplusBefore = income != null && obligations != null ? income - obligations : null;
  const surplusAfter =
    surplusBefore != null && expenses != null ? surplusBefore - expenses : null;
  const debtBurden =
    income != null && income > 0 && obligations != null
      ? Math.round((obligations / income) * 1000) / 10
      : null;

  const assumptions: string[] = [
    "Figures use only values you supplied or published programme rates.",
    "Unknown values stay unknown and are not estimated.",
  ];
  const limitations: string[] = [
    "This is indicative guidance, not a sanction or credit decision.",
    "A lower EMI is not automatically a lower total borrowing cost.",
  ];
  const calculationRefs = ["home-loan-recommendation/tenure.calculateReducingBalanceEmi"];
  const strategies: string[] = [];
  const scenarios: QuickCompareReport["scenarios"] = [];
  let potentialMonthlySaving: number | null = null;
  let potentialInterestSaving: number | null = null;

  const primaryLoan = profile.loans[0];
  const publishedBt = published.find((row) => row.productCode === "HOME_LOAN_BT");
  const publishedHl = published.find((row) => row.productCode === "HOME_LOAN");
  const compareRate = publishedBt?.minRoiPercent ?? publishedHl?.minRoiPercent ?? null;

  if (
    primaryLoan &&
    primaryLoan.outstanding != null &&
    primaryLoan.roiPercent != null &&
    primaryLoan.remainingTenureMonths != null &&
    compareRate != null
  ) {
    const currentEmi =
      primaryLoan.monthlyEmi ??
      calculateReducingBalanceEmi({
        principalRupees: primaryLoan.outstanding,
        annualRoiPercent: primaryLoan.roiPercent,
        tenureMonths: primaryLoan.remainingTenureMonths,
      });
    const proposedEmi = calculateReducingBalanceEmi({
      principalRupees: primaryLoan.outstanding,
      annualRoiPercent: compareRate,
      tenureMonths: primaryLoan.remainingTenureMonths,
    });
    if (currentEmi != null && proposedEmi != null) {
      const currentTotal = currentEmi * primaryLoan.remainingTenureMonths;
      const proposedTotal = proposedEmi * primaryLoan.remainingTenureMonths;
      potentialMonthlySaving = currentEmi - proposedEmi;
      potentialInterestSaving = currentTotal - proposedTotal;
      scenarios.push({
        label: "Keep current loan",
        monthlyEmi: currentEmi,
        totalRepayment: currentTotal,
        note: "Uses the outstanding, ROI and remaining tenure you supplied.",
      });
      scenarios.push({
        label: "Illustrative published-rate Loan Fitness Check",
        monthlyEmi: proposedEmi,
        totalRepayment: proposedTotal,
        note: `Uses published minimum ROI ${compareRate}% and the same remaining tenure.`,
      });
      if (potentialMonthlySaving > 0 && potentialInterestSaving > 0) {
        strategies.push("A balance transfer may reduce EMI and total repayment if eligibility is confirmed.");
      } else if (potentialMonthlySaving > 0 && potentialInterestSaving <= 0) {
        strategies.push("A lower EMI is not shown as a saving because total repayment is not lower.");
        potentialMonthlySaving = null;
      } else {
        strategies.push("Retaining the existing loan may be preferable on the figures available.");
      }
    }
  } else {
    strategies.push("Preliminary guidance only. Outstanding balance, current ROI or remaining tenure is incomplete, so no numerical saving is shown.");
    if (compareRate == null) {
      limitations.push("No published Loan Fitness Check rate was available, so no lender rate was invented.");
    }
  }

  if (profile.objective === "retain") {
    strategies.push("No change remains a valid recommendation when switching costs or missing facts outweigh a benefit.");
  }
  if (profile.hasProperty && (profile.objective === "consolidate" || profile.objective === "additional-funding")) {
    strategies.push("Secured borrowing can reduce EMI and can also increase total interest and collateral risk.");
  }
  if (obligations != null && income != null && obligations > income * 0.5) {
    strategies.push("Known EMIs already consume a large share of income. Any new borrowing needs human review.");
  }

  const products = recommendProducts(profile, published, publishedJourneyProductCodes);

  return {
    status: potentialMonthlySaving == null ? "preliminary" : "indicative",
    currentPosition:
      income == null
        ? "Income is not yet known."
        : `Assessed monthly income ₹${income.toLocaleString("en-IN")}.`,
    monthlyObligations: obligations,
    debtBurdenPercent: debtBurden,
    surplusBeforeExpenses: surplusBefore,
    surplusAfterExpenses: surplusAfter,
    potentialMonthlySaving,
    potentialInterestSaving,
    strategies,
    scenarios,
    products,
    assumptions,
    limitations,
    calculationRefs,
  };
}

function recommendProducts(
  profile: QuickCompareProfile,
  published: PublishedRateHint[],
  publishedJourneyProductCodes?: readonly string[],
): QuickCompareReport["products"] {
  const publishedJourneys = publishedJourneyProductCodes
    ? new Set(publishedJourneyProductCodes)
    : null;
  const available = new Set(
    published
      .filter((row) => !publishedJourneys || publishedJourneys.has(row.productCode))
      .map((row) => PRODUCT_CODE_MAP[row.productCode])
      .filter((code): code is QuickCompareProductCode => Boolean(code)),
  );
  const picks: QuickCompareReport["products"] = [];
  const add = (code: QuickCompareProductCode, reason: string) => {
    if (!available.has(code) || picks.some((row) => row.code === code)) return;
    picks.push({
      code,
      label: QUICK_COMPARE_PRODUCT_LABELS[code],
      href: QUICK_COMPARE_PRODUCT_HREFS[code],
      reason,
    });
  };

  const requested = profile.requestedLaunchProduct
    ? PRODUCT_CODE_MAP[profile.requestedLaunchProduct]
    : null;
  if (requested) {
    add(
      requested,
      `A published ${QUICK_COMPARE_PRODUCT_LABELS[requested]} journey is available. This is a preliminary pathway, not a lender decision.`,
    );
  }

  if (profile.objective === "balance-transfer" || profile.objective === "reduce-roi" || profile.objective === "reduce-emi") {
    add(
      "home-loan-balance-transfer",
      "A published Home Loan Balance Transfer journey is available. This is a preliminary pathway, not a lender decision.",
    );
  }
  if (profile.objective === "additional-funding" && profile.hasProperty) {
    add(
      "loan-against-property",
      "A published Loan Against Property journey is available. This is a preliminary pathway, not a lender decision.",
    );
  }
  if (profile.employmentType === "self-employed" && profile.objective === "additional-funding") {
    add(
      "business-loan",
      "A published Unsecured Business Loan journey is available. This is a preliminary pathway, not a lender decision.",
    );
  }
  if (profile.objective === "additional-funding" && profile.employmentType === "salaried") {
    add(
      "personal-loan",
      "A published Personal Loan journey is available. This is a preliminary pathway, not a lender decision.",
    );
  }
  if (profile.objective === "cash-flow" || profile.objective === "consolidate") {
    add(
      "home-loan-balance-transfer",
      "A published Home Loan Balance Transfer journey is available. This is a preliminary pathway, not a lender decision.",
    );
    if (profile.hasProperty) {
      add(
        "loan-against-property",
        "A published Loan Against Property journey is available. This is a preliminary pathway, not a lender decision.",
      );
    }
  }
  return picks.slice(0, 3);
}
