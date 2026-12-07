import { categoryFromMinimumRoi, type LenderRoiCategory } from "@/lib/lender-category-gate/category";
import {
  evaluateFoundationProgramme,
  type FoundationOutcome,
  type PolicyEvaluation,
} from "@/lib/lender-policy-evaluation/evaluate";
import type { FoundationCustomerFacts } from "@/lib/lender-policy-evaluation/facts";
import type { FundingAssessment } from "@/lib/lender-policy-evaluation/funding";
import { canonicalPolicyProductCode, isHomeLoanPolicyProduct } from "@/lib/lender-policy-evaluation/products";
import type { StructuredProgrammePayload } from "@/types/product-programme-operations";

export const UNSECURED_BUSINESS_LOAN_PUBLIC_DISCOVERY = { min: "500000.00", max: "50000000.00" } as const;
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
  financialAssessment: "pending_methodology";
  matchPercent: null;
};

export function assessUnsecuredBusinessLoan(input: {
  programme: StructuredProgrammePayload;
  facts: FoundationCustomerFacts;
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
  const outcome = foundation.outcome === "fully_assessed_eligible" ? "preliminary" : foundation.outcome;
  return {
    scoped: true,
    programmeId: input.programme.code,
    productCode: "BUSINESS_LOAN_UNSECURED",
    outcome,
    policies: foundation.policies,
    pendingFacts: [...foundation.pendingFacts, "financialAssessment"],
    funding,
    publishedMinRoi: input.programme.minRoiExact,
    roiCategory: categoryFromMinimumRoi(input.programme.minRoiExact, UNSECURED_BUSINESS_LOAN_ROI_CATEGORY_LIMITS),
    financialAssessment: "pending_methodology",
    matchPercent: null,
  };
}
