import { SCHEME_CATALOGUE_INGESTION_ENABLED } from "@/constants/enterprise-investments/scheme-source-assessment";

/** Management has not authorised a scheme-approval capability. Role and recommendation grants do not provide it. */
export const SCHEME_APPROVAL_AUTHORITY_ASSIGNED: boolean = false;

/** No distribution policy is approved for Mutual Fund recommendations. */
export const DISTRIBUTION_POLICY_APPROVED: boolean = false;

/** No external or internal source is approved to mark scheme data current. */
export const SCHEME_SOURCE_APPROVED: boolean = false;

export const SCHEME_GOVERNANCE_BLOCK =
  "Scheme approval and activation stay disabled until management authorises a separate scheme-approval authority.";

export const SCHEME_GOVERNANCE_STATUSES = ["draft", "pending_review", "approved", "rejected"] as const;
export type SchemeGovernanceStatus = (typeof SCHEME_GOVERNANCE_STATUSES)[number];

export const SCHEME_PLAN_VALUES = ["direct", "regular"] as const;
export const SCHEME_OPTION_VALUES = ["growth", "idcw"] as const;

export type SchemeFactInput = {
  schemeCode: string;
  schemeName: string;
  amcName?: string | null;
  category?: string | null;
  directOrRegular?: string | null;
  optionType?: string | null;
  isin?: string | null;
  amfiSchemeCode?: string | null;
  effectiveFrom?: string | null;
  riskometer?: string | null;
  schemeStatus?: string | null;
  approvalStatus?: string | null;
  governanceStatus?: string | null;
  source?: string | null;
};

export type ParsedSchemeFacts = {
  schemeCode: string;
  schemeName: string;
  amcName: string | null;
  category: string | null;
  directOrRegular: "direct" | "regular" | null;
  optionType: "growth" | "idcw" | null;
  isin: string | null;
  amfiSchemeCode: string | null;
  effectiveFrom: Date | null;
};

function blank(value: string | null | undefined): string {
  return String(value ?? "").trim();
}

function closedValue<T extends string>(value: string | null | undefined, allowed: readonly T[], label: string): T | null {
  const text = blank(value).toLowerCase();
  if (!text) return null;
  if ((allowed as readonly string[]).includes(text)) return text as T;
  throw new Error(`${label} is not recognised. It is not derived from another scheme field.`);
}

/**
 * Accepts only supplied facts. Plan and option are independent.
 * Riskometer, approval, activation, and source claims are rejected.
 */
export function parseSchemeFacts(input: SchemeFactInput): ParsedSchemeFacts {
  if (!SCHEME_CATALOGUE_INGESTION_ENABLED && blank(input.source) && blank(input.source) !== "internal_registration") {
    throw new Error("An external scheme source cannot be recorded until that source is approved.");
  }
  if (blank(input.riskometer)) {
    throw new Error("A riskometer classification cannot be stored until an approved scheme source supplies it.");
  }
  if (blank(input.schemeStatus) || blank(input.approvalStatus) || blank(input.governanceStatus)) {
    throw new Error("Scheme registration cannot set approval, activation, or governance status.");
  }
  const schemeCode = blank(input.schemeCode);
  const schemeName = blank(input.schemeName);
  if (!schemeCode || !schemeName) throw new Error("A scheme code and scheme name are required.");
  const isinText = blank(input.isin).toUpperCase();
  if (isinText && !/^[A-Z0-9]{12}$/.test(isinText)) {
    throw new Error("ISIN must be a 12 character identifier when it is supplied.");
  }
  const amfiSchemeCode = blank(input.amfiSchemeCode);
  const effectiveText = blank(input.effectiveFrom);
  if (effectiveText && !/^\d{4}-\d{2}-\d{2}$/.test(effectiveText)) {
    throw new Error("Effective date must be YYYY-MM-DD when it is supplied.");
  }
  return {
    schemeCode,
    schemeName,
    amcName: blank(input.amcName) || null,
    category: blank(input.category) || null,
    directOrRegular: closedValue(input.directOrRegular, SCHEME_PLAN_VALUES, "Plan"),
    optionType: closedValue(input.optionType, SCHEME_OPTION_VALUES, "Option"),
    isin: isinText || null,
    amfiSchemeCode: amfiSchemeCode || null,
    effectiveFrom: effectiveText ? new Date(`${effectiveText}T00:00:00.000Z`) : null,
  };
}

export function assertSchemeGovernancePermitted(): never {
  throw new Error(SCHEME_GOVERNANCE_BLOCK);
}

export type SchemeReadinessInput = {
  registered: boolean;
  approvalStatus?: string | null;
  governanceStatus?: string | null;
  schemeStatus?: string | null;
  isin?: string | null;
  amfiSchemeCode?: string | null;
  lastVerifiedAt?: Date | string | null;
};

/** Approval readiness. Distribution policy and source approval stay closed. */
export function schemeApprovalReadiness(input: SchemeReadinessInput): string {
  if (!input.registered) return "not_registered";
  if (input.approvalStatus !== "approved" || input.governanceStatus !== "approved") return "not_approved";
  if (input.schemeStatus !== "active") return "inactive";
  if (!DISTRIBUTION_POLICY_APPROVED) return "distribution_policy_unapproved";
  if (!SCHEME_SOURCE_APPROVED) return "source_unapproved";
  if (!blank(input.isin) && !blank(input.amfiSchemeCode)) return "source_identifier_missing";
  if (!input.lastVerifiedAt) return "source_unverified";
  return "source_unapproved";
}
