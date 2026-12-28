import { categoryFromMinimumRoi, type LenderRoiCategory } from "@/lib/lender-category-gate/category";
import { publicDiscoveryRangeFromProductMaster } from "@/constants/enterprise-product-master/requested-amount-limits";
import type { RoiCategoryConfigurationRow } from "@/lib/lender-category-gate/roi-category-configuration";
import type { PublicCibilAnswer } from "@/lib/governed-customer-questionnaire/cibil-band";
import { cibilMarks, roiCategoryMarks, standardConductMarks } from "@/lib/commercial-intelligence/bands";
import { composeCommercialScore, matchPercentOrNull, type CommercialScore } from "@/lib/commercial-intelligence/compose";
import { dbrCapacity, evaluateNamedFinancialCriterion, weakestFinancialMark } from "@/lib/commercial-intelligence/financial";
import { resolveEffectiveCommercialScoring, type CommercialScoringConfigurationRow } from "@/lib/commercial-intelligence/scoring-configuration";
import { resolveRoiAuthority } from "@/lib/commercial-intelligence/roi-authority";
import {
  evaluateFoundationProgramme,
  type FoundationOutcome,
  type PolicyEvaluation,
} from "@/lib/lender-policy-evaluation/evaluate";
import type { FoundationCustomerFacts } from "@/lib/lender-policy-evaluation/facts";
import type { FundingAssessment } from "@/lib/lender-policy-evaluation/funding";
import { canonicalPolicyProductCode, isHomeLoanPolicyProduct } from "@/lib/lender-policy-evaluation/products";
import type { StructuredProgrammePayload } from "@/types/product-programme-operations";

export const UNSECURED_BUSINESS_LOAN_PUBLIC_DISCOVERY = publicDiscoveryRangeFromProductMaster("BUSINESS_LOAN_UNSECURED");
export const UNSECURED_BUSINESS_LOAN_ROI_CATEGORY_LIMITS = { categoryAAtMost: "15", categoryBAtMost: "20" } as const;

export type UnsecuredBusinessLoanAssessment = {
  scoped: true;
  programmeId: string;
  productCode: "BUSINESS_LOAN_UNSECURED";
  outcome: FoundationOutcome | "outside_public_discovery_range";
  policies: PolicyEvaluation[];
  pendingFacts: string[];
  funding: FundingAssessment;
  publishedMinRoi: string | null;
  roiCategory: LenderRoiCategory | null;
  financialAssessment: "pending_methodology" | "assessed";
  matchPercent: string | null;
  commercialScore: CommercialScore;
};

export function assessUnsecuredBusinessLoan(input: {
  programme: StructuredProgrammePayload;
  facts: FoundationCustomerFacts;
  roiRows?: readonly RoiCategoryConfigurationRow[];
  scoringRows?: readonly CommercialScoringConfigurationRow[];
  cibilBand?: PublicCibilAnswer | null;
  firstTimeBorrower?: boolean;
}): UnsecuredBusinessLoanAssessment | { scoped: false; productCode: string; reason: string } {
  const productCode = canonicalPolicyProductCode(input.programme.productCode);
  if (productCode !== "BUSINESS_LOAN_UNSECURED") {
    return { scoped: false, productCode, reason: "PRODUCT_NOT_IN_FOUNDATION" };
  }
  if (isHomeLoanPolicyProduct(productCode)) {
    return { scoped: false, productCode, reason: "HOME_LOAN_ENGINE_AUTHORITY" };
  }
  const foundation = evaluateFoundationProgramme({
    programme: input.programme,
    facts: input.facts,
    discoveryRange: UNSECURED_BUSINESS_LOAN_PUBLIC_DISCOVERY,
  });
  if (!foundation.scoped) return foundation;
  const funding = { ...foundation.funding, tentativeEligibleOffer: null, fundingShortfall: null };
  const authority = resolveRoiAuthority({
    rows: input.roiRows ?? [],
    productCode: "BUSINESS_LOAN_UNSECURED",
    securityProfile: "unsecured",
    preparationLimits: UNSECURED_BUSINESS_LOAN_ROI_CATEGORY_LIMITS,
  });
  const roiCategory = authority.status === "fail_closed"
    ? null
    : categoryFromMinimumRoi(input.programme.minRoiExact, authority.limits);
  const scoring = resolveEffectiveCommercialScoring({
    rows: input.scoringRows ?? [],
    productCode: "BUSINESS_LOAN_UNSECURED",
    securityProfile: "unsecured",
  });
  const contract = scoring.status === "effective" ? scoring.contract : null;
  const firstTimeBorrower = input.firstTimeBorrower === true && input.facts.repaymentHistory.state === "not_applicable";
  const incomeKnown = input.facts.monthlyIncome.state === "known";
  const turnoverKnown = input.facts.annualTurnover.state === "known";
  const usesTurnover = input.programme.incomeAssessmentMethods.includes("turnover");
  const hasFinancialPolicy = Boolean(input.programme.maxDbrExact || input.programme.minIncomeExact);
  const financial = !hasFinancialPolicy
    ? { status: "pending" as const, reason: "FINANCIAL_MINIMUM_NOT_CONFIGURED" }
    : weakestFinancialMark([
    input.programme.maxDbrExact
      ? dbrCapacity({
        netIncome: incomeKnown ? input.facts.monthlyIncome.value : null,
        existingObligations: input.facts.existingMonthlyObligations.state === "known" ? input.facts.existingMonthlyObligations.value : null,
        permittedDbr: input.programme.maxDbrExact,
        security: "unsecured",
        incomeKind: "assessed_business",
        contract,
      })
      : { status: "not_applicable" },
    input.programme.minIncomeExact
      ? incomeKnown
        ? evaluateNamedFinancialCriterion({
          id: "minimum_income",
          actual: input.facts.monthlyIncome.value,
          required: input.programme.minIncomeExact,
          security: "unsecured",
          kind: "assessed_business",
        }, contract)
        : usesTurnover
          ? evaluateNamedFinancialCriterion({
            id: "minimum_turnover",
            actual: turnoverKnown ? input.facts.annualTurnover.value : null,
            required: input.programme.minIncomeExact,
            security: "unsecured",
          }, contract)
          : evaluateNamedFinancialCriterion({
            id: "minimum_income",
            actual: null,
            required: input.programme.minIncomeExact,
            security: "unsecured",
            kind: "assessed_business",
          }, contract)
      : { status: "not_applicable" as const },
  ]);
  const commercialScore = authority.status === "fail_closed"
    ? { status: "invalid" as const, reason: "ROI_CONFIGURATION_NOT_EFFECTIVE" }
    : !hasFinancialPolicy
      ? { status: "pending" as const, reason: "FINANCIAL_MINIMUM_NOT_CONFIGURED" }
      : scoring.status !== "effective"
        ? { status: "invalid" as const, reason: "SCORING_CONFIGURATION_NOT_EFFECTIVE" }
        : composeCommercialScore([
      roiCategoryMarks(roiCategory, contract),
      financial,
      cibilMarks({
        firstTimeBorrower,
        exactScore: input.facts.cibilScore.state === "known" ? input.facts.cibilScore.value : null,
        band: input.cibilBand ?? null,
        state: input.facts.cibilScore.state,
        contract,
      }),
      standardConductMarks({
        firstTimeBorrower,
        repaymentState: input.facts.repaymentHistory.state,
        repaymentValue: input.facts.repaymentHistory.state === "known" ? input.facts.repaymentHistory.value : null,
        delayedState: input.facts.delayedEmiCount.state,
        delayedValue: input.facts.delayedEmiCount.state === "known" ? input.facts.delayedEmiCount.value : null,
        contract,
      }),
    ]);
  let outcome = foundation.outcome === "fully_assessed_eligible" ? "preliminary" as const : foundation.outcome;
  if (authority.status === "fail_closed") outcome = "configuration_invalid";
  if (hasFinancialPolicy && scoring.status !== "effective") outcome = "configuration_invalid";
  const financialAssessed = commercialScore.status === "complete";
  return {
    scoped: true,
    programmeId: input.programme.code,
    productCode: "BUSINESS_LOAN_UNSECURED",
    outcome,
    policies: foundation.policies,
    pendingFacts: financialAssessed ? foundation.pendingFacts : [...foundation.pendingFacts, "financialAssessment"],
    funding,
    publishedMinRoi: input.programme.minRoiExact,
    roiCategory,
    financialAssessment: financialAssessed ? "assessed" : "pending_methodology",
    matchPercent: financialAssessed ? matchPercentOrNull(commercialScore) : null,
    commercialScore,
  };
}
