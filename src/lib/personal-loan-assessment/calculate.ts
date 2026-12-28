import { orderCustomerRecommendations, type CustomerRecommendationIdentity } from "@/lib/customer-recommendation-order/order";
import { publicDiscoveryRangeFromProductMaster } from "@/constants/enterprise-product-master/requested-amount-limits";
import {
  categoryGateAllows,
  cibilCategoryAllowance,
  type CibilCategoryAllowance,
  type LenderRoiCategory,
} from "@/lib/lender-category-gate/category";
import {
  evaluateFoundationProgramme,
  type FoundationOutcome,
  type FoundationProgrammeAssessment,
  type PolicyEvaluation,
} from "@/lib/lender-policy-evaluation/evaluate";
import type { FoundationCustomerFacts } from "@/lib/lender-policy-evaluation/facts";
import { compareMoney, type FundingAssessment } from "@/lib/lender-policy-evaluation/funding";
import { canonicalPolicyProductCode, isHomeLoanPolicyProduct } from "@/lib/lender-policy-evaluation/products";
import {
  applyPercentToMoney,
  minKnownMoney,
  moneyPaise,
  subtractMoney,
} from "@/lib/published-programme-funding/exact";
import { principalFromMonthlyEmi } from "@/lib/published-programme-funding/reducing-balance";
import { personalLoanScoreWeights } from "@/lib/personal-loan-assessment/scoring";
import { matchPercentOrNull } from "@/lib/commercial-intelligence/compose";
import { resolvePersonalLoanRoi, resolvePersonalLoanScoring, scorePersonalLoan } from "@/lib/personal-loan-assessment/commercial-score";
import { approvedCommercialScoringContract, type CommercialScoringConfigurationRow } from "@/lib/commercial-intelligence/scoring-configuration";
import type { RoiCategoryConfigurationRow } from "@/lib/lender-category-gate/roi-category-configuration";
import type { PublicCibilAnswer } from "@/lib/governed-customer-questionnaire/cibil-band";
import type { StructuredProgrammePayload } from "@/types/product-programme-operations";

export const PERSONAL_LOAN_PUBLIC_DISCOVERY = publicDiscoveryRangeFromProductMaster("PERSONAL_LOAN");
export const PERSONAL_LOAN_PUBLIC_EMPLOYMENT = "salaried" as const;
export const PERSONAL_LOAN_ROI_CATEGORY_LIMITS = { categoryAAtMost: "13", categoryBAtMost: "18" } as const;

export type PersonalLoanOutcome = FoundationOutcome | "outside_public_discovery_range";

export type PersonalLoanFinancials = {
  netMonthlySalary: string | null;
  existingMonthlyObligations: string | null;
  dbrLimitPercent: string | null;
  dbrAllowance: string | null;
  availableMonthlyEmi: string | null;
  publishedRoiPercent: string | null;
  appliedTenureMonths: number | null;
  maturityLimited: boolean;
  incomeSupportedFunding: string | null;
};

export type PersonalLoanAssessment = {
  scoped: true;
  programmeId: string;
  productCode: "PERSONAL_LOAN";
  outcome: PersonalLoanOutcome;
  policies: PolicyEvaluation[];
  pendingFacts: string[];
  financial: PersonalLoanFinancials;
  funding: FundingAssessment;
  publishedMinRoi: string | null;
  roiCategory: LenderRoiCategory | null;
  cibilAllowance: CibilCategoryAllowance;
  categoryGate: "included" | "excluded" | "unverified";
  firstTimeBorrower: boolean;
  scoreWeights: ReturnType<typeof personalLoanScoreWeights>;
  matchPercent: string | null;
  consumed: {
    organisationClassification: FoundationCustomerFacts["organisationClassification"]["state"];
    totalWorkExperienceMonths: FoundationCustomerFacts["totalWorkExperienceMonths"]["state"];
    currentOrganisationExperienceMonths: FoundationCustomerFacts["currentOrganisationExperienceMonths"]["state"];
    residenceClassification: FoundationCustomerFacts["residenceClassification"]["state"];
    city: FoundationCustomerFacts["geographyCity"]["state"];
    repaymentHistory: FoundationCustomerFacts["repaymentHistory"]["state"];
  };
};

export type PersonalLoanScopeRefusal = {
  scoped: false;
  productCode: string;
  reason: "OUTSIDE_PUBLIC_BORROWER_SCOPE" | "HOME_LOAN_ENGINE_AUTHORITY" | "PRODUCT_NOT_IN_FOUNDATION";
};

function token(value: string): string {
  return value.trim().toLowerCase();
}

function policy(id: string, verdict: PolicyEvaluation["verdict"], reason: string | null = null): PolicyEvaluation {
  return { id, verdict, reason };
}

function emptyFinancial(programme: StructuredProgrammePayload): PersonalLoanFinancials {
  return {
    netMonthlySalary: null,
    existingMonthlyObligations: null,
    dbrLimitPercent: programme.maxDbrExact,
    availableMonthlyEmi: null,
    dbrAllowance: null,
    publishedRoiPercent: programme.minRoiExact,
    appliedTenureMonths: null,
    maturityLimited: false,
    incomeSupportedFunding: null,
  };
}

function rollup(policies: PolicyEvaluation[]): { outcome: FoundationOutcome; pendingFacts: string[] } {
  const pendingFacts = policies
    .filter((row) => row.verdict === "missing" || row.verdict === "explicitly_unknown")
    .map((row) => row.reason ?? row.id);
  if (policies.some((row) => row.verdict === "invalid")) return { outcome: "configuration_invalid", pendingFacts };
  if (policies.some((row) => row.verdict === "fail" || row.verdict === "explicitly_unknown")) {
    return { outcome: "failed_mandatory", pendingFacts };
  }
  const missingEligibility = policies.some(
    (row) => row.verdict === "missing" && !["income", "propertyValue", "ltv", "dbr"].includes(row.reason ?? ""),
  );
  if (missingEligibility || policies.some((row) => row.id === "programmeMinimum" && row.verdict === "missing")) {
    return { outcome: "unverified_mandatory", pendingFacts };
  }
  if (policies.some((row) => row.verdict === "missing")) return { outcome: "preliminary", pendingFacts };
  return { outcome: "fully_assessed_eligible", pendingFacts };
}

function blankFunding(programme: StructuredProgrammePayload, requested: string | null): FundingAssessment {
  const exceeds = compareMoney(requested ?? "", programme.maxLoanAmountExact ?? "") === 1;
  return {
    discoveryRange: { ...PERSONAL_LOAN_PUBLIC_DISCOVERY },
    requestedAmount: requested,
    programmeMinimum: programme.minLoanAmountExact,
    programmeMaximum: programme.maxLoanAmountExact,
    tentativeEligibleOffer: null,
    fundingShortfall: null,
    requestedExceedsProgrammeMaximum: Boolean(requested && programme.maxLoanAmountExact && exceeds),
    excludedByProgrammeMaximum: false,
    lowerOfferPermissible: Boolean(requested && programme.maxLoanAmountExact && exceeds),
  };
}

function withOffer(funding: FundingAssessment, requested: string | null, offer: string | null): FundingAssessment {
  const gap = requested && offer && compareMoney(requested, offer) === 1 ? subtractMoney(requested, offer) : null;
  return { ...funding, tentativeEligibleOffer: offer, fundingShortfall: gap };
}

function maturityTenure(programme: StructuredProgrammePayload, facts: FoundationCustomerFacts): {
  months: number | null;
  limited: boolean;
  failed: boolean;
  invalid: boolean;
} {
  if (programme.maxTenureMonths == null || programme.maxTenureMonths <= 0) {
    return { months: null, limited: false, failed: false, invalid: true };
  }
  let months = programme.maxTenureMonths;
  let limited = false;
  if (programme.maxAge != null && facts.ageYears.state === "known" && facts.ageYears.value != null) {
    const room = (programme.maxAge - facts.ageYears.value) * 12;
    limited = true;
    if (room < months) months = room;
  }
  if (months <= 0) return { months: 0, limited, failed: true, invalid: false };
  if (programme.minTenureMonths != null && months < programme.minTenureMonths) {
    return { months, limited, failed: true, invalid: false };
  }
  return { months, limited, failed: false, invalid: false };
}

function consumed(facts: FoundationCustomerFacts): PersonalLoanAssessment["consumed"] {
  return {
    organisationClassification: facts.organisationClassification.state,
    totalWorkExperienceMonths: facts.totalWorkExperienceMonths.state,
    currentOrganisationExperienceMonths: facts.currentOrganisationExperienceMonths.state,
    residenceClassification: facts.residenceClassification.state,
    city: facts.geographyCity.state,
    repaymentHistory: facts.repaymentHistory.state,
  };
}

function finish(
  programme: StructuredProgrammePayload,
  facts: FoundationCustomerFacts,
  firstTimeBorrower: boolean,
  cibilAvailable: boolean,
  policies: PolicyEvaluation[],
  financial: PersonalLoanFinancials,
  funding: FundingAssessment,
  outcome?: PersonalLoanOutcome,
  rows: readonly RoiCategoryConfigurationRow[] = [],
  band: PublicCibilAnswer | null = null,
  scoringRows: readonly CommercialScoringConfigurationRow[] = [],
): PersonalLoanAssessment {
  const rolled = rollup(policies);
  const roi = resolvePersonalLoanRoi({ programme, rows });
  const scoring = resolvePersonalLoanScoring(scoringRows);
  const weightContract = scoring.status === "effective"
    ? scoring.contract
    : approvedCommercialScoringContract("PERSONAL_LOAN", "unsecured")!;
  const score = scorePersonalLoan({ programme, facts, firstTimeBorrower, band, rows, scoringRows });
  let resolvedOutcome = outcome ?? rolled.outcome;
  if (roi.authority.status === "fail_closed" || scoring.status !== "effective") resolvedOutcome = "configuration_invalid";
  if (score.status === "fails_mandatory" && resolvedOutcome === "fully_assessed_eligible") resolvedOutcome = "failed_mandatory";
  const cibilAllowance = cibilCategoryAllowance(facts.cibilScore);
  const categoryGate = categoryGateAllows(roi.category, cibilAllowance);
  return {
    scoped: true,
    programmeId: programme.code,
    productCode: "PERSONAL_LOAN",
    outcome: resolvedOutcome,
    policies,
    pendingFacts: rolled.pendingFacts,
    financial,
    funding,
    publishedMinRoi: programme.minRoiExact,
    roiCategory: roi.category,
    cibilAllowance,
    categoryGate,
    firstTimeBorrower,
    scoreWeights: personalLoanScoreWeights({ firstTimeBorrower, cibilAvailable, contract: weightContract }),
    matchPercent: resolvedOutcome === "fully_assessed_eligible" ? matchPercentOrNull(score) : null,
    consumed: consumed(facts),
  };
}

export function assessPersonalLoan(input: {
  programme: StructuredProgrammePayload;
  facts: FoundationCustomerFacts;
  firstTimeBorrower?: boolean;
  roiRows?: readonly RoiCategoryConfigurationRow[];
  scoringRows?: readonly CommercialScoringConfigurationRow[];
  cibilBand?: PublicCibilAnswer | null;
}): PersonalLoanAssessment | PersonalLoanScopeRefusal {
  const productCode = canonicalPolicyProductCode(input.programme.productCode);
  if (isHomeLoanPolicyProduct(productCode)) return { scoped: false, productCode, reason: "HOME_LOAN_ENGINE_AUTHORITY" };
  if (productCode !== "PERSONAL_LOAN") return { scoped: false, productCode, reason: "PRODUCT_NOT_IN_FOUNDATION" };

  const facts = input.facts;
  const employment = facts.employmentType.state === "known" ? facts.employmentType.value : null;
  if (employment && token(employment) !== PERSONAL_LOAN_PUBLIC_EMPLOYMENT) {
    return { scoped: false, productCode, reason: "OUTSIDE_PUBLIC_BORROWER_SCOPE" };
  }

  const requested = facts.requestedAmount.state === "known" ? facts.requestedAmount.value : null;
  const firstTimeBorrower = input.firstTimeBorrower === true && facts.repaymentHistory.state === "not_applicable";
  const cibilAvailable = facts.cibilScore.state === "known" && facts.cibilScore.value != null;
  if (requested && (compareMoney(requested, PERSONAL_LOAN_PUBLIC_DISCOVERY.min) === -1 || compareMoney(requested, PERSONAL_LOAN_PUBLIC_DISCOVERY.max) === 1)) {
    const base = evaluateFoundationProgramme({
      programme: input.programme,
      facts,
      discoveryRange: { ...PERSONAL_LOAN_PUBLIC_DISCOVERY },
    });
    const policies = base.scoped ? base.policies : [];
    return finish(
      input.programme,
      facts,
      firstTimeBorrower,
      cibilAvailable,
      policies,
      emptyFinancial(input.programme),
      blankFunding(input.programme, requested),
      "outside_public_discovery_range",
      input.roiRows,
      input.cibilBand,
      input.scoringRows,
    );
  }

  const base = evaluateFoundationProgramme({
    programme: input.programme,
    facts,
    discoveryRange: { ...PERSONAL_LOAN_PUBLIC_DISCOVERY },
  });
  if (!base.scoped) return base;
  return completeFinancialAssessment(input.programme, facts, base, firstTimeBorrower, cibilAvailable, input.roiRows, input.cibilBand, input.scoringRows);
}

function completeFinancialAssessment(
  programme: StructuredProgrammePayload,
  facts: FoundationCustomerFacts,
  base: FoundationProgrammeAssessment,
  firstTimeBorrower: boolean,
  cibilAvailable: boolean,
  rows: readonly RoiCategoryConfigurationRow[] = [],
  band: PublicCibilAnswer | null = null,
  scoringRows: readonly CommercialScoringConfigurationRow[] = [],
): PersonalLoanAssessment {
  const policies = base.policies.map((row) => ({ ...row }));
  const financial = emptyFinancial(programme);
  const requested = facts.requestedAmount.state === "known" ? facts.requestedAmount.value : null;
  const funding = blankFunding(programme, requested);
  const dbr = policies.find((row) => row.id === "dbr");
  if (!dbr || dbr.verdict === "invalid" || dbr.verdict === "explicitly_unknown" || dbr.reason === "income") {
    return finish(programme, facts, firstTimeBorrower, cibilAvailable, policies, financial, funding, undefined, rows, band, scoringRows);
  }

  const salary = facts.monthlyIncome.value;
  const obligations = facts.existingMonthlyObligations.value;
  const dbrLimit = programme.maxDbrExact;
  if (!salary || !obligations || !dbrLimit) {
    return finish(programme, facts, firstTimeBorrower, cibilAvailable, policies, financial, funding, undefined, rows, band, scoringRows);
  }
  financial.netMonthlySalary = salary;
  financial.existingMonthlyObligations = obligations;
  const allowance = applyPercentToMoney(salary, dbrLimit);
  const available = allowance ? subtractMoney(allowance, obligations) : null;
  financial.dbrAllowance = allowance;
  financial.availableMonthlyEmi = available;
  if (!allowance || !available || (moneyPaise(available) ?? -1n) <= 0n) {
    dbr.verdict = "fail";
    dbr.reason = "DBR_ABOVE_POLICY";
    financial.availableMonthlyEmi = null;
    return finish(programme, facts, firstTimeBorrower, cibilAvailable, policies, financial, funding, undefined, rows, band, scoringRows);
  }

  if (programme.minIncomeExact && compareMoney(salary, programme.minIncomeExact) === -1) {
    policies.push(policy("minimumIncome", "fail", "BELOW_PUBLISHED_MINIMUM_INCOME"));
    return finish(programme, facts, firstTimeBorrower, cibilAvailable, policies, financial, funding, undefined, rows, band, scoringRows);
  }
  policies.push(policy("minimumIncome", programme.minIncomeExact ? "pass" : "not_applicable"));

  if (!programme.minRoiExact) {
    policies.push(policy("publishedPricing", "invalid", "MISSING_PUBLISHED_ROI"));
    return finish(programme, facts, firstTimeBorrower, cibilAvailable, policies, financial, funding, undefined, rows, band, scoringRows);
  }
  const tenure = maturityTenure(programme, facts);
  financial.publishedRoiPercent = programme.minRoiExact;
  financial.maturityLimited = tenure.limited;
  financial.appliedTenureMonths = tenure.months;
  if (tenure.invalid) {
    policies.push(policy("publishedPricing", "invalid", "MISSING_PUBLISHED_TENURE"));
    return finish(programme, facts, firstTimeBorrower, cibilAvailable, policies, financial, funding, undefined, rows, band, scoringRows);
  }
  if (tenure.failed || tenure.months == null) {
    policies.push(policy("ageAtMaturity", "fail", "AGE_AT_MATURITY"));
    return finish(programme, facts, firstTimeBorrower, cibilAvailable, policies, financial, funding, undefined, rows, band, scoringRows);
  }
  policies.push(policy("ageAtMaturity", "pass"));

  const incomeSupported = principalFromMonthlyEmi({
    monthlyEmi: available,
    annualRoiPercent: programme.minRoiExact,
    tenureMonths: tenure.months,
  });
  financial.incomeSupportedFunding = incomeSupported;
  if (!incomeSupported || !requested || !programme.maxLoanAmountExact || !programme.minLoanAmountExact) {
    policies.push(policy("publishedPricing", "invalid", "INCOMPLETE_FUNDING_TERMS"));
    return finish(programme, facts, firstTimeBorrower, cibilAvailable, policies, financial, funding, undefined, rows, band, scoringRows);
  }

  const offer = minKnownMoney([requested, incomeSupported, programme.maxLoanAmountExact]);
  if (!offer || compareMoney(offer, programme.minLoanAmountExact) === -1) {
    policies.push(policy("offerMinimum", "fail", "OFFER_BELOW_PROGRAMME_MINIMUM"));
    return finish(programme, facts, firstTimeBorrower, cibilAvailable, policies, financial, funding, undefined, rows, band, scoringRows);
  }
  policies.push(policy("offerMinimum", "pass"));
  dbr.verdict = "pass";
  dbr.reason = null;
  const assessed = finish(
    programme,
    facts,
    firstTimeBorrower,
    cibilAvailable,
    policies,
    financial,
    withOffer(funding, requested, offer),
    undefined,
    rows,
    band,
    scoringRows,
  );
  if (assessed.outcome !== "fully_assessed_eligible") {
    assessed.funding = { ...assessed.funding, tentativeEligibleOffer: null, fundingShortfall: null };
  }
  return assessed;
}

export function projectPersonalLoanRecommendations(
  rows: readonly { assessment: PersonalLoanAssessment | PersonalLoanScopeRefusal; lenderName: string }[],
): CustomerRecommendationIdentity[] {
  const visible: CustomerRecommendationIdentity[] = [];
  for (const row of rows) {
    if (!row.assessment.scoped) continue;
    if (row.assessment.outcome !== "fully_assessed_eligible" && row.assessment.outcome !== "preliminary") continue;
    if (row.assessment.categoryGate !== "included") continue;
    visible.push({
      programmeId: row.assessment.programmeId,
      lenderName: row.lenderName,
      minRoiExact: row.assessment.publishedMinRoi,
      assessmentState: row.assessment.outcome,
      tentativeEligibleOffer:
        row.assessment.outcome === "fully_assessed_eligible" ? row.assessment.funding.tentativeEligibleOffer : null,
    });
  }
  return orderCustomerRecommendations(visible);
}
