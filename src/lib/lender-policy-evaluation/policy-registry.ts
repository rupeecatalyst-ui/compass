import { constraintKeyForField } from "@/lib/product-programme-operations/additional-eligibility-filters/programme-constraints";
import { ADDITIONAL_FILTER_OPERATORS } from "@/lib/product-programme-operations/additional-eligibility-filters/types";
import type { AdditionalFilterNode, AdditionalFilterPredicate } from "@/lib/product-programme-operations/additional-eligibility-filters/types";

/** Roles a stored programme field can have. A field is not an eligibility predicate merely because it is stored. */
export const POLICY_ROLES = [
  "mandatory_eligibility",
  "conditional_eligibility",
  "financial_parameter",
  "scoring_criterion",
  "commercial_term",
  "presentation",
  "documentation",
  "publication_governance",
] as const;
export type PolicyRole = (typeof POLICY_ROLES)[number];

export type RegisteredPolicy = {
  id: string;
  role: PolicyRole;
  /** Constraint key consumed for additional-filter predicates. Null for structured programme fields. */
  constraintKey: string | null;
};

export const REGISTERED_POLICIES: readonly RegisteredPolicy[] = [
  { id: "employment", role: "mandatory_eligibility", constraintKey: "employment" },
  { id: "constitution", role: "mandatory_eligibility", constraintKey: "constitution" },
  { id: "residency", role: "mandatory_eligibility", constraintKey: "residency" },
  { id: "geographyState", role: "mandatory_eligibility", constraintKey: "state" },
  { id: "age", role: "mandatory_eligibility", constraintKey: "age" },
  { id: "cibil", role: "mandatory_eligibility", constraintKey: "cibil" },
  { id: "programmeMinimum", role: "mandatory_eligibility", constraintKey: null },
  { id: "geographyCity", role: "conditional_eligibility", constraintKey: "city" },
  { id: "transactionType", role: "conditional_eligibility", constraintKey: null },
  { id: "propertyCategory", role: "conditional_eligibility", constraintKey: "propertyCategory" },
  { id: "constructionStatus", role: "conditional_eligibility", constraintKey: "constructionStatus" },
  { id: "organisationClassification", role: "conditional_eligibility", constraintKey: "organisationClassification" },
  { id: "totalWorkExperienceMonths", role: "conditional_eligibility", constraintKey: "totalWorkExperienceMonths" },
  { id: "currentOrganisationExperienceMonths", role: "conditional_eligibility", constraintKey: "currentOrganisationExperienceMonths" },
  { id: "repaymentHistory", role: "conditional_eligibility", constraintKey: "repaymentHistory" },
  { id: "natureOfBusiness", role: "conditional_eligibility", constraintKey: "natureOfBusiness" },
  { id: "businessVintageMonths", role: "conditional_eligibility", constraintKey: "businessVintageMonths" },
  { id: "annualTurnover", role: "financial_parameter", constraintKey: "annualTurnover" },
  { id: "propertyOccupancy", role: "conditional_eligibility", constraintKey: "propertyOccupancy" },
  { id: "existingMortgage", role: "conditional_eligibility", constraintKey: "existingMortgage" },
  { id: "outstandingPrincipal", role: "financial_parameter", constraintKey: "outstandingPrincipal" },
  { id: "existingLender", role: "conditional_eligibility", constraintKey: "existingLender" },
  { id: "requestedAdditionalFunding", role: "financial_parameter", constraintKey: "requestedAdditionalFunding" },
  { id: "residenceClassification", role: "conditional_eligibility", constraintKey: "residenceClassification" },
  { id: "delayedEmiCount", role: "conditional_eligibility", constraintKey: "delayedEmiCount" },
  { id: "ltv", role: "financial_parameter", constraintKey: null },
  { id: "dbr", role: "financial_parameter", constraintKey: null },
  { id: "income", role: "financial_parameter", constraintKey: "income" },
  { id: "programmeMaximum", role: "financial_parameter", constraintKey: null },
  { id: "matchPercent", role: "scoring_criterion", constraintKey: null },
  { id: "roi", role: "commercial_term", constraintKey: null },
  { id: "rateType", role: "commercial_term", constraintKey: null },
  { id: "benchmark", role: "commercial_term", constraintKey: null },
  { id: "label", role: "presentation", constraintKey: null },
  { id: "documents", role: "documentation", constraintKey: null },
  { id: "policyVersion", role: "publication_governance", constraintKey: null },
  { id: "effectiveDates", role: "publication_governance", constraintKey: null },
];

const CONSUMED_CONSTRAINT_KEYS = new Set(
  REGISTERED_POLICIES.map((policy) => policy.constraintKey).filter((key): key is string => Boolean(key)),
);

export function registeredPolicyById(id: string): RegisteredPolicy | null {
  return REGISTERED_POLICIES.find((policy) => policy.id === id) ?? null;
}

export function predicateNodes(node: AdditionalFilterNode | null | undefined): AdditionalFilterPredicate[] {
  if (!node) return [];
  if (node.kind === "predicate") return [node];
  return node.children.flatMap((child) => predicateNodes(child));
}

export type PredicateConsumer =
  | { ok: true; constraintKey: string }
  | { ok: false; code: "UNKNOWN_POLICY_FIELD" | "UNKNOWN_POLICY_OPERATOR" | "NO_AUTHORITATIVE_CONSUMER" };

const CALCULATOR_CONSTRAINT_ALIASES: Record<string, string> = {
  organisationclassification: "organisationClassification",
  organizationclassification: "organisationClassification",
  totalworkexperience: "totalWorkExperienceMonths",
  totalworkexperiencemonths: "totalWorkExperienceMonths",
  currentorganisationexperience: "currentOrganisationExperienceMonths",
  currentorganizationexperience: "currentOrganisationExperienceMonths",
  currentorganisationexperiencemonths: "currentOrganisationExperienceMonths",
  repaymenthistory: "repaymentHistory",
  natureofbusiness: "natureOfBusiness",
  businessvintage: "businessVintageMonths",
  businessvintagemonths: "businessVintageMonths",
  annualturnover: "annualTurnover",
  propertyoccupancy: "propertyOccupancy",
  occupancy: "propertyOccupancy",
  existingmortgage: "existingMortgage",
  existingmortgagestatus: "existingMortgage",
  outstandingprincipal: "outstandingPrincipal",
  outstandingamount: "outstandingPrincipal",
  existinglender: "existingLender",
  requestedadditionalfunding: "requestedAdditionalFunding",
  residenceclassification: "residenceClassification",
  residenceaccommodation: "residenceClassification",
  residencetype: "residenceClassification",
  delayedemicount: "delayedEmiCount",
  delayedemi: "delayedEmiCount",
};

function calculatorConstraintKey(fieldId: string): string | null {
  const leaf = (fieldId.split(":").pop()?.split(".").pop() ?? fieldId).replace(/[^a-z0-9]/gi, "").toLowerCase();
  return CALCULATOR_CONSTRAINT_ALIASES[leaf] ?? null;
}

export function resolvePredicateConsumer(predicate: AdditionalFilterPredicate): PredicateConsumer {
  if (!(ADDITIONAL_FILTER_OPERATORS as readonly string[]).includes(predicate.operator)) {
    return { ok: false, code: "UNKNOWN_POLICY_OPERATOR" };
  }
  const constraintKey = constraintKeyForField(predicate.fieldId) ?? calculatorConstraintKey(predicate.fieldId);
  if (!constraintKey) return { ok: false, code: "UNKNOWN_POLICY_FIELD" };
  if (!CONSUMED_CONSTRAINT_KEYS.has(constraintKey)) return { ok: false, code: "NO_AUTHORITATIVE_CONSUMER" };
  return { ok: true, constraintKey };
}
