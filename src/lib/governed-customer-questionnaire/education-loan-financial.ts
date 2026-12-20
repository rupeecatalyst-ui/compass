import type { CommercialMark } from "@/lib/commercial-intelligence/bands";
import { dbrCapacity, minimumRequiredCapacity, weakestFinancialMark } from "@/lib/commercial-intelligence/financial";
import type { CommercialScoringContract } from "@/lib/commercial-intelligence/scoring-configuration";
import type { StructuredProgrammePayload } from "@/types/product-programme-operations";

/**
 * Education Loan financial assessment reuses the Personal Loan and Unsecured
 * Business Loan capacity calculators. It does not import those products'
 * eligibility thresholds, discovery ranges, or ROI category limits.
 * Turnover is not treated as assessed income.
 */
export function assessEducationLoanFinancial(input: {
  employmentType: string;
  salariedIncome: string | null;
  assessedBusinessIncome: string | null;
  existingObligations: string | null;
  programme: StructuredProgrammePayload;
  security: "secured" | "unsecured";
  contract: CommercialScoringContract | null;
}): CommercialMark {
  const salaried = input.employmentType === "salaried";
  const income = salaried ? input.salariedIncome : input.assessedBusinessIncome;
  const incomeKind = salaried ? "salaried" : "assessed_business";
  const hasDbr = Boolean(input.programme.maxDbrExact);
  const hasMinimum = Boolean(input.programme.minIncomeExact);
  if (!hasDbr && !hasMinimum) {
    return { status: "pending", reason: "FINANCIAL_POLICY_UNAVAILABLE" };
  }
  if (!income) return { status: "pending", reason: "EARNING_BORROWER_INCOME_UNAVAILABLE" };
  return weakestFinancialMark([
    hasDbr
      ? dbrCapacity({
        netIncome: income,
        existingObligations: input.existingObligations,
        permittedDbr: input.programme.maxDbrExact,
        security: input.security,
        incomeKind,
        contract: input.contract,
      })
      : { status: "not_applicable" },
    hasMinimum
      ? minimumRequiredCapacity({
        actual: income,
        required: input.programme.minIncomeExact,
        security: input.security,
        kind: "money",
        contract: input.contract,
      })
      : { status: "not_applicable" },
  ]);
}
