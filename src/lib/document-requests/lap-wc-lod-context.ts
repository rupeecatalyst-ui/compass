/**
 * LAP and Working Capital initial LOD context.
 * Reads captured journey answers. Does not invent GST registration or facility facts.
 */

function text(value: unknown): string {
  return value == null ? "" : String(value).trim();
}

function yes(value: string): boolean {
  return ["yes", "true", "registered"].includes(value.toLowerCase());
}

function readRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: Record<string, string> = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    const next = text(raw);
    if (next) out[key] = next;
  }
  return out;
}

export function readCompassSnapshotAnswers(snapshot: unknown): Record<string, string> {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return {};
  const row = snapshot as {
    compassAnswers?: unknown;
    compassBorrowerFields?: unknown;
    compassProductFields?: unknown;
  };
  return {
    ...readRecord(row.compassBorrowerFields),
    ...readRecord(row.compassProductFields),
    ...readRecord(row.compassAnswers),
  };
}

/**
 * Governed business-constitution → self-employed profile.
 * Individual is not treated as self-employed; salaried Individual stays employment-driven.
 */
export function employmentTypeFromCapturedConstitution(constitution?: string | null): string | undefined {
  const value = text(constitution).toLowerCase().replace(/[\s-]+/g, "_");
  if (!value || value === "individual") return undefined;
  if (
    value.includes("proprietor") ||
    value.includes("partner") ||
    value === "llp" ||
    value.includes("private") ||
    value.includes("public") ||
    value === "opc" ||
    value === "other"
  ) {
    return "self-employed-business";
  }
  return undefined;
}

export function deriveLapWcLodContext(input: {
  productCode?: string | null;
  productLabel?: string | null;
  constitution?: string | null;
  employmentType?: string | null;
  snapshot?: unknown;
  borrowerFields?: Record<string, string> | null;
  productFields?: Record<string, string> | null;
}): {
  employmentType?: string;
  constitution?: string;
  gstApplicable: boolean;
  existingFacility: boolean;
  securedFacility: boolean;
} {
  const answers = {
    ...readCompassSnapshotAnswers(input.snapshot),
    ...(input.borrowerFields ?? {}),
    ...(input.productFields ?? {}),
  };
  const product = `${input.productCode || ""} ${input.productLabel || ""}`.toUpperCase();
  const constitution =
    text(input.constitution) ||
    text(answers.businessConstitution) ||
    text(answers.constitution) ||
    undefined;
  const employmentType =
    text(input.employmentType) ||
    text(answers.employmentTypeCode) ||
    text(answers.incomeType) ||
    text(answers.employmentType) ||
    employmentTypeFromCapturedConstitution(constitution) ||
    undefined;
  return {
    employmentType,
    constitution,
    gstApplicable: yes(text(answers.gstRegistered)),
    existingFacility: yes(text(answers.existingMortgage) || text(answers.hasExistingFacilities)),
    securedFacility: product.includes("UNSECURED")
      ? false
      : product.includes("LAP")
        || product.includes("SECURED")
        || ["yes", "either"].includes(text(answers.collateralChoice).toLowerCase()),
  };
}
