import { formatPaise, moneyPaise, percentMillionths } from "@/lib/published-programme-funding/exact";

/**
 * Standard reducing-balance principal from a monthly instalment.
 * Uses the published annual rate and the published tenure. No product policy is implied.
 */
export function principalFromMonthlyEmi(input: {
  monthlyEmi: string;
  annualRoiPercent: string;
  tenureMonths: number;
}): string | null {
  const emiPaise = moneyPaise(input.monthlyEmi);
  const roiMillionths = percentMillionths(input.annualRoiPercent);
  if (emiPaise == null || emiPaise <= 0n || roiMillionths == null || roiMillionths < 0n) return null;
  if (!Number.isInteger(input.tenureMonths) || input.tenureMonths <= 0) return null;
  if (roiMillionths === 0n) return formatPaise(emiPaise * BigInt(input.tenureMonths));

  const emi = Number(emiPaise) / 100;
  const annual = Number(roiMillionths) / 1_000_000;
  const monthlyRate = annual / 12 / 100;
  const factor = (1 + monthlyRate) ** input.tenureMonths;
  const principal = Math.floor((emi * (factor - 1)) / (monthlyRate * factor));
  if (!Number.isFinite(principal) || principal <= 0) return null;
  return formatPaise(BigInt(principal) * 100n);
}
