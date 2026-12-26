/**
 * Enterprise Document Master — governed applicability dimensions.
 * Reuses Product Master, programme employment types, and legal constitutions.
 */

import { ECM_MASTER_CATALOGS } from "@/constants/enterprise-contact-master";
import { CANONICAL_PRODUCT_MASTER_SEED } from "@/constants/enterprise-product-master/canonical-catalog";
import { PROGRAMME_LEGAL_CONSTITUTIONS } from "@/constants/product-programme-operations/controlled-masters";

export const DOCUMENT_MASTER_SCOPE_LOAN = "loan" as const;
export const DOCUMENT_MASTER_SCOPE_ORGANIZATION = "organization" as const;

const LENDING_EMPLOYMENT_TYPE_IDS = new Set([
  "salaried",
  "self-employed-professional",
  "self-employed-business",
]);

export const DOCUMENT_MASTER_BORROWER_PROFILES = [
  ...ECM_MASTER_CATALOGS.employment_type
    .filter((row) => LENDING_EMPLOYMENT_TYPE_IDS.has(row.id))
    .map((row) => ({
      id: row.id,
      label: row.label,
    })),
  { id: "company", label: "Company" },
] as const;

export const DOCUMENT_MASTER_CONSTITUTIONS = PROGRAMME_LEGAL_CONSTITUTIONS.map((row) => ({
  id: row.id,
  label: row.label,
}));

export function documentCodeFromLabel(label: string): string {
  const slug = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug ? `doc:${slug}` : "";
}

export function loanDocumentApplicabilityError(input: {
  applicabilityAllProducts?: boolean;
  applicableProductCodes?: string[];
  applicabilityAllBorrowerProfiles?: boolean;
  applicableBorrowerProfiles?: string[];
  applicabilityAllConstitutions?: boolean;
  applicableConstitutions?: string[];
}): string | null {
  if (!input.applicabilityAllProducts && !(input.applicableProductCodes ?? []).length) {
    return "Select at least one product, or use Select All. Empty product applicability is not treated as All.";
  }
  if (!input.applicabilityAllBorrowerProfiles && !(input.applicableBorrowerProfiles ?? []).length) {
    return "Select at least one borrower profile, or use Select All. Empty profile applicability is not treated as All.";
  }
  if (!input.applicabilityAllConstitutions && !(input.applicableConstitutions ?? []).length) {
    return "Select at least one constitution, or use Select All. Empty constitution applicability is not treated as All.";
  }
  return null;
}

export const DOCUMENT_MASTER_PRODUCT_OPTIONS = CANONICAL_PRODUCT_MASTER_SEED.filter(
  (row) => row.categoryCode === "LOAN_PRODUCTS",
).map((row) => ({
  id: row.code,
  label: row.label,
  isSecured: row.isSecured,
}));

export const DOCUMENT_MASTER_CATEGORIES = [
  { id: "identity", label: "Identity" },
  { id: "financial", label: "Income / Financial" },
  { id: "legal", label: "Legal / Constitution" },
  { id: "operational", label: "Banking / Operational" },
  { id: "compliance", label: "Compliance" },
  { id: "general", label: "General" },
] as const;

export function canonicalProductCodeFromEdieRef(productRef: string): string | null {
  const map: Record<string, string> = {
    "product:home-loan": "HOME_LOAN",
    "product:home-loan-bt": "HOME_LOAN_BT",
    "product:lap": "LAP",
    "product:personal-loan": "PERSONAL_LOAN",
    "product:education-loan": "EDUCATION_LOAN",
    "product:car-loan": "VEHICLE_LOAN",
    "product:unsecured-business-loan": "BUSINESS_LOAN_UNSECURED",
    "product:working-capital": "WORKING_CAPITAL_UNSECURED",
    "product:loan-against-securities": "LOAN_AGAINST_SECURITIES",
    "product:gold-loan": "GOLD_LOAN",
  };
  return map[productRef] ?? null;
}

export function resolveCanonicalProductCode(raw?: string | null): string | null {
  const value = (raw || "").trim();
  if (!value) return null;
  const upper = value.toUpperCase().replace(/[\s-]+/g, "_");
  const direct = CANONICAL_PRODUCT_MASTER_SEED.find(
    (row) =>
      row.code === upper ||
      row.aliases?.some((alias) => alias.toUpperCase().replace(/[\s-]+/g, "_") === upper),
  );
  if (direct) return direct.code;
  const lower = value.toLowerCase();
  const byLabel = CANONICAL_PRODUCT_MASTER_SEED.find(
    (row) => row.label.toLowerCase() === lower || row.code.toLowerCase() === lower,
  );
  if (byLabel) return byLabel.code;
  if (lower.includes("balance transfer") || (lower.includes("home") && lower.includes("bt"))) {
    return "HOME_LOAN_BT";
  }
  if (lower.includes("against property") || lower === "lap" || lower.includes("loan against property")) {
    return "LAP";
  }
  if (lower.includes("personal")) return "PERSONAL_LOAN";
  if (lower.includes("unsecured business") || lower.includes("business loan")) {
    return "BUSINESS_LOAN_UNSECURED";
  }
  if (lower.includes("working capital") && lower.includes("unsecured")) {
    return "WORKING_CAPITAL_UNSECURED";
  }
  if (lower.includes("working capital")) return "WORKING_CAPITAL_SECURED";
  if (lower.includes("vehicle") || lower.includes("car")) return "VEHICLE_LOAN";
  if (lower.includes("securities") || lower === "las") return "LOAN_AGAINST_SECURITIES";
  if (lower.includes("gold")) return "GOLD_LOAN";
  if (lower.includes("home")) return "HOME_LOAN";
  return null;
}

export function productIsSecured(productCode: string): boolean {
  return Boolean(
    CANONICAL_PRODUCT_MASTER_SEED.find((row) => row.code === productCode)?.isSecured,
  );
}
