import type { CompassRecommendationCardDto, CompassRecommendationsDto } from "@/types/compass-customer-gateway";
import { categoryFromMinimumRoi } from "@/lib/lender-category-gate/category";
import { permissibleLtvMarks, roiCategoryMarks, workingCapitalBureauMarks, workingCapitalConductMarks } from "@/lib/commercial-intelligence/bands";
import { composeCommercialScore, matchPercentOrNull } from "@/lib/commercial-intelligence/compose";
import { dbrCapacity, minimumRequiredCapacity, weakestFinancialMark } from "@/lib/commercial-intelligence/financial";
import { resolveEffectiveCommercialScoring, type CommercialScoringConfigurationRow, type CommercialScoringContract } from "@/lib/commercial-intelligence/scoring-configuration";
import { orderWorkingCapitalRecommendations } from "@/lib/customer-recommendation-order/working-capital-order";
import { compareMoney } from "@/lib/lender-policy-evaluation/funding";
import {
  WORKING_CAPITAL_EXECUTIVE_MESSAGE,
  WORKING_CAPITAL_PENDING,
  WORKING_CAPITAL_PUBLIC_DISCOVERY,
  WORKING_CAPITAL_SCORING_WEIGHTS,
  applicableFacilities,
  evaluateWorkingCapitalPreliminaryGate,
  validateWorkingCapitalConduct,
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

/** Exclusive collateral answer. "Either" is not stored as a secured product. */
export function classifyWorkingCapitalProduct(
  choice: string | null | undefined,
): "WORKING_CAPITAL_SECURED" | "WORKING_CAPITAL_UNSECURED" | null {
  if (choice === "yes") return "WORKING_CAPITAL_SECURED";
  if (choice === "no") return "WORKING_CAPITAL_UNSECURED";
  return null;
}

function commercialProduct(input: { answers: AnswerBag; productCode?: string }): string | null {
  const choice = text(input.answers, "collateralChoice");
  const classified = classifyWorkingCapitalProduct(choice);
  if (classified) return classified;
  if (choice === "either") return null;
  if (input.productCode === "WORKING_CAPITAL_UNSECURED" || input.productCode === "WORKING_CAPITAL_SECURED") {
    return input.productCode;
  }
  return null;
}

function selectedValues(raw: string): string[] {
  return raw.split(",").map((item) => item.trim()).filter(Boolean);
}

function facilityTypes(raw: string): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as Array<{ facilityType?: string }>;
    if (!Array.isArray(parsed)) return [];
    return parsed.map((row) => row.facilityType ?? "").filter(Boolean);
  } catch {
    return [];
  }
}

export function validateWorkingCapitalProperties(raw: string): { ok: true; count: number } | { ok: false; errors: string[] } {
  let rows: Array<Record<string, string>>;
  try {
    const parsed = JSON.parse(raw) as Array<Record<string, string>>;
    if (!Array.isArray(parsed) || parsed.length === 0) return { ok: false, errors: ["COLLATERAL_REQUIRED"] };
    rows = parsed;
  } catch {
    return { ok: false, errors: ["COLLATERAL_INVALID"] };
  }
  const ids = new Set<string>();
  const fingerprints = new Set<string>();
  for (const row of rows) {
    if (!row.id || ids.has(row.id)) return { ok: false, errors: ["DUPLICATE_COLLATERAL"] };
    ids.add(row.id);
    const fingerprint = [row.propertyType, row.propertyCity, row.propertyMarketValue].join("|");
    if (fingerprints.has(fingerprint)) return { ok: false, errors: ["DUPLICATE_COLLATERAL"] };
    fingerprints.add(fingerprint);
  }
  return { ok: true, count: rows.length };
}

function assessedProductCodes(choice: string, programmes: Array<{ productCode: string }>): string[] {
  const wanted = choice === "yes"
    ? ["WORKING_CAPITAL_SECURED"]
    : choice === "no"
      ? ["WORKING_CAPITAL_UNSECURED"]
      : choice === "either"
        ? ["WORKING_CAPITAL_SECURED", "WORKING_CAPITAL_UNSECURED"]
        : [];
  return [...new Set(programmes.map((programme) => programme.productCode).filter((code) => wanted.includes(code)))];
}

export function executeWorkingCapitalJourney(input: {
  answers: AnswerBag;
  programmes?: Array<{
    programmeId: string;
    productCode: string;
    lenderId?: string | null;
    lenderName?: string;
    minRoiExact?: string | null;
    maxLoanAmountExact?: string | null;
    maxLtvExact?: string | null;
    maxDbrExact?: string | null;
    minIncomeExact?: string | null;
  }>;
  vintageYears?: string;
  productCode?: string;
  bureauAssessment?: string | null;
  roiCategoryRows?: readonly RoiCategoryConfigurationRow[];
  scoringRows?: readonly CommercialScoringConfigurationRow[];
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
  const purposes = selectedValues(text(input.answers, "fundingPurpose"));
  const applicable = applicableFacilities(purposes);
  const assessed = assessedProductCodes(text(input.answers, "collateralChoice"), (input.programmes ?? []).filter((programme) => ASSESSED_PRODUCTS.has(programme.productCode)));
  const profileProduct = commercialProduct(input);
  const roiCategoryConfiguration = profileProduct
    ? resolveEffectiveRoiCategoryConfiguration(input.roiCategoryRows ?? [], profileProduct, roiProfile(profileProduct))
    : { status: "missing" as const };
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
    historicalTurnover: [
      text(input.answers, "turnoverTwoYearsPrior") || undefined,
      text(input.answers, "turnoverLastCompletedYear") || undefined,
    ],
  });
  if (gate.status === "missing") {
    return {
      ...closed([], "missing", applicable, assessed, roiCategoryConfiguration),
      recommendations: {
        status: "pending",
        message: "Working Capital answers are incomplete.",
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
  const choice = text(input.answers, "collateralChoice");
  if (!choice) return closed([], "missing", applicable, assessed, roiCategoryConfiguration);
  if (choice === "yes" || choice === "either") {
    const properties = validateWorkingCapitalProperties(text(input.answers, "collateralProperties"));
    if (!properties.ok) return closed(properties.errors, "invalid", applicable, assessed, roiCategoryConfiguration);
  }
  const conduct = validateWorkingCapitalConduct(
    selectedValues(text(input.answers, "bankingConduct")),
    text(input.answers, "hasExistingFacilities") === "yes" ? facilityTypes(text(input.answers, "existingFacilities")) : [],
  );
  if (!conduct.ok) return closed(conduct.errors, "invalid", applicable, assessed, roiCategoryConfiguration);
  if (text(input.answers, "netProfitStatus") === "amount" && !text(input.answers, "netProfitAmount")) {
    return closed([], "missing", applicable, assessed, roiCategoryConfiguration);
  }
  const scoring = profileProduct
    ? resolveEffectiveCommercialScoring({
        rows: input.scoringRows ?? [],
        productCode: profileProduct,
        securityProfile: roiProfile(profileProduct),
      })
    : { status: "missing" as const };
  const conductMark = workingCapitalConductMarks(
    selectedValues(text(input.answers, "bankingConduct")),
    scoring.status === "effective" ? scoring.contract : null,
  );
  const result = closed([], "continue", applicable, assessed, roiCategoryConfiguration);
  const bureauMark = workingCapitalBureauMarks(
    input.bureauAssessment,
    scoring.status === "effective" ? scoring.contract : null,
  );
  const scopedProgrammes = (input.programmes ?? []).filter((programme) =>
    !profileProduct || programme.productCode === profileProduct,
  );
  const cards = projectWorkingCapitalCards(
    input.answers,
    scopedProgrammes,
    roiCategoryConfiguration.status === "effective" ? roiCategoryConfiguration.limits : null,
    scoring.status === "effective" ? scoring.contract : null,
    input.bureauAssessment ?? null,
    profileProduct === "WORKING_CAPITAL_SECURED",
  );
  if (cards.length === 0 || roiCategoryConfiguration.status !== "effective") return result;
  const matchPublished = cards.every((card) => card.matchState);
  return {
    ...result,
    pending: [
      ...result.pending.filter((item) => item !== "BUREAU_SCORING_PENDING" || bureauMark.status === "pending"),
      ...(conductMark.status === "pending" ? [conductMark.reason] : []),
    ],
    recommendations: {
      ...result.recommendations,
      status: "ready",
      message: matchPublished
        ? "Working Capital guidance from the governed assessment."
        : bureauMark.status === "pending"
          ? "Preliminary Working Capital guidance. Bureau assessment remains pending because it is captured internally and CMR is not asked, so no match percent is published."
          : "Preliminary Working Capital guidance. The governed score is not complete, so no match percent is published.",
      cards,
    },
  };
}

function existingFacilities(raw: string): Array<{ lenderId?: string; rateOrCommission?: string }> {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as Array<{ lenderId?: string; rateOrCommission?: string }>;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function workingCapitalFinancialMark(
  answers: AnswerBag,
  programme: { maxDbrExact?: string | null; minIncomeExact?: string | null },
  secured: boolean,
  contract: CommercialScoringContract | null,
) {
  const income = text(answers, "assessedMonthlyIncome") || null;
  const obligations = text(answers, "existingMonthlyObligations") || null;
  const hasDbr = Boolean(programme.maxDbrExact);
  const hasMinimum = Boolean(programme.minIncomeExact);
  if (!hasDbr && !hasMinimum) return { status: "pending" as const, reason: "FINANCIAL_POLICY_UNAVAILABLE" };
  return weakestFinancialMark([
    hasDbr
      ? dbrCapacity({
        netIncome: income,
        existingObligations: obligations,
        permittedDbr: programme.maxDbrExact ?? null,
        security: secured ? "secured" : "unsecured",
        incomeKind: "assessed_business",
        contract,
      })
      : { status: "not_applicable" as const },
    hasMinimum
      ? minimumRequiredCapacity({
        actual: income,
        required: programme.minIncomeExact ?? null,
        security: secured ? "secured" : "unsecured",
        kind: "money",
        contract,
      })
      : { status: "not_applicable" as const },
  ]);
}

function projectWorkingCapitalCards(
  answers: AnswerBag,
  programmes: Array<{
    programmeId: string;
    productCode: string;
    lenderId?: string | null;
    lenderName?: string;
    minRoiExact?: string | null;
    maxLoanAmountExact?: string | null;
    maxLtvExact?: string | null;
    maxDbrExact?: string | null;
    minIncomeExact?: string | null;
  }>,
  limits: { categoryAAtMost: string; categoryBAtMost: string } | null,
  contract: CommercialScoringContract | null,
  bureauAssessment: string | null,
  secured: boolean,
): CompassRecommendationCardDto[] {
  const visible = programmes.filter((programme) => programme.lenderName && programme.minRoiExact);
  if (visible.length === 0) return [];
  const requested = text(answers, "fundingRequirement");
  const facilities = existingFacilities(text(answers, "existingFacilities"));
  const existingRates = facilities
    .map((row) => row.rateOrCommission ?? "")
    .filter((value) => /^\d+(\.\d+)?$/.test(value));
  const ordered = orderWorkingCapitalRecommendations(visible.map((programme) => ({
    programmeId: programme.programmeId,
    lenderId: programme.lenderId ?? null,
    lenderName: programme.lenderName ?? programme.programmeId,
    minRoiExact: programme.minRoiExact ?? null,
    maxLoanAmountExact: programme.maxLoanAmountExact ?? null,
  })), {
    fundingObjective: text(answers, "fundingObjective"),
    hasExistingFacilities: text(answers, "hasExistingFacilities") === "yes",
    existingLenderIds: facilities.map((row) => row.lenderId ?? "").filter(Boolean),
    existingLenderNames: facilities.map((row) => row.lenderId ?? "").filter(Boolean),
    existingRateExact: existingRates[0] ?? null,
    requestedAmount: requested || null,
    fundingPurposes: selectedValues(text(answers, "fundingPurpose")),
  });
  return ordered.map((identity, index) => {
    const programme = programmes.find((row) => row.programmeId === identity.programmeId);
    const category = limits ? categoryFromMinimumRoi(programme?.minRoiExact ?? null, limits) : null;
    const score = composeCommercialScore([
      roiCategoryMarks(category, contract),
      ...(secured ? [permissibleLtvMarks(programme?.maxLtvExact ?? null, contract)] : []),
      workingCapitalFinancialMark(answers, programme ?? {}, secured, contract),
      workingCapitalBureauMarks(bureauAssessment, contract),
      workingCapitalConductMarks(selectedValues(text(answers, "bankingConduct")), contract),
    ]);
    const exact = matchPercentOrNull(score);
    const integer = exact?.endsWith(".000000") ? Number(exact.slice(0, exact.indexOf("."))) : null;
    return {
      lenderRef: `lender:${identity.programmeId}`,
      displayName: identity.lenderName,
      rank: index + 1,
      tier: index === 0 ? "best" as const : "alternative" as const,
      interestRateLabel: identity.minRoiExact ? `${identity.minRoiExact}%` : null,
      estimatedEmiLabel: null,
      processingTimeLabel: null,
      reasons: [exact ? "Eligible recommendation" : "Preliminary potential — not a confirmed offer"],
      benefits: [],
      tentativeOfferLabel: null,
      tentativeOfferRupees: null,
      ...(exact ? { matchState: exact } : {}),
      ...(integer != null ? { matchScore: integer } : {}),
      requestedAmountLabel: requested ? `₹${Number(requested).toLocaleString("en-IN")}` : null,
      offerCaption: exact ? "Eligible recommendation" : "Preliminary potential — not a confirmed offer",
      whyThisRecommendation: exact ? "Eligible recommendation" : "Preliminary potential — not a confirmed offer",
      programmeId: identity.programmeId,
      dtoSource: "enterprise_compass_recommendations" as const,
    };
  });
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
    scoringWeights: null,
    roiCategoryConfiguration,
    recommendations: {
      status: "pending" as const,
      message: "Working Capital guidance stays unverified until bureau assessment is established in detailed processing.",
      cards: [],
      assistedOffer: null,
      dtoSource: "enterprise_compass_recommendations" as const,
    },
  };
}
