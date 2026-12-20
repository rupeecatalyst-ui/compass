import { predicateNodes, resolvePredicateConsumer } from "@/lib/lender-policy-evaluation/policy-registry";
import { canonicalPolicyProductCode, isFoundationPolicyProduct, securityPosture } from "@/lib/lender-policy-evaluation/products";
import type { ProgrammeFieldError, StructuredProgrammePayload } from "@/types/product-programme-operations";

function hasCollateral(payload: StructuredProgrammePayload): boolean {
  return payload.propertyTypes.some((id) => id !== "not_applicable") || payload.propertyCategories.length > 0;
}

/**
 * Product-conditional publication rules for the five foundation products.
 * Home Loan and HLBT return no extra errors.
 */
export function foundationCompletenessErrors(payload: StructuredProgrammePayload): ProgrammeFieldError[] {
  const code = canonicalPolicyProductCode(payload.productCode);
  if (!isFoundationPolicyProduct(code)) return [];
  const errors: ProgrammeFieldError[] = [];
  const posture = securityPosture(payload);

  if (code === "EDUCATION_LOAN" && posture === "unspecified") {
    errors.push({
      field: "propertyTypes",
      message: "Education programmes must state whether security is applicable.",
    });
  }
  if (posture === "secured") {
    // Working Capital LTV follows the secured lender's collateral policy. A universal percentage is not required.
    if (code !== "WORKING_CAPITAL_SECURED" && payload.maxLtvExact == null) {
      errors.push({ field: "maxLtvExact", message: "Secured programmes require an LTV policy." });
    }
    if (!hasCollateral(payload)) {
      errors.push({ field: "propertyTypes", message: "Secured programmes require a collateral policy." });
    }
  }
  if (posture === "unsecured") {
    if (payload.maxLtvExact != null || payload.minLtvExact != null) {
      errors.push({ field: "maxLtvExact", message: "Unsecured programmes cannot publish an LTV policy." });
    }
    if (hasCollateral(payload)) {
      errors.push({
        field: "propertyTypes",
        message: "Unsecured programmes cannot require property collateral.",
      });
    }
  }
  if (code === "PERSONAL_LOAN" && payload.maxDbrExact == null) {
    errors.push({ field: "maxDbrExact", message: "Personal Loan requires a DBR policy." });
  }

  for (const predicate of predicateNodes(payload.additionalEligibilityFilters?.root)) {
    const consumer = resolvePredicateConsumer(predicate);
    if (!consumer.ok) {
      errors.push({
        field: "additionalEligibilityFilters",
        message: `${consumer.code}:${predicate.fieldId}`,
      });
    }
  }
  return errors;
}
