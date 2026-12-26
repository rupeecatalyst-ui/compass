/**
 * Public questionnaires capture a CIBIL band, not an exact score.
 * A band proves a lender minimum only when every score in the band
 * is on the same side of that minimum. Overlap stays unverified.
 * This module does not choose a midpoint and does not change the
 * shared Home Loan score parser.
 */

export const CIBIL_BAND_OPTIONS = [
  { value: "band_750_plus", label: "750 and above" },
  { value: "band_700_749", label: "700–749" },
  { value: "band_650_699", label: "650–699" },
  { value: "band_below_650", label: "Below 650" },
  { value: "not_known", label: "Not Known" },
] as const;

export type KnownCibilBand = "band_750_plus" | "band_700_749" | "band_650_699" | "band_below_650";
export type PublicCibilAnswer = KnownCibilBand | "not_known" | "missing";

/**
 * COMPASS published journeys capture Approximate CIBIL Score codes.
 * Governed questionnaires assess Public CIBIL bands. Map only when every
 * score in the published band sits inside one questionnaire band.
 */
export function toPublicCibilBand(raw: string | null | undefined): PublicCibilAnswer | null {
  const value = String(raw ?? "").trim();
  if (!value) return null;
  if (
    value === "band_750_plus" ||
    value === "band_700_749" ||
    value === "band_650_699" ||
    value === "band_below_650" ||
    value === "not_known"
  ) {
    return value;
  }
  if (value === "750_799" || value === "800_plus") return "band_750_plus";
  if (value === "700_749") return "band_700_749";
  if (value === "650_699") return "band_650_699";
  if (value === "600_649" || value === "below_600") return "band_below_650";
  return null;
}

const BAND_BOUNDS: Record<KnownCibilBand, { min: number | null; max: number | null }> = {
  band_750_plus: { min: 750, max: null },
  band_700_749: { min: 700, max: 749 },
  band_650_699: { min: 650, max: 699 },
  band_below_650: { min: null, max: 649 },
};

export type CibilBandComparison = "pass" | "fail" | "unverified" | "not_applicable";

export function compareCibilBandToMinimum(
  band: PublicCibilAnswer,
  minimum: number | null,
): CibilBandComparison {
  if (band === "missing" || band === "not_known") return "unverified";
  if (minimum == null) return "not_applicable";
  const bounds = BAND_BOUNDS[band];
  if (bounds.max != null && bounds.max < minimum) return "fail";
  if (bounds.min != null && bounds.min >= minimum) return "pass";
  return "unverified";
}

/** Category gating from a band. Missing stays unverified. Not Known is Category A only. */
export function cibilBandCategoryAllowance(band: PublicCibilAnswer): {
  status: "allowed" | "unverified";
  categories: Array<"A" | "B" | "C">;
} {
  if (band === "missing") return { status: "unverified", categories: [] };
  if (band === "not_known") return { status: "allowed", categories: ["A"] };
  const bounds = BAND_BOUNDS[band];
  if (bounds.min != null && bounds.min >= 700) return { status: "allowed", categories: ["A", "B", "C"] };
  if (bounds.max != null && bounds.max < 700) return { status: "allowed", categories: ["C"] };
  return { status: "unverified", categories: [] };
}
