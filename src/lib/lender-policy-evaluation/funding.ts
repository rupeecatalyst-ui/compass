import { parseExactMoney } from "@/lib/product-programme-operations/money";

export type FundingAssessment = {
  discoveryRange: { min: string | null; max: string | null } | null;
  requestedAmount: string | null;
  programmeMinimum: string | null;
  programmeMaximum: string | null;
  tentativeEligibleOffer: string | null;
  fundingShortfall: string | null;
  requestedExceedsProgrammeMaximum: boolean;
  excludedByProgrammeMaximum: false;
  lowerOfferPermissible: boolean;
};

function paise(value: string | null): bigint | null {
  if (!value) return null;
  try {
    const parsed = parseExactMoney(value, "amount");
    if (!parsed) return null;
    const negative = parsed.startsWith("-");
    const [whole, fraction = "00"] = parsed.replace("-", "").split(".");
    const amount = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0").slice(0, 2));
    return negative ? -amount : amount;
  } catch {
    return null;
  }
}

export function compareMoney(left: string, right: string): number | null {
  const a = paise(left);
  const b = paise(right);
  if (a == null || b == null) return null;
  return a < b ? -1 : a > b ? 1 : 0;
}

function fromPaise(value: bigint): string {
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  const whole = absolute / 100n;
  const fraction = (absolute % 100n).toString().padStart(2, "0");
  return `${negative ? "-" : ""}${whole.toString()}.${fraction}`;
}

export function assessFunding(input: {
  requestedAmount: string | null;
  programmeMinimum: string | null;
  programmeMaximum: string | null;
  discoveryRange?: { min: string | null; max: string | null } | null;
  offerPermitted: boolean;
}): FundingAssessment {
  const requested = paise(input.requestedAmount);
  const maximum = paise(input.programmeMaximum);
  const exceeds = requested != null && maximum != null && requested > maximum;
  let tentative: string | null = null;
  let shortfall: string | null = null;
  if (input.offerPermitted && requested != null && maximum != null) {
    const offer = requested > maximum ? maximum : requested;
    tentative = fromPaise(offer);
    if (requested > offer) shortfall = fromPaise(requested - offer);
  }
  return {
    discoveryRange: input.discoveryRange ?? null,
    requestedAmount: input.requestedAmount,
    programmeMinimum: input.programmeMinimum,
    programmeMaximum: input.programmeMaximum,
    tentativeEligibleOffer: tentative,
    fundingShortfall: shortfall,
    requestedExceedsProgrammeMaximum: exceeds,
    excludedByProgrammeMaximum: false,
    lowerOfferPermissible: exceeds,
  };
}
