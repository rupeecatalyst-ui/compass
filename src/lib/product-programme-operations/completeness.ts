import { foundationCompletenessErrors } from "@/lib/lender-policy-evaluation/completeness";
import type { ProgrammeFieldError, StructuredProgrammePayload } from "@/types/product-programme-operations";

const PROPERTY_PRODUCT_CODES = new Set(["HOME_LOAN", "HOME_LOAN_BT", "LAP"]);

export function evaluateProgrammeCompleteness(
  payload: StructuredProgrammePayload,
): { complete: boolean; errors: ProgrammeFieldError[] } {
  const errors: ProgrammeFieldError[] = [];
  const require = (field: string, ok: boolean, message: string) => {
    if (!ok) errors.push({ field, message });
  };

  require("lenderId", Boolean(payload.lenderId), "Lender is required.");
  require("productCode", Boolean(payload.productCode || payload.productId), "Product is required.");
  require("code", Boolean(payload.code), "Programme code is required.");
  require("label", Boolean(payload.label), "Programme name is required.");
  require("employmentTypes", payload.employmentTypes.length > 0, "Employment eligibility is required.");
  require("legalConstitutions", payload.legalConstitutions.length > 0, "Legal constitution is required.");
  require("residencyEligibility", payload.residencyEligibility.length > 0, "Residency eligibility is required.");
  require("minLoanAmountExact", Boolean(payload.minLoanAmountExact), "Minimum loan amount is required.");
  require("maxLoanAmountExact", Boolean(payload.maxLoanAmountExact), "Maximum loan amount is required.");
  require("minRoiExact", Boolean(payload.minRoiExact), "Minimum ROI is required.");
  require("rateType", Boolean(payload.rateType), "Rate type is required.");
  require("benchmarkCode", Boolean(payload.benchmarkCode), "Benchmark is required.");
  const productCode = (payload.productCode ?? "").toUpperCase().replaceAll("-", "_");
  const workingCapital = productCode === "WORKING_CAPITAL_SECURED" || productCode === "WORKING_CAPITAL_UNSECURED";
  const educationLoan = productCode === "EDUCATION_LOAN";
  const loanAgainstProperty = productCode === "LAP";

  // Working Capital has no universal individual CIBIL threshold. An absent minimum is an approved absence, not an unknown.
  if (!workingCapital) {
    require("minCibil", payload.minCibil != null, "Minimum CIBIL is required.");
  }
  // Working Capital age is lender- and facility-specific. Do not invent a universal age band.
  if (!workingCapital) {
    require("minAge", payload.minAge != null, "Minimum age is required.");
    require("maxAge", payload.maxAge != null, "Maximum age is required.");
  }
  // Working Capital tenure is facility-specific. Do not apply EMI term-loan tenure to renewable cash credit or overdraft.
  if (!workingCapital) {
    require("minTenureMonths", payload.minTenureMonths != null, "Minimum tenure is required.");
    require("maxTenureMonths", payload.maxTenureMonths != null, "Maximum tenure is required.");
  }
  require("geographyStates", payload.geographyStates.length > 0, "Eligible geography is required.");
  require("policyVersionId", Boolean(payload.policyVersionId), "A published policy version is required.");
  // EDIE Phase 1 excludes Working Capital. A certified WC checklist does not exist, so a programme LOD is not applicable.
  if (!workingCapital) {
    require(
      "requiredDocumentTypeIds",
      payload.requiredDocumentTypeIds.length > 0 || payload.requiredDocuments.length > 0,
      "Required documents / LOD is required.",
    );
  }
  require("effectiveFrom", Boolean(payload.effectiveFrom), "Effective date is required.");
  require("reviewAt", Boolean(payload.reviewAt || payload.effectiveUntil), "Review or expiry date is required.");

  const salaried = payload.employmentTypes.includes("salaried");
  const selfEmployed = payload.employmentTypes.some((id) => id.startsWith("self-employed"));
  if (salaried || selfEmployed) {
    // Education Loan, LAP and Working Capital have an approved absence of a universal rupee minimum.
    // Income assessment still follows the lender method. Turnover is not treated as assessed income.
    if (!educationLoan && !loanAgainstProperty && !workingCapital) {
      require("minIncomeExact", Boolean(payload.minIncomeExact), "Minimum income / turnover is required.");
    }
    require(
      "incomeAssessmentMethods",
      payload.incomeAssessmentMethods.length > 0,
      "Income assessment method is required.",
    );
  }
  if (selfEmployed) {
    const usesBusinessMethod = payload.incomeAssessmentMethods.some((id) =>
      ["itr", "gst", "banking", "turnover"].includes(id),
    );
    require(
      "incomeAssessmentMethods",
      usesBusinessMethod,
      "Self-employed programmes require ITR, GST, banking or turnover assessment.",
    );
  }

  const foundationOwnsProperty = productCode === "WORKING_CAPITAL_SECURED" || productCode === "EDUCATION_LOAN";
  if (PROPERTY_PRODUCT_CODES.has(productCode) || productCode === "WORKING_CAPITAL_SECURED") {
    const usesNewPropertyModel =
      payload.propertyCategories.length > 0 || payload.constructionStatuses.length > 0;
    if (usesNewPropertyModel) {
      require(
        "propertyCategories",
        payload.propertyCategories.length > 0,
        "Property category is required for this product.",
      );
      // Construction status applies to Home Loan, HLBT, LAP and Education Loan. Working Capital asks it only where relevant.
      if (productCode !== "WORKING_CAPITAL_SECURED") {
        require(
          "constructionStatuses",
          payload.constructionStatuses.length > 0,
          "Construction status is required for this product.",
        );
      }
    } else {
      require(
        "propertyTypes",
        payload.propertyTypes.length > 0,
        "Property eligibility is required for this product.",
      );
    }
  } else if (!foundationOwnsProperty && payload.propertyTypes.some((id) => id !== "not_applicable")) {
    require(
      "propertyTypes",
      payload.propertyTypes.every((id) => id === "not_applicable") || payload.propertyTypes.length === 0,
      "Non-property products must record property type as Not applicable.",
    );
  } else if (
    !foundationOwnsProperty &&
    payload.propertyTypes.length === 0 &&
    productCode &&
    !PROPERTY_PRODUCT_CODES.has(productCode)
  ) {
    errors.push({
      field: "propertyTypes",
      message: "Non-property products must explicitly record property type as Not applicable.",
    });
  }

  if (productCode === "HOME_LOAN_BT" || payload.transactionTypes.includes("balance_transfer")) {
    require(
      "transactionTypes",
      payload.transactionTypes.includes("balance_transfer") || payload.transactionTypes.includes("bt_top_up"),
      "Home Loan Balance Transfer must include a BT transaction type.",
    );
  }

  // Ratios are lender methodology configuration, not universal publication fields.
  // Salaried programmes may specify FOIR; self-employed methodology is selected above.
  // DBR stays optional for Home Loan and HLBT. Foundation products add their own requirements below.

  errors.push(...foundationCompletenessErrors(payload));

  return { complete: errors.length === 0, errors };
}
