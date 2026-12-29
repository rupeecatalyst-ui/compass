/**
 * Digital Lead Workbench — Founder Mandate 01.
 * Desk lifecycle sits beside Opportunity / Quick Compare statuses. It does not replace them.
 */

import type { Role } from "@/constants/roles";

export const DIGITAL_LEAD_WORKBENCH_ROUTE = "/digital-workbench";

export const DIGITAL_LEAD_STATUSES = [
  "new",
  "in_progress",
  "follow_up",
  "on_hold",
  "converted",
  "dropped",
] as const;

export type DigitalLeadStatus = (typeof DIGITAL_LEAD_STATUSES)[number];

export const DIGITAL_LEAD_STATUS_LABELS: Record<DigitalLeadStatus, string> = {
  new: "New",
  in_progress: "In Progress",
  follow_up: "Follow-up",
  on_hold: "On Hold",
  converted: "Converted",
  dropped: "Dropped",
};

export const DIGITAL_LEAD_ENTRY_POINTS = [
  "saarathi_loan_fitness_check",
  "compass_direct_product_journey",
  "digital_enquiry_form",
  "other_governed_digital",
] as const;

export type DigitalLeadEntryPoint = (typeof DIGITAL_LEAD_ENTRY_POINTS)[number];

export const DIGITAL_LEAD_ENTRY_POINT_LABELS: Record<DigitalLeadEntryPoint, string> = {
  saarathi_loan_fitness_check: "Saarathi — Loan Fitness Check",
  compass_direct_product_journey: "COMPASS Direct Product Journey",
  digital_enquiry_form: "Digital Enquiry Form",
  other_governed_digital: "Other governed digital entry point",
};

export const DIGITAL_LEAD_CHANNELS = [
  "google_ads",
  "facebook",
  "instagram",
  "whatsapp_campaign",
  "email_campaign",
  "chatgpt_ads",
  "organic_search",
  "direct_website",
  "referral",
  "other_governed",
  "unknown",
] as const;

export type DigitalLeadChannel = (typeof DIGITAL_LEAD_CHANNELS)[number];

export const DIGITAL_LEAD_CHANNEL_LABELS: Record<DigitalLeadChannel, string> = {
  google_ads: "Google Ads",
  facebook: "Facebook",
  instagram: "Instagram",
  whatsapp_campaign: "WhatsApp campaigns",
  email_campaign: "Email campaigns",
  chatgpt_ads: "ChatGPT Ads",
  organic_search: "Organic search",
  direct_website: "Direct website visits",
  referral: "Referral links",
  other_governed: "Other governed channels",
  unknown: "Unknown / unattributed",
};

export const DIGITAL_LEAD_DROP_REASONS = [
  { id: "unqualified_customer", label: "Unqualified customer" },
  { id: "cibil_credit_score", label: "CIBIL / credit score issues" },
  { id: "repayment_banking_conduct", label: "Repayment / banking conduct issues" },
  { id: "income_eligibility", label: "Income / eligibility issues" },
  { id: "location_serviceability", label: "Location / serviceability issues" },
  { id: "property_related", label: "Property-related issues" },
  { id: "legal_issues", label: "Legal issues" },
  { id: "loan_amount_mismatch", label: "Loan amount mismatch" },
  { id: "documentation_issues", label: "Documentation issues" },
  { id: "customer_not_interested", label: "Customer not interested" },
  { id: "customer_not_reachable", label: "Customer not reachable" },
  { id: "commercial_rate_mismatch", label: "Commercial / rate mismatch" },
  { id: "duplicate_enquiry", label: "Duplicate enquiry" },
  { id: "other", label: "Other" },
] as const;

export type DigitalLeadDropReasonId = (typeof DIGITAL_LEAD_DROP_REASONS)[number]["id"];

export const DIGITAL_LEAD_ROLES = ["SUPER_ADMIN", "ADMIN", "MANAGER", "ANALYST"] as const satisfies readonly Role[];

export function isDigitalLeadWorkbenchRole(role: string | null | undefined): boolean {
  return Boolean(role && (DIGITAL_LEAD_ROLES as readonly string[]).includes(role));
}

/** Digital COMPASS / campaign sources that belong on Digital Workbench. Historical rows keep their original sourceCode. */
export const DIGITAL_COMPASS_SOURCE_CODES = [
  "website_compass",
  "digital_marketing",
  "marketing_email",
  "campaign",
] as const;

export function isDigitalLeadDropReason(value: string | null | undefined): value is DigitalLeadDropReasonId {
  return DIGITAL_LEAD_DROP_REASONS.some((row) => row.id === value);
}

export function digitalLeadDropReasonLabel(value: string | null | undefined): string {
  return DIGITAL_LEAD_DROP_REASONS.find((row) => row.id === value)?.label ?? "Not Specified";
}
