import type { LenderRoiCategory } from "@/lib/lender-category-gate/category";
import { categoryFromMinimumRoi } from "@/lib/lender-category-gate/category";
import type { RoiCategoryConfigurationRow } from "@/lib/lender-category-gate/roi-category-configuration";
import type { FoundationCustomerFacts } from "@/lib/lender-policy-evaluation/facts";
import type { PublicCibilAnswer } from "@/lib/governed-customer-questionnaire/cibil-band";
import { cibilMarks, roiCategoryMarks, standardConductMarks } from "@/lib/commercial-intelligence/bands";
import { composeCommercialScore, type CommercialScore } from "@/lib/commercial-intelligence/compose";
import { dbrCapacity, minimumRequiredCapacity, weakestFinancialMark } from "@/lib/commercial-intelligence/financial";
import { resolveRoiAuthority } from "@/lib/commercial-intelligence/roi-authority";
import {
  resolveEffectiveCommercialScoring,
  type CommercialScoringConfigurationRow,
  type CommercialScoringContract,
} from "@/lib/commercial-intelligence/scoring-configuration";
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

export function resolvePersonalLoanScoring(rows: readonly CommercialScoringConfigurationRow[] | undefined) {
  return resolveEffectiveCommercialScoring({
    rows: rows ?? [],
    productCode: "PERSONAL_LOAN",
    securityProfile: "unsecured",
  });
}

export function scorePersonalLoan(input: {
  programme: StructuredProgrammePayload;
  facts: FoundationCustomerFacts;
  firstTimeBorrower: boolean;
  band?: PublicCibilAnswer | null;
  rows?: readonly RoiCategoryConfigurationRow[];
  scoringRows?: readonly CommercialScoringConfigurationRow[];
}): CommercialScore {
  const roi = resolvePersonalLoanRoi(input);
  if (roi.authority.status === "fail_closed") {
    return { status: "invalid", reason: "ROI_CONFIGURATION_NOT_EFFECTIVE" };
  }
  const scoring = resolvePersonalLoanScoring(input.scoringRows);
  if (scoring.status !== "effective") return { status: "invalid", reason: "SCORING_CONFIGURATION_NOT_EFFECTIVE" };
  const contract: CommercialScoringContract = scoring.contract;
  const financial = weakestFinancialMark([
    dbrCapacity({
      netIncome: input.facts.monthlyIncome.state === "known" ? input.facts.monthlyIncome.value : null,
      existingObligations: input.facts.existingMonthlyObligations.state === "known" ? input.facts.existingMonthlyObligations.value : null,
      permittedDbr: input.programme.maxDbrExact,
      security: "unsecured",
      contract,
    }),
    minimumRequiredCapacity({
      actual: input.facts.monthlyIncome.state === "known" ? input.facts.monthlyIncome.value : null,
      required: input.programme.minIncomeExact,
      security: "unsecured",
      kind: "money",
      contract,
    }),
  ]);
  const composed = composeCommercialScore([
    roiCategoryMarks(roi.category, contract),
    financial,
    cibilMarks({
      firstTimeBorrower: input.firstTimeBorrower,
      exactScore: input.facts.cibilScore.state === "known" ? input.facts.cibilScore.value : null,
      band: input.band ?? null,
      state: input.facts.cibilScore.state,
      contract,
    }),
    standardConductMarks({
      firstTimeBorrower: input.firstTimeBorrower,
      repaymentState: input.facts.repaymentHistory.state,
      repaymentValue: input.facts.repaymentHistory.state === "known" ? input.facts.repaymentHistory.value : null,
      delayedState: input.facts.delayedEmiCount.state,
      delayedValue: input.facts.delayedEmiCount.state === "known" ? input.facts.delayedEmiCount.value : null,
      contract,
    }),
  ]);
  if (composed.status !== "complete") return composed;
  return { ...composed, scoringConfigurationId: scoring.configurationId, scoringVersion: scoring.versionNumber };
}
