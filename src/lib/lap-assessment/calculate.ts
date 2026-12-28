import { orderCustomerRecommendations, type CustomerRecommendationIdentity } from "@/lib/customer-recommendation-order/order";
import { publicDiscoveryRangeFromProductMaster } from "@/constants/enterprise-product-master/requested-amount-limits";
import {
  categoryFromMinimumRoi,
  categoryGateAllows,
  cibilCategoryAllowance,
  type CibilCategoryAllowance,
  type LenderRoiCategory,
} from "@/lib/lender-category-gate/category";
import {
  evaluateFoundationProgramme,
  type FoundationOutcome,
  type PolicyEvaluation,
} from "@/lib/lender-policy-evaluation/evaluate";
import type { FoundationCustomerFacts } from "@/lib/lender-policy-evaluation/facts";
import { compareMoney, type FundingAssessment } from "@/lib/lender-policy-evaluation/funding";
import { canonicalPolicyProductCode, isHomeLoanPolicyProduct } from "@/lib/lender-policy-evaluation/products";
import { lapScoreWeights } from "@/lib/lap-assessment/scoring";
import type { RoiCategoryConfigurationRow } from "@/lib/lender-category-gate/roi-category-configuration";
import type { PublicCibilAnswer } from "@/lib/governed-customer-questionnaire/cibil-band";
import { cibilMarks, permissibleLtvMarks, roiCategoryMarks, standardConductMarks } from "@/lib/commercial-intelligence/bands";
import { dbrCapacity, evaluateNamedFinancialCriterion, weakestFinancialMark } from "@/lib/commercial-intelligence/financial";
import { approvedCommercialScoringContract, resolveEffectiveCommercialScoring, type CommercialScoringConfigurationRow } from "@/lib/commercial-intelligence/scoring-configuration";
import { composeCommercialScore, matchPercentOrNull, type CommercialScore } from "@/lib/commercial-intelligence/compose";
import { resolveRoiAuthority } from "@/lib/commercial-intelligence/roi-authority";
import { addMoney, applyPercentToMoney, minKnownMoney, subtractMoney } from "@/lib/published-programme-funding/exact";
import type { StructuredProgrammePayload } from "@/types/product-programme-operations";

export const LAP_PUBLIC_DISCOVERY = publicDiscoveryRangeFromProductMaster("LAP");
/** Approved LAP tenure ceilings. A lower published programme tenure still applies. */
export const LAP_PROPERTY_MAX_TENURE_MONTHS = { residential: 180, commercial: 120 } as const;
export const LAP_PUBLIC_EMPLOYMENT = ["self-employed-professional", "self-employed-business"] as const;
export const LAP_ROI_CATEGORY_LIMITS = { categoryAAtMost: "9", categoryBAtMost: "11" } as const;

export type LapTransaction = "fresh" | "balance_transfer" | "balance_transfer_top_up";
export type LapOutcome = FoundationOutcome | "outside_public_discovery_range";

export type LapCollateralAssessment = {
  transaction: LapTransaction | null;
  propertyValue: string | null;
  publishedLtvPercent: string | null;
  collateralCeiling: string | null;
  outstandingPrincipal: string | null;
  requestedAdditionalFunding: string | null;
  requestedTotalFunding: string | null;
  collateralSupportedFunding: string | null;
  additionalFundingCapacity: string | null;
  collateralCoversOutstanding: boolean | null;
  financialAssessment: "pending_inputs" | "pending_methodology";
  tentativeEligibleOffer: null;
};

export type LapAssessment = {
  scoped: true;
  programmeId: string;
  productCode: "LAP";
  outcome: LapOutcome;
  policies: PolicyEvaluation[];
  pendingFacts: string[];
  collateral: LapCollateralAssessment;
  funding: FundingAssessment;
  publishedMinRoi: string | null;
  roiCategory: LenderRoiCategory | null;
  cibilAllowance: CibilCategoryAllowance;
  categoryGate: "included" | "excluded" | "unverified";
  firstTimeBorrower: boolean;
  scoreWeights: ReturnType<typeof lapScoreWeights>;
  matchPercent: string | null;
  commercialScore: CommercialScore;
  consumed: {
    businessConstitution: FoundationCustomerFacts["legalConstitution"]["state"];
    natureOfBusiness: FoundationCustomerFacts["natureOfBusiness"]["state"];
    businessVintageMonths: FoundationCustomerFacts["businessVintageMonths"]["state"];
    annualTurnover: FoundationCustomerFacts["annualTurnover"]["state"];
    propertyCategory: FoundationCustomerFacts["propertyCategory"]["state"];
    propertyOccupancy: FoundationCustomerFacts["propertyOccupancy"]["state"];
    propertyCity: FoundationCustomerFacts["geographyCity"]["state"];
    existingMortgage: FoundationCustomerFacts["existingMortgage"]["state"];
    existingLender: FoundationCustomerFacts["existingLender"]["state"];
    repaymentHistory: FoundationCustomerFacts["repaymentHistory"]["state"];
  };
};

export type LapScopeRefusal = {
  scoped: false;
  productCode: string;
  reason: "OUTSIDE_PUBLIC_BORROWER_SCOPE" | "HOME_LOAN_ENGINE_AUTHORITY" | "PRODUCT_NOT_IN_FOUNDATION";
};

function token(value: string): string {
  return value.trim().toLowerCase().replaceAll("-", "_");
}

function policy(id: string, verdict: PolicyEvaluation["verdict"], reason: string | null = null): PolicyEvaluation {
  return { id, verdict, reason };
}

function lapPropertyTenureCap(facts: FoundationCustomerFacts): number | null {
  if (facts.propertyCategory.state !== "known" || !facts.propertyCategory.value) return null;
  const category = token(facts.propertyCategory.value);
  return category === "commercial"
    ? LAP_PROPERTY_MAX_TENURE_MONTHS.commercial
    : category === "residential"
      ? LAP_PROPERTY_MAX_TENURE_MONTHS.residential
      : null;
}

/** Published programme tenure limited by the approved ceiling for the property category. */
export function lapApplicableTenureMonths(programme: StructuredProgrammePayload, facts: FoundationCustomerFacts): number | null {
  const productCap = lapPropertyTenureCap(facts);
  if (productCap == null || programme.maxTenureMonths == null || programme.maxTenureMonths <= 0) return null;
  return Math.min(programme.maxTenureMonths, productCap);
}

function lapTenurePolicy(programme: StructuredProgrammePayload, facts: FoundationCustomerFacts): PolicyEvaluation {
  if (facts.propertyCategory.state === "missing") return policy("tenure", "missing", "propertyCategory");
  if (facts.propertyCategory.state !== "known" || !facts.propertyCategory.value) {
    return policy("tenure", "explicitly_unknown", "propertyCategory");
  }
  if (lapPropertyTenureCap(facts) == null) return policy("tenure", "invalid", "UNKNOWN_PROPERTY_CATEGORY");
  const applicable = lapApplicableTenureMonths(programme, facts);
  if (applicable == null) {
    return policy("tenure", "invalid", "MISSING_PUBLISHED_TENURE");
  }
  if (programme.minTenureMonths != null && programme.minTenureMonths > applicable) {
    return policy("tenure", "fail", "TENURE_BELOW_MINIMUM");
  }
  return policy("tenure", "pass", `APPLICABLE_MAX_${applicable}`);
}

function transactionOf(facts: FoundationCustomerFacts): LapTransaction | null {
  if (facts.transactionType.state !== "known" || facts.transactionType.value == null) return null;
  const value = token(facts.transactionType.value);
  if (value === "fresh") return "fresh";
  if (value === "balance_transfer") return "balance_transfer";
  if (value === "balance_transfer_top_up" || value === "bt_top_up") return "balance_transfer_top_up";
  return null;
}

function knownAmount(fact: FoundationCustomerFacts["requestedAmount"]): string | null {
  return fact.state === "known" ? fact.value : null;
}

function rollup(policies: PolicyEvaluation[]): { outcome: FoundationOutcome; pendingFacts: string[] } {
  const pendingFacts = policies
    .filter((row) => row.verdict === "missing" || row.verdict === "explicitly_unknown")
    .map((row) => row.reason ?? row.id);
  if (policies.some((row) => row.verdict === "invalid")) return { outcome: "configuration_invalid", pendingFacts };
  if (policies.some((row) => row.verdict === "fail" || row.verdict === "explicitly_unknown")) {
    return { outcome: "failed_mandatory", pendingFacts };
  }
  const preliminaryReasons = new Set(["income", "propertyValue", "ltv", "dbr", "FINANCIAL_ASSESSMENT_PENDING", "outstanding", "additionalFunding"]);
  const missingEligibility = policies.some((row) => row.verdict === "missing" && !preliminaryReasons.has(row.reason ?? ""));
  if (missingEligibility || policies.some((row) => row.id === "programmeMinimum" && row.verdict === "missing")) {
    return { outcome: "unverified_mandatory", pendingFacts };
  }
  if (policies.some((row) => row.verdict === "missing")) return { outcome: "preliminary", pendingFacts };
  return { outcome: "fully_assessed_eligible", pendingFacts };
}

function blankCollateral(transaction: LapTransaction | null, programme: StructuredProgrammePayload): LapCollateralAssessment {
  return {
    transaction,
    propertyValue: null,
    publishedLtvPercent: programme.maxLtvExact,
    collateralCeiling: null,
    outstandingPrincipal: null,
    requestedAdditionalFunding: null,
    requestedTotalFunding: null,
    collateralSupportedFunding: null,
    additionalFundingCapacity: null,
    collateralCoversOutstanding: null,
    financialAssessment: "pending_inputs",
    tentativeEligibleOffer: null,
  };
}

function blankFunding(programme: StructuredProgrammePayload, requested: string | null): FundingAssessment {
  const exceeds = Boolean(requested && programme.maxLoanAmountExact && compareMoney(requested, programme.maxLoanAmountExact) === 1);
  return {
    discoveryRange: { ...LAP_PUBLIC_DISCOVERY },
    requestedAmount: requested,
    programmeMinimum: programme.minLoanAmountExact,
    programmeMaximum: programme.maxLoanAmountExact,
    tentativeEligibleOffer: null,
    fundingShortfall: requested && programme.maxLoanAmountExact && exceeds ? subtractMoney(requested, programme.maxLoanAmountExact) : null,
    requestedExceedsProgrammeMaximum: exceeds,
    excludedByProgrammeMaximum: false,
    lowerOfferPermissible: exceeds,
  };
}

function financialStatus(facts: FoundationCustomerFacts): LapCollateralAssessment["financialAssessment"] {
  const captured = facts.annualTurnover.state === "known"
    && facts.businessVintageMonths.state === "known"
    && facts.legalConstitution.state === "known"
    && facts.natureOfBusiness.state === "known";
  return captured ? "pending_methodology" : "pending_inputs";
}

function outsideDiscovery(amount: string | null): boolean {
  if (!amount) return false;
  return compareMoney(amount, LAP_PUBLIC_DISCOVERY.min) === -1 || compareMoney(amount, LAP_PUBLIC_DISCOVERY.max) === 1;
}

type LapScoreContext = {
  rows?: readonly RoiCategoryConfigurationRow[];
  scoringRows?: readonly CommercialScoringConfigurationRow[];
  band?: PublicCibilAnswer | null;
};

export function assessLap(input: {
  programme: StructuredProgrammePayload;
  facts: FoundationCustomerFacts;
  firstTimeBorrower?: boolean;
  roiRows?: readonly RoiCategoryConfigurationRow[];
  scoringRows?: readonly CommercialScoringConfigurationRow[];
  cibilBand?: PublicCibilAnswer | null;
}): LapAssessment | LapScopeRefusal {
  const productCode = canonicalPolicyProductCode(input.programme.productCode);
  if (isHomeLoanPolicyProduct(productCode)) return { scoped: false, productCode, reason: "HOME_LOAN_ENGINE_AUTHORITY" };
  if (productCode !== "LAP") return { scoped: false, productCode, reason: "PRODUCT_NOT_IN_FOUNDATION" };

  const facts = input.facts;
  const employment = facts.employmentType.state === "known" ? token(facts.employmentType.value ?? "") : null;
  if (employment && !LAP_PUBLIC_EMPLOYMENT.some((id) => token(id) === employment)) {
    return { scoped: false, productCode, reason: "OUTSIDE_PUBLIC_BORROWER_SCOPE" };
  }

  const transaction = transactionOf(facts);
  const firstTimeBorrower = input.firstTimeBorrower === true && facts.repaymentHistory.state === "not_applicable";
  const cibilAvailable = facts.cibilScore.state === "known" && facts.cibilScore.value != null;
  const discoveryAmount = discoverySubject(transaction, facts);
  if (outsideDiscovery(discoveryAmount)) {
    return assemble(input.programme, facts, transaction, firstTimeBorrower, cibilAvailable, [], blankCollateral(transaction, input.programme), discoveryAmount, "outside_public_discovery_range", { rows: input.roiRows, scoringRows: input.scoringRows, band: input.cibilBand });
  }

  const base = evaluateFoundationProgramme({
    programme: input.programme,
    facts,
    discoveryRange: { ...LAP_PUBLIC_DISCOVERY },
  });
  if (!base.scoped) return base;
  const policies = base.policies.map((row) => ({ ...row }));
  policies.push(lapTenurePolicy(input.programme, facts));
  return completeCollateral(input.programme, facts, transaction, policies, firstTimeBorrower, cibilAvailable, { rows: input.roiRows, scoringRows: input.scoringRows, band: input.cibilBand });
}

function discoverySubject(transaction: LapTransaction | null, facts: FoundationCustomerFacts): string | null {
  if (transaction === "balance_transfer") return knownAmount(facts.outstandingPrincipal);
  if (transaction === "balance_transfer_top_up") {
    const outstanding = knownAmount(facts.outstandingPrincipal);
    const additional = knownAmount(facts.requestedAdditionalFunding);
    if (!outstanding || !additional) return knownAmount(facts.requestedAmount);
    return addMoney(outstanding, additional);
  }
  return knownAmount(facts.requestedAmount);
}

function completeCollateral(
  programme: StructuredProgrammePayload,
  facts: FoundationCustomerFacts,
  transaction: LapTransaction | null,
  policies: PolicyEvaluation[],
  firstTimeBorrower: boolean,
  cibilAvailable: boolean,
  scoreContext: LapScoreContext = {},
): LapAssessment {
  const finishCollateral = (
    nextPolicies: PolicyEvaluation[],
    nextCollateral: LapCollateralAssessment,
    requested: string | null,
    outcome?: LapOutcome,
  ) => assemble(programme, facts, transaction, firstTimeBorrower, cibilAvailable, nextPolicies, nextCollateral, requested, outcome, scoreContext);
  const collateral = blankCollateral(transaction, programme);
  collateral.financialAssessment = financialStatus(facts);
  const ltv = policies.find((row) => row.id === "ltv");
  if (!transaction) {
    policies.push(policy("transactionType", facts.transactionType.state === "missing" ? "missing" : "invalid", facts.transactionType.state === "missing" ? "transaction" : "UNKNOWN_TRANSACTION"));
  }
  if (!ltv || ltv.verdict === "invalid") {
    return finishCollateral(policies, collateral, discoverySubject(transaction, facts));
  }
  const propertyValue = knownAmount(facts.propertyValue);
  collateral.propertyValue = propertyValue;
  if (!propertyValue || !programme.maxLtvExact) {
    return finishCollateral(policies, collateral, discoverySubject(transaction, facts));
  }

  const ceiling = applyPercentToMoney(propertyValue, programme.maxLtvExact);
  collateral.collateralCeiling = ceiling;
  if (!ceiling || !programme.maxLoanAmountExact || !programme.minLoanAmountExact) {
    policies.push(policy("publishedLtv", "invalid", "INCOMPLETE_LTV_TERMS"));
    return finishCollateral(policies, collateral, discoverySubject(transaction, facts));
  }
  ltv.verdict = "pass";
  ltv.reason = "COLLATERAL_CEILING";
  policies.push(policy("financialAssessment", "missing", "FINANCIAL_ASSESSMENT_PENDING"));

  const cap = minKnownMoney([ceiling, programme.maxLoanAmountExact]);
  if (!cap) {
    policies.push(policy("publishedLtv", "invalid", "INCOMPLETE_LTV_TERMS"));
    return finishCollateral(policies, collateral, null);
  }

  if (transaction === "fresh") {
    const requested = knownAmount(facts.requestedAmount);
    collateral.requestedTotalFunding = requested;
    if (!requested) return finishCollateral(policies, collateral, null);
    const supported = minKnownMoney([requested, cap]);
    if (!supported || compareMoney(supported, programme.minLoanAmountExact) === -1) {
      policies.push(policy("offerMinimum", "fail", "OFFER_BELOW_PROGRAMME_MINIMUM"));
      return finishCollateral(policies, collateral, requested);
    }
    collateral.collateralSupportedFunding = supported;
    return finishCollateral(policies, collateral, requested);
  }

  const outstanding = knownAmount(facts.outstandingPrincipal);
  collateral.outstandingPrincipal = outstanding;
  if (!outstanding) {
    policies.push(policy("outstandingPrincipal", "missing", "outstanding"));
    return finishCollateral(policies, collateral, null);
  }
  if (compareMoney(cap, outstanding) === -1) {
    collateral.collateralCoversOutstanding = false;
    policies.push(policy("takeover", "fail", "INSUFFICIENT_TAKEOVER_FUNDING"));
    return finishCollateral(policies, collateral, outstanding);
  }

  if (transaction === "balance_transfer") {
    collateral.requestedTotalFunding = outstanding;
    collateral.collateralSupportedFunding = outstanding;
    collateral.additionalFundingCapacity = "0.00";
    collateral.collateralCoversOutstanding = true;
    if (compareMoney(outstanding, programme.minLoanAmountExact) === -1) {
      policies.push(policy("offerMinimum", "fail", "OFFER_BELOW_PROGRAMME_MINIMUM"));
    }
    return finishCollateral(policies, collateral, outstanding);
  }

  const additional = knownAmount(facts.requestedAdditionalFunding);
  collateral.requestedAdditionalFunding = additional;
  if (!additional) {
    policies.push(policy("requestedAdditionalFunding", "missing", "additionalFunding"));
    collateral.collateralCoversOutstanding = true;
    return finishCollateral(policies, collateral, outstanding);
  }
  const requestedTotal = addMoney(outstanding, additional);
  collateral.requestedTotalFunding = requestedTotal;
  if (!requestedTotal) {
    policies.push(policy("requestedAdditionalFunding", "invalid", "ADDITIONAL_FUNDING_UNREADABLE"));
    return finishCollateral(policies, collateral, outstanding);
  }
  const permitted = minKnownMoney([requestedTotal, cap]);
  if (!permitted || compareMoney(permitted, outstanding) === -1) {
    collateral.collateralCoversOutstanding = false;
    policies.push(policy("takeover", "fail", "INSUFFICIENT_TAKEOVER_FUNDING"));
    return finishCollateral(policies, collateral, requestedTotal);
  }
  const capacity = subtractMoney(permitted, outstanding);
  collateral.collateralSupportedFunding = permitted;
  collateral.additionalFundingCapacity = capacity;
  collateral.collateralCoversOutstanding = true;
  if (compareMoney(permitted, programme.minLoanAmountExact) === -1) {
    policies.push(policy("offerMinimum", "fail", "OFFER_BELOW_PROGRAMME_MINIMUM"));
  }
  return finishCollateral(policies, collateral, requestedTotal);
}

function assemble(
  programme: StructuredProgrammePayload,
  facts: FoundationCustomerFacts,
  transaction: LapTransaction | null,
  firstTimeBorrower: boolean,
  cibilAvailable: boolean,
  policies: PolicyEvaluation[],
  collateral: LapCollateralAssessment,
  requested: string | null,
  outcome?: LapOutcome,
  scoreContext: LapScoreContext = {},
): LapAssessment {
  const scoring = resolveEffectiveCommercialScoring({
    rows: scoreContext.scoringRows ?? [],
    productCode: "LAP",
    securityProfile: "secured",
  });
  const contract = scoring.status === "effective" ? scoring.contract : null;
  const incomeKnown = facts.monthlyIncome.state === "known";
  const hasFinancialPolicy = Boolean(programme.maxDbrExact || programme.minIncomeExact);
  const financial = collateral.financialAssessment === "pending_inputs"
    ? { status: "pending" as const, reason: "FINANCIAL_INPUTS_PENDING" }
    : !hasFinancialPolicy
      ? { status: "pending" as const, reason: "FINANCIAL_MINIMUM_NOT_CONFIGURED" }
      : weakestFinancialMark([
        programme.maxDbrExact
          ? dbrCapacity({
            netIncome: incomeKnown ? facts.monthlyIncome.value : null,
            existingObligations: facts.existingMonthlyObligations.state === "known" ? facts.existingMonthlyObligations.value : null,
            permittedDbr: programme.maxDbrExact,
            security: "secured",
            incomeKind: "assessed_business",
            contract,
          })
          : { status: "not_applicable" },
        programme.minIncomeExact
          ? evaluateNamedFinancialCriterion({
            id: "minimum_income",
            actual: incomeKnown ? facts.monthlyIncome.value : null,
            required: programme.minIncomeExact,
            security: "secured",
            kind: "assessed_business",
          }, contract)
          : { status: "not_applicable" },
      ]);
  const sourcePolicies = (policies.length > 0 ? policies : evaluatePolicies(programme, facts)).flatMap((row) => {
    if (row.reason !== "FINANCIAL_ASSESSMENT_PENDING") return [row];
    if (financial.status === "scored") return [];
    if (financial.status === "fails_mandatory") return [{ ...row, verdict: "fail" as const, reason: financial.reason }];
    return [row];
  });
  const rolled = rollup(sourcePolicies);
  const authority = resolveRoiAuthority({
    rows: scoreContext.rows ?? [],
    productCode: "LAP",
    securityProfile: "secured",
    preparationLimits: LAP_ROI_CATEGORY_LIMITS,
  });
  const roiCategory = authority.status === "fail_closed" ? null : categoryFromMinimumRoi(programme.minRoiExact, authority.limits);
  let resolvedOutcome = outcome ?? rolled.outcome;
  if ((authority.status === "fail_closed" || (hasFinancialPolicy && scoring.status !== "effective")) && resolvedOutcome === "fully_assessed_eligible") {
    resolvedOutcome = "configuration_invalid";
  }
  const weightContract = contract ?? approvedCommercialScoringContract("LAP", "secured")!;
  const score = authority.status === "fail_closed"
    ? { status: "invalid" as const, reason: "ROI_CONFIGURATION_NOT_EFFECTIVE" }
    : !hasFinancialPolicy && financial.status === "pending"
      ? composeCommercialScore([
        roiCategoryMarks(roiCategory, contract),
        permissibleLtvMarks(programme.maxLtvExact, contract),
        financial,
        cibilMarks({
          firstTimeBorrower,
          exactScore: facts.cibilScore.state === "known" ? facts.cibilScore.value : null,
          band: scoreContext.band ?? null,
          state: facts.cibilScore.state,
          contract,
        }),
        standardConductMarks({
          firstTimeBorrower,
          repaymentState: facts.repaymentHistory.state,
          repaymentValue: facts.repaymentHistory.state === "known" ? facts.repaymentHistory.value : null,
          delayedState: facts.delayedEmiCount.state,
          delayedValue: facts.delayedEmiCount.state === "known" ? facts.delayedEmiCount.value : null,
          contract,
        }),
      ])
    : scoring.status !== "effective"
      ? { status: "invalid" as const, reason: "SCORING_CONFIGURATION_NOT_EFFECTIVE" }
      : composeCommercialScore([
        roiCategoryMarks(roiCategory, contract),
        permissibleLtvMarks(programme.maxLtvExact, contract),
        financial,
        cibilMarks({
          firstTimeBorrower,
          exactScore: facts.cibilScore.state === "known" ? facts.cibilScore.value : null,
          band: scoreContext.band ?? null,
          state: facts.cibilScore.state,
          contract,
        }),
        standardConductMarks({
          firstTimeBorrower,
          repaymentState: facts.repaymentHistory.state,
          repaymentValue: facts.repaymentHistory.state === "known" ? facts.repaymentHistory.value : null,
          delayedState: facts.delayedEmiCount.state,
          delayedValue: facts.delayedEmiCount.state === "known" ? facts.delayedEmiCount.value : null,
          contract,
        }),
      ]);
  const cibilAllowance = cibilCategoryAllowance(facts.cibilScore);
  return {
    scoped: true,
    programmeId: programme.code,
    productCode: "LAP",
    outcome: resolvedOutcome,
    policies: sourcePolicies,
    pendingFacts: rolled.pendingFacts,
    collateral: { ...collateral, transaction, tentativeEligibleOffer: null },
    funding: blankFunding(programme, requested),
    publishedMinRoi: programme.minRoiExact,
    roiCategory,
    cibilAllowance,
    categoryGate: categoryGateAllows(roiCategory, cibilAllowance),
    firstTimeBorrower,
    scoreWeights: lapScoreWeights({ firstTimeBorrower, cibilAvailable, contract: weightContract }),
    matchPercent: resolvedOutcome === "fully_assessed_eligible" ? matchPercentOrNull(score) : null,
    commercialScore: score,
    consumed: {
      businessConstitution: facts.legalConstitution.state,
      natureOfBusiness: facts.natureOfBusiness.state,
      businessVintageMonths: facts.businessVintageMonths.state,
      annualTurnover: facts.annualTurnover.state,
      propertyCategory: facts.propertyCategory.state,
      propertyOccupancy: facts.propertyOccupancy.state,
      propertyCity: facts.geographyCity.state,
      existingMortgage: facts.existingMortgage.state,
      existingLender: facts.existingLender.state,
      repaymentHistory: facts.repaymentHistory.state,
    },
  };
}

function evaluatePolicies(programme: StructuredProgrammePayload, facts: FoundationCustomerFacts): PolicyEvaluation[] {
  const assessed = evaluateFoundationProgramme({
    programme,
    facts,
    discoveryRange: { ...LAP_PUBLIC_DISCOVERY },
  });
  return assessed.scoped ? assessed.policies.map((row) => ({ ...row })) : [];
}

export function projectLapRecommendations(
  rows: readonly { assessment: LapAssessment | LapScopeRefusal; lenderName: string }[],
): Array<CustomerRecommendationIdentity & { collateralCeiling: string | null }> {
  const visible: Array<CustomerRecommendationIdentity & { collateralCeiling: string | null }> = [];
  for (const row of rows) {
    if (!row.assessment.scoped) continue;
    if (row.assessment.outcome !== "preliminary") continue;
    if (row.assessment.categoryGate !== "included") continue;
    visible.push({
      programmeId: row.assessment.programmeId,
      lenderName: row.lenderName,
      minRoiExact: row.assessment.publishedMinRoi,
      assessmentState: "preliminary",
      tentativeEligibleOffer: null,
      collateralCeiling: row.assessment.collateral.collateralCeiling,
    });
  }
  return orderCustomerRecommendations(visible);
}
