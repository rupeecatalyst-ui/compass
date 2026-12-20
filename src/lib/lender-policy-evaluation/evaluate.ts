import { evaluateAdditionalEligibilityFilters } from "@/lib/product-programme-operations/additional-eligibility-filters/evaluate";
import type { AdditionalFilterPredicate } from "@/lib/product-programme-operations/additional-eligibility-filters/types";
import type { StructuredProgrammePayload } from "@/types/product-programme-operations";
import type { FoundationCustomerFacts, GovernedFact } from "@/lib/lender-policy-evaluation/facts";
import { assessFunding, compareMoney, type FundingAssessment } from "@/lib/lender-policy-evaluation/funding";
import { predicateNodes, resolvePredicateConsumer } from "@/lib/lender-policy-evaluation/policy-registry";
import { canonicalPolicyProductCode, isFoundationPolicyProduct, isHomeLoanPolicyProduct, securityPosture } from "@/lib/lender-policy-evaluation/products";
import { applicantStateMatchesProgramme } from "@/lib/product-programme-operations/pan-india-geography";

export const FOUNDATION_OUTCOMES = [
  "fully_assessed_eligible",
  "preliminary",
  "failed_mandatory",
  "unverified_mandatory",
  "configuration_invalid",
] as const;
export type FoundationOutcome = (typeof FOUNDATION_OUTCOMES)[number];

export type PolicyVerdict = "pass" | "fail" | "missing" | "invalid" | "not_applicable" | "explicitly_unknown";

export type PolicyEvaluation = {
  id: string;
  verdict: PolicyVerdict;
  reason: string | null;
};

export type FoundationProgrammeAssessment = {
  scoped: true;
  programmeId: string;
  productCode: string;
  outcome: FoundationOutcome;
  policies: PolicyEvaluation[];
  pendingFacts: string[];
  funding: FundingAssessment;
};

export type FoundationScopeRefusal = {
  scoped: false;
  productCode: string;
  reason: "HOME_LOAN_ENGINE_AUTHORITY" | "PRODUCT_NOT_IN_FOUNDATION";
};

function token(value: string): string {
  return value.trim().toLowerCase();
}

function listed(values: readonly string[], value: string): boolean {
  const needle = token(value);
  return values.some((item) => token(item) === needle);
}

function membership(fact: GovernedFact<string>, allowed: readonly string[]): PolicyVerdict {
  if (allowed.length === 0) return "not_applicable";
  if (fact.state === "missing") return "missing";
  if (fact.state === "not_applicable") return "not_applicable";
  if (fact.state === "explicitly_unknown") return "explicitly_unknown";
  if (fact.value == null) return "invalid";
  return listed(allowed, fact.value) ? "pass" : "fail";
}

function geographyMembership(fact: GovernedFact<string>, allowed: readonly string[]): PolicyVerdict {
  if (allowed.length === 0) return "not_applicable";
  if (fact.state === "missing") return "missing";
  if (fact.state === "not_applicable") return "not_applicable";
  if (fact.state === "explicitly_unknown") return "explicitly_unknown";
  if (fact.value == null) return "invalid";
  return applicantStateMatchesProgramme(fact.value, allowed) ? "pass" : "fail";
}

function numericBand(fact: GovernedFact<number>, min: number | null, max: number | null): PolicyVerdict {
  if (min == null && max == null) return "not_applicable";
  if (fact.state === "missing") return "missing";
  if (fact.state === "not_applicable") return "not_applicable";
  if (fact.state === "explicitly_unknown") return "explicitly_unknown";
  if (fact.value == null || !Number.isFinite(fact.value)) return "invalid";
  if (min != null && fact.value < min) return "fail";
  if (max != null && fact.value > max) return "fail";
  return "pass";
}

function amountVersusMinimum(fact: GovernedFact<string>, minimum: string | null): PolicyVerdict {
  if (!minimum) return "not_applicable";
  if (fact.state === "missing") return "missing";
  if (fact.state === "explicitly_unknown") return "explicitly_unknown";
  if (fact.state === "not_applicable" || fact.value == null) return "invalid";
  const compared = compareMoney(fact.value, minimum);
  if (compared == null) return "invalid";
  return compared < 0 ? "fail" : "pass";
}

function policy(id: string, verdict: PolicyVerdict, reason: string | null = null): PolicyEvaluation {
  return { id, verdict, reason };
}

function factForConstraint(facts: FoundationCustomerFacts, constraintKey: string): GovernedFact<string | number> | null {
  const map: Record<string, GovernedFact<string | number>> = {
    employment: facts.employmentType,
    constitution: facts.legalConstitution,
    residency: facts.residency,
    state: facts.geographyState,
    city: facts.geographyCity,
    age: facts.ageYears,
    cibil: facts.cibilScore,
    income: facts.monthlyIncome,
    propertyCategory: facts.propertyCategory,
    constructionStatus: facts.constructionStatus,
    organisationClassification: facts.organisationClassification,
    totalWorkExperienceMonths: facts.totalWorkExperienceMonths,
    currentOrganisationExperienceMonths: facts.currentOrganisationExperienceMonths,
    repaymentHistory: facts.repaymentHistory,
    natureOfBusiness: facts.natureOfBusiness,
    businessVintageMonths: facts.businessVintageMonths,
    annualTurnover: facts.annualTurnover,
    propertyOccupancy: facts.propertyOccupancy,
    existingMortgage: facts.existingMortgage,
    outstandingPrincipal: facts.outstandingPrincipal,
    existingLender: facts.existingLender,
    requestedAdditionalFunding: facts.requestedAdditionalFunding,
    residenceClassification: facts.residenceClassification,
    delayedEmiCount: facts.delayedEmiCount,
  };
  return map[constraintKey] ?? null;
}

/** Comparison value for a delayed-EMI band. The stored fact remains the option id. */
function delayedEmiComparisonValue(optionId: string): number | null {
  if (optionId === "1" || optionId === "2" || optionId === "3") return Number(optionId);
  if (optionId === "more_than_3") return 4;
  return null;
}

function evaluatePredicate(predicate: AdditionalFilterPredicate, facts: FoundationCustomerFacts): PolicyEvaluation {
  const consumer = resolvePredicateConsumer(predicate);
  if (!consumer.ok) return policy(`filter:${predicate.fieldId}`, "invalid", consumer.code);
  const fact = factForConstraint(facts, consumer.constraintKey);
  if (!fact) return policy(`filter:${predicate.fieldId}`, "invalid", "NO_AUTHORITATIVE_CONSUMER");
  if (fact.state === "missing") return policy(`filter:${predicate.fieldId}`, "missing", consumer.constraintKey);
  if (fact.state === "explicitly_unknown") {
    return policy(`filter:${predicate.fieldId}`, "explicitly_unknown", consumer.constraintKey);
  }
  if (fact.state === "not_applicable") return policy(`filter:${predicate.fieldId}`, "not_applicable", consumer.constraintKey);
  const comparisonValue =
    consumer.constraintKey === "delayedEmiCount" && typeof fact.value === "string"
      ? delayedEmiComparisonValue(fact.value) ?? fact.value
      : fact.value;
  const evaluated = evaluateAdditionalEligibilityFilters({
    filters: { version: 1, root: { kind: "group", id: "one", combinator: "AND", children: [predicate] } },
    facts: { [predicate.fieldId]: comparisonValue, [consumer.constraintKey]: comparisonValue },
  });
  if (evaluated.result === "CONFIGURATION_INVALID") {
    return policy(`filter:${predicate.fieldId}`, "invalid", "CONFIGURATION_INVALID");
  }
  if (evaluated.result === "INPUT_REQUIRED") return policy(`filter:${predicate.fieldId}`, "missing", consumer.constraintKey);
  if (evaluated.result === "FAIL") return policy(`filter:${predicate.fieldId}`, "fail", consumer.constraintKey);
  return policy(`filter:${predicate.fieldId}`, "pass", consumer.constraintKey);
}

function rollup(policies: PolicyEvaluation[]): { outcome: FoundationOutcome; pendingFacts: string[] } {
  const pendingFacts = policies
    .filter((row) => row.verdict === "missing" || row.verdict === "explicitly_unknown")
    .map((row) => row.reason ?? row.id);
  if (policies.some((row) => row.verdict === "invalid")) {
    return { outcome: "configuration_invalid", pendingFacts };
  }
  if (policies.some((row) => row.verdict === "fail" || row.verdict === "explicitly_unknown")) {
    return { outcome: "failed_mandatory", pendingFacts };
  }
  const missingEligibility = policies.some(
    (row) => row.verdict === "missing" && !["income", "propertyValue", "ltv", "dbr"].includes(row.reason ?? ""),
  );
  if (missingEligibility || policies.some((row) => row.id === "programmeMinimum" && row.verdict === "missing")) {
    return { outcome: "unverified_mandatory", pendingFacts };
  }
  if (policies.some((row) => row.verdict === "missing")) {
    return { outcome: "preliminary", pendingFacts };
  }
  return { outcome: "fully_assessed_eligible", pendingFacts };
}

export function evaluateFoundationProgramme(input: {
  programme: StructuredProgrammePayload;
  facts: FoundationCustomerFacts;
  discoveryRange?: { min: string | null; max: string | null } | null;
}): FoundationProgrammeAssessment | FoundationScopeRefusal {
  const productCode = canonicalPolicyProductCode(input.programme.productCode);
  if (isHomeLoanPolicyProduct(productCode)) {
    return { scoped: false, productCode, reason: "HOME_LOAN_ENGINE_AUTHORITY" };
  }
  if (!isFoundationPolicyProduct(productCode)) {
    return { scoped: false, productCode, reason: "PRODUCT_NOT_IN_FOUNDATION" };
  }

  const programme = input.programme;
  const facts = input.facts;
  const posture = securityPosture(programme);
  const policies: PolicyEvaluation[] = [
    policy("employment", membership(facts.employmentType, programme.employmentTypes)),
    policy("constitution", membership(facts.legalConstitution, programme.legalConstitutions)),
    policy("residency", membership(facts.residency, programme.residencyEligibility)),
    policy("geographyState", geographyMembership(facts.geographyState, programme.geographyStates)),
    policy("age", numericBand(facts.ageYears, programme.minAge, programme.maxAge)),
    policy("cibil", numericBand(facts.cibilScore, programme.minCibil, programme.maxCibil), facts.cibilScore.state === "explicitly_unknown" ? "EXPLICITLY_UNKNOWN" : null),
    policy("programmeMinimum", amountVersusMinimum(facts.requestedAmount, programme.minLoanAmountExact)),
    policy("geographyCity", programme.geographyCities.length > 0 ? membership(facts.geographyCity, programme.geographyCities) : "not_applicable"),
    policy("transactionType", programme.transactionTypes.length > 0 ? membership(facts.transactionType, programme.transactionTypes) : "not_applicable"),
  ];

  if (posture === "secured") {
    const propertyState = facts.propertyValue.state;
    policies.push(policy(
      "ltv",
      programme.maxLtvExact == null ? "invalid" : propertyState === "missing" ? "missing" : propertyState === "explicitly_unknown" ? "explicitly_unknown" : propertyState === "known" ? "missing" : "invalid",
      propertyState === "missing" ? "propertyValue" : "ltv",
    ));
    policies.push(policy("propertyCategory", programme.propertyCategories.length > 0 ? membership(facts.propertyCategory, programme.propertyCategories) : "not_applicable"));
  } else if (posture === "unsecured") {
    policies.push(policy("ltv", "not_applicable", "UNSECURED"));
    policies.push(policy("propertyCategory", "not_applicable", "UNSECURED"));
  } else {
    policies.push(policy("ltv", "invalid", "SECURITY_UNSPECIFIED"));
  }

  if (productCode === "PERSONAL_LOAN") {
    const incomeMissing = facts.monthlyIncome.state === "missing" || facts.existingMonthlyObligations.state === "missing";
    const incomeUnknown = facts.monthlyIncome.state === "explicitly_unknown" || facts.existingMonthlyObligations.state === "explicitly_unknown";
    policies.push(policy(
      "dbr",
      programme.maxDbrExact == null ? "invalid" : incomeUnknown ? "explicitly_unknown" : "missing",
      incomeMissing ? "income" : "dbr",
    ));
  } else {
    policies.push(policy("dbr", "not_applicable", "NOT_REQUIRED_FOR_PRODUCT"));
  }

  policies.push(policy("programmeMaximum", "pass", "CAP_DOES_NOT_EXCLUDE"));
  policies.push(policy("roi", "not_applicable", "COMMERCIAL_TERM"));
  policies.push(policy("documents", "not_applicable", "DOCUMENTATION"));
  policies.push(policy("matchPercent", "not_applicable", "SCORING_SEPARATE"));

  for (const predicate of predicateNodes(programme.additionalEligibilityFilters?.root)) {
    policies.push(evaluatePredicate(predicate, facts));
  }

  const { outcome, pendingFacts } = rollup(policies);
  const financialPending = policies.some((row) => (row.id === "ltv" || row.id === "dbr") && row.verdict === "missing");
  return {
    scoped: true,
    programmeId: programme.code,
    productCode,
    outcome,
    policies,
    pendingFacts,
    funding: assessFunding({
      requestedAmount: facts.requestedAmount.state === "known" ? facts.requestedAmount.value : null,
      programmeMinimum: programme.minLoanAmountExact,
      programmeMaximum: programme.maxLoanAmountExact,
      discoveryRange: input.discoveryRange,
      offerPermitted: outcome === "fully_assessed_eligible" && !financialPending,
    }),
  };
}

export function summarizeFoundationPortfolio(
  assessments: Array<FoundationProgrammeAssessment | FoundationScopeRefusal>,
): "fully_assessed_eligible" | "preliminary" | "failed_mandatory" | "unverified_mandatory" | "configuration_invalid" | "no_suitable_programme" {
  const scoped = assessments.filter((row): row is FoundationProgrammeAssessment => row.scoped);
  if (scoped.length === 0) return "no_suitable_programme";
  if (scoped.some((row) => row.outcome === "configuration_invalid")) return "configuration_invalid";
  if (scoped.some((row) => row.outcome === "fully_assessed_eligible")) return "fully_assessed_eligible";
  if (scoped.some((row) => row.outcome === "preliminary")) return "preliminary";
  if (scoped.some((row) => row.outcome === "unverified_mandatory")) return "unverified_mandatory";
  if (scoped.every((row) => row.outcome === "failed_mandatory")) return "no_suitable_programme";
  return "failed_mandatory";
}
