/**
 * Application-level customer Saarathi response validation (Mandate 02).
 * Blocks fabricated rates, eligibility, sanctions, approvals, and offers.
 */

import { SARATHI_CUSTOMER_HUMAN_ASSISTANCE } from "@/constants/sarathi-customer-facing";

const FABRICATED_CLAIM =
  /\b(you qualify|you are eligible|you are approved|approved for|loan sanctioned|sanction(?:ed)? amount|guaranteed approval|we can offer|interest rate is|roi is|i guarantee|pre-?approved)\b/i;

const UNSUPPORTED_OFFER =
  /\b(special offer|exclusive rate|limited[- ]time rate|confirmed offer)\b/i;

export type CustomerSarathiValidationResult = {
  ok: boolean;
  facingText: string;
  reasons: string[];
};

export function validateCustomerSarathiFacingText(
  text: string,
  authorisedRatePercents: readonly number[] = [],
): CustomerSarathiValidationResult {
  const facing = (text ?? "")
    .trim()
    .replace(/\b(?:SAARATHI|Saarathi|Sarathi|SARTHI)\b/g, "Sarthi");
  const reasons: string[] = [];
  if (!facing) {
    return { ok: false, facingText: SARATHI_CUSTOMER_HUMAN_ASSISTANCE, reasons: ["empty"] };
  }
  if (FABRICATED_CLAIM.test(facing) || UNSUPPORTED_OFFER.test(facing)) {
    reasons.push("fabricated_or_unsupported_claim");
  }

  const rateMatches = [...facing.matchAll(/(\d+(?:\.\d+)?)\s*%/g)].map((row) => Number(row[1]));
  for (const rate of rateMatches) {
    const authorised = authorisedRatePercents.some((allowed) => Math.abs(allowed - rate) < 0.001);
    if (!authorised) reasons.push(`unsupported_rate_${rate}`);
  }

  if (reasons.length > 0) {
    return {
      ok: false,
      facingText: SARATHI_CUSTOMER_HUMAN_ASSISTANCE,
      reasons,
    };
  }
  return { ok: true, facingText: facing, reasons: [] };
}
