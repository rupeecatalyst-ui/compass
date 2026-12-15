import type { LenderRoiCategory } from "@/lib/lender-category-gate/category";
import { categoryFromMinimumRoi } from "@/lib/lender-category-gate/category";
import type { RoiCategoryConfigurationRow } from "@/lib/lender-category-gate/roi-category-configuration";
import type { FoundationCustomerFacts } from "@/lib/lender-policy-evaluation/facts";
import type { PublicCibilAnswer } from "@/lib/governed-customer-questionnaire/cibil-band";
import { cibilMarks, roiCategoryMarks, standardConductMarks } from "@/lib/commercial-intelligence/bands";
import { composeCommercialScore, type CommercialScore } from "@/lib/commercial-intelligence/compose";
import { dbrCapacity, minimumRequiredCapacity, weakestFinancialMark } from "@/lib/commercial-intelligence/financial";
import { resolveRoiAuthority } from "@/lib/commercial-intelligence/roi-authority";
import type { StructuredProgrammePayload } from "@/types/product-programme-operations";

const PREPARATION_LIMITS = { categoryAAtMost: "13", categoryBAtMost: "18" } as const;

export function resolvePersonalLoanRoi(input: {
  programme: StructuredProgrammePayload;
  rows?: readonly RoiCategoryConfigurationRow[];
}): { category: LenderRoiCategory | null; authority: ReturnType<typeof resolveRoiAuthority> } {
  const authority = resolveRoiAuthority({
    rows: input.rows ?? [],
    productCode: "PERSONAL_LOAN",
    securityProfile: "unsecured",
    preparationLimits: PREPARATION_LIMITS,
  });
  if (authority.status === "fail_closed") return { category: null, authority };
  return { category: categoryFromMinimumRoi(input.programme.minRoiExact, authority.limits), authority };
}

export function scorePersonalLoan(input: {
  programme: StructuredProgrammePayload;
  facts: FoundationCustomerFacts;
  firstTimeBorrower: boolean;
  band?: PublicCibilAnswer | null;
  rows?: readonly RoiCategoryConfigurationRow[];
}): CommercialScore {
  const roi = resolvePersonalLoanRoi(input);
  if (roi.authority.status === "fail_closed") {
    return { status: "invalid", reason: "ROI_CONFIGURATION_NOT_EFFECTIVE" };
  }
  const financial = weakestFinancialMark([
    dbrCapacity({
      netIncome: input.facts.monthlyIncome.state === "known" ? input.facts.monthlyIncome.value : null,
      existingObligations: input.facts.existingMonthlyObligations.state === "known" ? input.facts.existingMonthlyObligations.value : null,
      permittedDbr: input.programme.maxDbrExact,
      security: "unsecured",
    }),
    minimumRequiredCapacity({
      actual: input.facts.monthlyIncome.state === "known" ? input.facts.monthlyIncome.value : null,
      required: input.programme.minIncomeExact,
      security: "unsecured",
      kind: "money",
    }),
  ]);
  return composeCommercialScore([
    roiCategoryMarks(roi.category),
    financial,
    cibilMarks({
      firstTimeBorrower: input.firstTimeBorrower,
      exactScore: input.facts.cibilScore.state === "known" ? input.facts.cibilScore.value : null,
      band: input.band ?? null,
      state: input.facts.cibilScore.state,
    }),
    standardConductMarks({
      firstTimeBorrower: input.firstTimeBorrower,
      repaymentState: input.facts.repaymentHistory.state,
      repaymentValue: input.facts.repaymentHistory.state === "known" ? input.facts.repaymentHistory.value : null,
      delayedState: input.facts.delayedEmiCount.state,
      delayedValue: input.facts.delayedEmiCount.state === "known" ? input.facts.delayedEmiCount.value : null,
    }),
  ]);
}
