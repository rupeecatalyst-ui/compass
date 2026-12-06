import { FOUNDATION_POLICY_PRODUCT_CODES, type FoundationPolicyProductCode } from "@/types/opportunity-assessment";
import type { StructuredProgrammePayload } from "@/types/product-programme-operations";

export function canonicalPolicyProductCode(productCode: string | null | undefined): string {
  return (productCode ?? "").trim().toUpperCase().replaceAll("-", "_");
}

export function isFoundationPolicyProduct(productCode: string | null | undefined): productCode is FoundationPolicyProductCode {
  return (FOUNDATION_POLICY_PRODUCT_CODES as readonly string[]).includes(canonicalPolicyProductCode(productCode));
}

export function isHomeLoanPolicyProduct(productCode: string | null | undefined): boolean {
  const code = canonicalPolicyProductCode(productCode);
  return code === "HOME_LOAN" || code === "HOME_LOAN_BT";
}

export type SecurityPosture = "secured" | "unsecured" | "unspecified";

function hasCollateral(payload: StructuredProgrammePayload): boolean {
  return payload.propertyTypes.some((id) => id !== "not_applicable") || payload.propertyCategories.length > 0;
}

export function securityPosture(payload: StructuredProgrammePayload): SecurityPosture {
  const code = canonicalPolicyProductCode(payload.productCode);
  if (code === "LAP" || code === "WORKING_CAPITAL_SECURED") return "secured";
  if (code === "PERSONAL_LOAN" || code === "BUSINESS_LOAN_UNSECURED" || code === "WORKING_CAPITAL_UNSECURED") {
    return "unsecured";
  }
  if (code !== "EDUCATION_LOAN") return "unspecified";
  if (hasCollateral(payload) || payload.maxLtvExact != null) return "secured";
  if (payload.propertyTypes.includes("not_applicable") && !hasCollateral(payload)) return "unsecured";
  return "unspecified";
}
