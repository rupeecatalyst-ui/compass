/**
 * Customer-facing Saarathi recommendations from existing Compass / Registry ranker.
 * Does not invent lender fit. Missing facts return clarification, not cards.
 */

import { listCompassGatewayPublishedLenderOptions } from "@server/services/compass-customer-gateway/compass-lender-options";
import { projectRegistryProgrammeRecommendations } from "@server/services/compass-customer-gateway/compass-recommendations.service";
import { lenderRegistryService } from "@server/services/lender-registry/lender-registry.service";
import {
  isPublishedCommercialProgram,
  isSyntheticCertificationProgramme,
} from "@/lib/enterprise-lender-registry/program-architecture";
import { recommendationProgrammeIds } from "@/lib/enterprise-lender-registry/programme-versioning";
import type { PartnerOpportunityDetailDto } from "@/types/enterprise-partner-business";
import type { QuickCompareProfile } from "@/types/compass-quick-compare";
import type { EnterpriseLenderProgramRecord } from "@/types/enterprise-lender-registry";

export type QuickCompareGovernedRecommendation = {
  displayName: string;
  interestRateLabel: string | null;
  reason: string;
};

function launchProductFromProfile(profile: QuickCompareProfile): {
  productCode: string;
  productLabel: string;
  compassCode: string;
} | null {
  if (profile.requestedLaunchProduct === "HOME_LOAN") {
    return { productCode: "HOME_LOAN", productLabel: "Home Loan", compassCode: "home-loan" };
  }
  if (profile.requestedLaunchProduct === "HOME_LOAN_BT") {
    return {
      productCode: "HOME_LOAN_BT",
      productLabel: "Home Loan Balance Transfer",
      compassCode: "home-loan-balance-transfer",
    };
  }
  if (profile.requestedLaunchProduct === "PERSONAL_LOAN") {
    return { productCode: "PERSONAL_LOAN", productLabel: "Personal Loan", compassCode: "personal-loan" };
  }
  if (profile.requestedLaunchProduct === "LAP") {
    return { productCode: "LAP", productLabel: "Loan Against Property", compassCode: "loan-against-property" };
  }
  if (profile.requestedLaunchProduct === "BUSINESS_LOAN_UNSECURED") {
    return {
      productCode: "BUSINESS_LOAN_UNSECURED",
      productLabel: "Unsecured Business Loan",
      compassCode: "business-loan",
    };
  }
  if (
    profile.objective === "balance-transfer" ||
    profile.objective === "reduce-roi" ||
    profile.objective === "reduce-emi"
  ) {
    return {
      productCode: "HOME_LOAN_BT",
      productLabel: "Home Loan Balance Transfer",
      compassCode: "home-loan-balance-transfer",
    };
  }
  if (profile.objective === "additional-funding" && profile.hasProperty === true) {
    return {
      productCode: "LAP",
      productLabel: "Loan Against Property",
      compassCode: "loan-against-property",
    };
  }
  if (profile.objective === "additional-funding" && profile.employmentType === "salaried") {
    return {
      productCode: "PERSONAL_LOAN",
      productLabel: "Personal Loan",
      compassCode: "personal-loan",
    };
  }
  if (profile.employmentType === "self-employed" && profile.objective === "additional-funding") {
    return {
      productCode: "BUSINESS_LOAN_UNSECURED",
      productLabel: "Unsecured Business Loan",
      compassCode: "business-loan",
    };
  }
  return null;
}

function toDetail(
  profile: QuickCompareProfile,
  product: { productCode: string; productLabel: string },
): PartnerOpportunityDetailDto {
  return {
    opportunityId: "quick-compare-preliminary",
    reference: "quick-compare-preliminary",
    customerDisplayName: profile.fullName || "Not Specified",
    productLabel: product.productLabel,
    requiredAmountLabel:
      profile.additionalFunding != null ? String(profile.additionalFunding) : "",
    stageLabel: "preliminary",
    lifecycleStatus: "draft",
    updatedAt: new Date().toISOString(),
    dtoSource: "enterprise_opportunity_registry",
    customerId: "quick-compare",
    ownerLabel: "",
    createdAt: new Date().toISOString(),
    summary: "Preliminary Loan Fitness Check projection",
    dtoNotice: "Preliminary assessment only. Not a lender decision.",
    productCode: product.productCode,
    borrowerFields: {
      employmentTypeCode: profile.employmentType ?? "",
      monthlyIncomeLabel: profile.monthlyIncome != null ? String(profile.monthlyIncome) : "",
    },
    productFields: {
      requestedAmountLabel:
        profile.additionalFunding != null ? String(profile.additionalFunding) : "",
      transactionType:
        product.productCode === "HOME_LOAN_BT" ? "balance_transfer" : "fresh",
    },
    documents: [],
    activities: [],
    timeline: [],
    loanFile: {
      available: false,
      fileId: null,
      fileReference: null,
      stageLabel: null,
      lenderLabel: null,
      amountLabel: null,
      statusLabel: "Not Specified",
      message: "Preliminary assessment only. Not a lender decision.",
      dtoSource: "enterprise_opportunity_registry",
      dtoNotice: "Preliminary assessment only. Not a lender decision.",
    },
  };
}

export async function loadGovernedQuickCompareRecommendations(input: {
  organizationId: string;
  profile: QuickCompareProfile;
  publishedJourneyProductCodes: readonly string[];
}): Promise<{
  cards: QuickCompareGovernedRecommendation[];
  clarification: string | null;
}> {
  const product = launchProductFromProfile(input.profile);
  if (!product) {
    return {
      cards: [],
      clarification:
        "I need a clearer financing purpose before I can show published lender options.",
    };
  }
  if (!input.publishedJourneyProductCodes.includes(product.productCode)) {
    return {
      cards: [],
      clarification:
        "The matching published journey is not available right now. A Rupee Catalyst banker can assist.",
    };
  }
  if (input.profile.monthlyIncome == null) {
    return {
      cards: [],
      clarification: "Please share monthly income so published programme matching can continue.",
    };
  }

  const lenders = await listCompassGatewayPublishedLenderOptions(input.organizationId);
  const collected: EnterpriseLenderProgramRecord[] = [];
  for (let page = 1; page <= 20; page += 1) {
    const listed = await lenderRegistryService.queryPrograms({
      page,
      pageSize: 200,
      enabled: true,
    });
    collected.push(...listed.items);
    if (listed.items.length < 200) break;
  }
  const allowed = recommendationProgrammeIds(collected);
  const programs = collected.filter(
    (program) =>
      allowed.has(program.id) &&
      isPublishedCommercialProgram(program) &&
      !isSyntheticCertificationProgramme(program) &&
      program.productCode === product.productCode,
  );

  if (lenders.length === 0 || programs.length === 0) {
    return {
      cards: [],
      clarification:
        "No published lender programme is available for this product. A Rupee Catalyst banker can assist.",
    };
  }

  const projected = projectRegistryProgrammeRecommendations({
    detail: toDetail(input.profile, product),
    lenders,
    programs,
    requestedAmount: input.profile.additionalFunding,
  });

  return {
    cards: projected.cards.slice(0, 3).map((card) => ({
      displayName: card.displayName,
      interestRateLabel: card.interestRateLabel,
      reason: "Preliminary published-programme match. This is not a lender decision.",
    })),
    clarification: projected.cards.length
      ? null
      : "No published programme matched the details provided. A Rupee Catalyst banker can assist.",
  };
}
