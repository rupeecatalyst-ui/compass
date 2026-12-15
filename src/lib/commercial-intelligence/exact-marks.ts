import { compareExactDecimal, parseExactPercent, type ExactDecimal } from "@/lib/product-programme-operations/money";
import { percentMillionths } from "@/lib/published-programme-funding/exact";

const SCALE = 1_000_000n;

export function formatMarkMillionths(value: bigint): ExactDecimal {
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  const whole = absolute / SCALE;
  const fraction = (absolute % SCALE).toString().padStart(6, "0");
  return `${negative ? "-" : ""}${whole.toString()}.${fraction}`;
}

export function markMillionths(value: string | null | undefined): bigint | null {
  return percentMillionths(value);
}

/** Exact sum. Returns null when any mark is unreadable. Does not round and does not rescale to 100. */
export function addExactMarks(values: readonly string[]): ExactDecimal | null {
  let total = 0n;
  for (const value of values) {
    const scaled = markMillionths(value);
    if (scaled == null) return null;
    total += scaled;
  }
  return formatMarkMillionths(total);
}

/**
 * numerator / denominator × 100, truncated to six decimal places.
 * A zero denominator is undefined and returns null. No division is attempted.
 */
export function capacityRatioPercent(numerator: bigint, denominator: bigint): ExactDecimal | null {
  if (denominator === 0n) return null;
  const negative = (numerator < 0n) !== (denominator < 0n);
  const scaled = (abs(numerator) * 100n * SCALE) / abs(denominator);
  return formatMarkMillionths(negative ? -scaled : scaled);
}

export function parseMark(value: string, field: string): ExactDecimal | null {
  try {
    return parseExactPercent(value, field);
  } catch {
    return null;
  }
}

export function marksEqual(left: string, right: string): boolean {
  const a = parseMark(left, "left");
  const b = parseMark(right, "right");
  if (!a || !b) return false;
  return compareExactDecimal(a, b) === 0;
}

function abs(value: bigint): bigint {
  return value < 0n ? -value : value;
}
