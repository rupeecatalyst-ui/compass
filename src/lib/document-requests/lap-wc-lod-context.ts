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

export function readCompassSnapshotAnswers(snapshot: unknown): Record<string, string> {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return {};
  const answers = (snapshot as { compassAnswers?: unknown }).compassAnswers;
  if (!answers || typeof answers !== "object" || Array.isArray(answers)) return {};
  const out: Record<string, string> = {};
  for (const [key, raw] of Object.entries(answers as Record<string, unknown>)) {
    const value = text(raw);
    if (value) out[key] = value;
  }
  return out;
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
  const constitution = text(input.constitution) || text(answers.businessConstitution) || text(answers.constitution) || undefined;
  const businessProduct = product.includes("LAP") || product.includes("WORKING_CAPITAL") || product.includes("WORKING CAPITAL");
  const employmentType = text(input.employmentType)
    || text(answers.employmentType)
    || (businessProduct && constitution ? "self-employed-business" : undefined);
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
