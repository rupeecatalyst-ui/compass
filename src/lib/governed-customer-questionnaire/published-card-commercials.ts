import {
  projectPublishedProgrammeCommercials,
  type PublishedProgrammeCommercialSource,
} from "@/lib/compass-customer-gateway/public-programme-commercials";
import type { StructuredProgrammePayload } from "@/types/product-programme-operations";

function moneyNumber(value: unknown): number | null {
  if (value == null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

/**
 * Project published programme tenure, EMI and TAT onto customer recommendation cards.
 * Missing published fields stay absent. This does not invent lender policy.
 */
export function projectGovernedCardCommercials(input: {
  programme: StructuredProgrammePayload | undefined;
  requestedAmount: unknown;
  offerAmount?: unknown;
  /** Customer-confirmed or assessed tenure. Never extends a published programme tenure. */
  requestedTenureMonths?: number | null;
}): {
  estimatedEmiLabel: string | null;
  tenureLabel: string | null;
  processingTimeLabel: string | null;
} {
  const programme = input.programme;
  if (!programme) {
    return { estimatedEmiLabel: null, tenureLabel: null, processingTimeLabel: null };
  }
  const source: PublishedProgrammeCommercialSource = {
    minRoiPercent: moneyNumber(programme.minRoiExact),
    maxFundingAmount: moneyNumber(programme.maxLoanAmountExact),
    maxTenureMonths:
      input.requestedTenureMonths && programme.maxTenureMonths
        ? Math.min(programme.maxTenureMonths, input.requestedTenureMonths)
        : programme.maxTenureMonths,
    averageTatDays: programme.averageTatDays,
  };
  const commercials = projectPublishedProgrammeCommercials({
    program: source,
    requestedAmount: input.offerAmount ?? input.requestedAmount,
  });
  return {
    estimatedEmiLabel: commercials.estimatedEmiLabel,
    tenureLabel: commercials.tenureLabel,
    processingTimeLabel: commercials.processingTimeLabel,
  };
}
