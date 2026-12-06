import { parseExactMoney, parseExactPercent } from "@/lib/product-programme-operations/money";

export function moneyPaise(value: string | null | undefined): bigint | null {
  if (value == null || value === "") return null;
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

export function formatPaise(value: bigint): string {
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  const whole = absolute / 100n;
  const fraction = (absolute % 100n).toString().padStart(2, "0");
  return `${negative ? "-" : ""}${whole.toString()}.${fraction}`;
}

export function percentMillionths(value: string | null | undefined): bigint | null {
  if (value == null || value === "") return null;
  try {
    const parsed = parseExactPercent(value, "percent");
    if (!parsed) return null;
    const negative = parsed.startsWith("-");
    const [whole, fraction = "000000"] = parsed.replace("-", "").split(".");
    const scaled = BigInt(whole) * 1_000_000n + BigInt(fraction.padEnd(6, "0").slice(0, 6));
    return negative ? -scaled : scaled;
  } catch {
    return null;
  }
}

/** amount × percent ÷ 100, truncated to paise. Percent is the published decimal, not an invented rate. */
export function applyPercentToMoney(amount: string, percent: string): string | null {
  const base = moneyPaise(amount);
  const scaled = percentMillionths(percent);
  if (base == null || scaled == null) return null;
  return formatPaise((base * scaled) / 100_000_000n);
}

export function subtractMoney(left: string, right: string): string | null {
  const a = moneyPaise(left);
  const b = moneyPaise(right);
  if (a == null || b == null) return null;
  return formatPaise(a - b);
}

export function addMoney(left: string, right: string): string | null {
  const a = moneyPaise(left);
  const b = moneyPaise(right);
  if (a == null || b == null) return null;
  return formatPaise(a + b);
}

export function minKnownMoney(values: readonly string[]): string | null {
  let best: bigint | null = null;
  for (const value of values) {
    const parsed = moneyPaise(value);
    if (parsed == null) return null;
    if (best == null || parsed < best) best = parsed;
  }
  return best == null ? null : formatPaise(best);
}
