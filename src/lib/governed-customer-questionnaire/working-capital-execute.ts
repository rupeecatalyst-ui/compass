import type { CompassRecommendationsDto } from "@/types/compass-customer-gateway";
import { compareMoney } from "@/lib/lender-policy-evaluation/funding";
import {
  WORKING_CAPITAL_EXECUTIVE_MESSAGE,
  WORKING_CAPITAL_PENDING,
  WORKING_CAPITAL_PUBLIC_DISCOVERY,
  WORKING_CAPITAL_SCORING_WEIGHTS,
  applicableFacilities,
  evaluateWorkingCapitalPreliminaryGate,
} from "@/lib/governed-customer-questionnaire/working-capital-policy";
import type { AnswerBag } from "@/lib/governed-customer-questionnaire/personal-loan-answers";
import {
  resolveEffectiveRoiCategoryConfiguration,
  type RoiCategoryConfigurationRow,
  type RoiCategoryResolution,
  type RoiCategorySecurityProfile,
} from "@/lib/lender-category-gate/roi-category-configuration";

function text(answers: AnswerBag, key: string): string {
  const value = answers[key];
  return value == null ? "" : String(value);
}

const ASSESSED_PRODUCTS = new Set(["WORKING_CAPITAL_SECURED", "WORKING_CAPITAL_UNSECURED"]);

export function validateWorkingCapitalFacilities(raw: string | number | boolean): { ok: true; count: number } | { ok: false; errors: string[] } {
  if (typeof raw !== "string") return { ok: false, errors: ["FACILITY_INVALID"] };
  let rows: Array<Record<string, string>>;
  try {
    const parsed = JSON.parse(raw) as Array<Record<string, string>>;
    if (!Array.isArray(parsed)) return { ok: false, errors: ["FACILITY_INVALID"] };
    rows = parsed;
  } catch {
    return { ok: false, errors: ["FACILITY_INVALID"] };
  }
  if (rows.length === 0) return { ok: false, errors: ["FACILITY_INVALID"] };
  const seen = new Set<string>();
  for (const row of rows) {
    if (!row.id || seen.has(row.id) || !row.lenderId || !row.facilityType) return { ok: false, errors: ["FACILITY_INVALID"] };
    seen.add(row.id);
  }
  return { ok: true, count: rows.length };
}

function roiProfile(productCode: string | undefined): RoiCategorySecurityProfile {
  return productCode === "WORKING_CAPITAL_UNSECURED" ? "unsecured" : "secured";
}

export function executeWorkingCapitalJourney(input: {
  answers: AnswerBag;
  programmes?: Array<{ programmeId: string; productCode: string }>;
  vintageYears?: string;
  historicalTurnoverYears?: number;
  productCode?: string;
  roiCategoryRows?: readonly RoiCategoryConfigurationRow[];
}): {
  errors: string[];
  pending: string[];
  gate: string;
  applicableFacilityTypes: string[];
  assessedProductCodes: string[];
  renewalAffectsScore: false;
  scoringWeights: typeof WORKING_CAPITAL_SCORING_WEIGHTS | null;
  roiCategoryConfiguration: RoiCategoryResolution;
  recommendations: CompassRecommendationsDto;
} {
  const purposes = text(input.answers, "fundingPurpose").split(",").map((item) => item.trim()).filter(Boolean);
  const applicable = applicableFacilities(purposes);
  const assessed = [...new Set((input.programmes ?? []).map((programme) => programme.productCode).filter((code) => ASSESSED_PRODUCTS.has(code)))];
  const roiCategoryConfiguration = resolveEffectiveRoiCategoryConfiguration(
    input.roiCategoryRows ?? [],
    input.productCode === "WORKING_CAPITAL_UNSECURED" ? "WORKING_CAPITAL_UNSECURED" : "WORKING_CAPITAL_SECURED",
    roiProfile(input.productCode),
  );
  const funding = text(input.answers, "fundingRequirement");
  if (funding) {
    const below = compareMoney(funding, WORKING_CAPITAL_PUBLIC_DISCOVERY.min);
    const above = compareMoney(funding, WORKING_CAPITAL_PUBLIC_DISCOVERY.max);
    if (below == null || above == null || below < 0 || above > 0) {
      return closed(["OUTSIDE_PUBLIC_DISCOVERY_RANGE"], "invalid", applicable, assessed, roiCategoryConfiguration);
    }
  }
  if (text(input.answers, "hasExistingFacilities") === "yes") {
    const facilities = validateWorkingCapitalFacilities(text(input.answers, "existingFacilities"));
    if (!facilities.ok) {
      return closed(facilities.errors, "invalid", applicable, assessed, roiCategoryConfiguration);
    }
  }
  const gate = evaluateWorkingCapitalPreliminaryGate({
    vintageYears: input.vintageYears ?? text(input.answers, "businessVintageYears"),
    historicalTurnoverYears: input.historicalTurnoverYears,
  });
  if (gate.status === "missing") {
    return {
      ...closed(["FINANCIAL_QUESTIONS_PENDING"], "missing", applicable, assessed, roiCategoryConfiguration),
      recommendations: {
        status: "pending",
        message: "Working Capital recommendations stay closed until the financial questionnaire is published.",
        cards: [],
        assistedOffer: null,
        dtoSource: "enterprise_compass_recommendations",
      },
    };
  }
  if (gate.status === "executive_follow_up") {
    return {
      errors: [],
      pending: [...WORKING_CAPITAL_PENDING],
      gate: gate.status,
      applicableFacilityTypes: applicable,
      assessedProductCodes: assessed,
      renewalAffectsScore: false,
      scoringWeights: null,
      roiCategoryConfiguration,
      recommendations: {
        status: "pending",
        message: WORKING_CAPITAL_EXECUTIVE_MESSAGE,
        cards: [],
        assistedOffer: {
          headline: "Talk to an executive",
          body: WORKING_CAPITAL_EXECUTIVE_MESSAGE,
          requestedAmountRupees: null,
          ltvSupportedAmountRupees: null,
          incomeSupportedAmountRupees: null,
          eligibilityGapRupees: null,
          enhancementRoutes: [],
          specialistReviewRequired: true,
        },
        dtoSource: "enterprise_compass_recommendations",
      },
    };
  }
  return closed([], "continue", applicable, assessed, roiCategoryConfiguration);
}

function closed(
  errors: string[],
  gate: string,
  applicable: string[],
  assessed: string[],
  roiCategoryConfiguration: RoiCategoryResolution,
) {
  return {
    errors,
    pending: [...WORKING_CAPITAL_PENDING],
    gate,
    applicableFacilityTypes: applicable,
    assessedProductCodes: assessed,
    renewalAffectsScore: false as const,
    scoringWeights: gate === "continue" ? WORKING_CAPITAL_SCORING_WEIGHTS : null,
    roiCategoryConfiguration,
    recommendations: {
      status: "pending" as const,
      message: "Working Capital recommendations stay closed until the pending business configuration is published.",
      cards: [],
      assistedOffer: null,
      dtoSource: "enterprise_compass_recommendations" as const,
    },
  };
}
