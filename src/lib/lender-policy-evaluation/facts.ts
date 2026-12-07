export const GOVERNED_FACT_STATES = ["known", "explicitly_unknown", "missing", "not_applicable"] as const;
export type GovernedFactState = (typeof GOVERNED_FACT_STATES)[number];

export type GovernedFact<T> = {
  state: GovernedFactState;
  value: T | null;
};

export type FoundationCustomerFacts = {
  employmentType: GovernedFact<string>;
  legalConstitution: GovernedFact<string>;
  residency: GovernedFact<string>;
  geographyState: GovernedFact<string>;
  geographyCity: GovernedFact<string>;
  ageYears: GovernedFact<number>;
  cibilScore: GovernedFact<number>;
  transactionType: GovernedFact<string>;
  requestedAmount: GovernedFact<string>;
  monthlyIncome: GovernedFact<string>;
  existingMonthlyObligations: GovernedFact<string>;
  propertyValue: GovernedFact<string>;
  propertyCategory: GovernedFact<string>;
  constructionStatus: GovernedFact<string>;
  organisationClassification: GovernedFact<string>;
  totalWorkExperienceMonths: GovernedFact<number>;
  currentOrganisationExperienceMonths: GovernedFact<number>;
  repaymentHistory: GovernedFact<string>;
  natureOfBusiness: GovernedFact<string>;
  businessVintageMonths: GovernedFact<number>;
  annualTurnover: GovernedFact<string>;
  propertyOccupancy: GovernedFact<string>;
  existingMortgage: GovernedFact<string>;
  outstandingPrincipal: GovernedFact<string>;
  existingLender: GovernedFact<string>;
  requestedAdditionalFunding: GovernedFact<string>;
  /** Accommodation type. Distinct from residency (resident / NRI). */
  residenceClassification: GovernedFact<string>;
  /** Public delayed-EMI option id. Not an invented exact count. */
  delayedEmiCount: GovernedFact<string>;
};

export function knownFact<T>(value: T): GovernedFact<T> {
  return { state: "known", value };
}

export function missingFact<T>(): GovernedFact<T> {
  return { state: "missing", value: null };
}

export function explicitlyUnknownFact<T>(): GovernedFact<T> {
  return { state: "explicitly_unknown", value: null };
}

export function notApplicableFact<T>(): GovernedFact<T> {
  return { state: "not_applicable", value: null };
}

export function emptyFoundationFacts(): FoundationCustomerFacts {
  return {
    employmentType: missingFact(),
    legalConstitution: missingFact(),
    residency: missingFact(),
    geographyState: missingFact(),
    geographyCity: missingFact(),
    ageYears: missingFact(),
    cibilScore: missingFact(),
    transactionType: missingFact(),
    requestedAmount: missingFact(),
    monthlyIncome: missingFact(),
    existingMonthlyObligations: missingFact(),
    propertyValue: missingFact(),
    propertyCategory: missingFact(),
    constructionStatus: missingFact(),
    organisationClassification: missingFact(),
    totalWorkExperienceMonths: missingFact(),
    currentOrganisationExperienceMonths: missingFact(),
    repaymentHistory: missingFact(),
    natureOfBusiness: missingFact(),
    businessVintageMonths: missingFact(),
    annualTurnover: missingFact(),
    propertyOccupancy: missingFact(),
    existingMortgage: missingFact(),
    outstandingPrincipal: missingFact(),
    existingLender: missingFact(),
    requestedAdditionalFunding: missingFact(),
    residenceClassification: missingFact(),
    delayedEmiCount: missingFact(),
  };
}
