import { compareExactDecimal, parseExactPercent, type ExactDecimal } from "@/lib/product-programme-operations/money";
import type { CommercialMark } from "@/lib/commercial-intelligence/bands";
import { addExactMarks } from "@/lib/commercial-intelligence/exact-marks";

export type CommercialScore =
  | { status: "complete"; matchPercentExact: ExactDecimal; scoringConfigurationId?: string; scoringVersion?: number }
  | { status: "pending"; reason: string }
  | { status: "fails_mandatory"; reason: string }
  | { status: "invalid"; reason: string };

/**
 * Sums only scored marks. A pending, failed, or invalid component withholds the match percent.
 * Not-applicable components contribute nothing and are not redistributed.
 */
export function composeCommercialScore(parts: readonly CommercialMark[]): CommercialScore {
  const applicable = parts.filter((part) => part.status !== "not_applicable");
  const invalid = applicable.find((part) => part.status === "invalid");
  if (invalid && invalid.status === "invalid") return { status: "invalid", reason: invalid.reason };
  const failed = applicable.find((part) => part.status === "fails_mandatory");
  if (failed && failed.status === "fails_mandatory") return { status: "fails_mandatory", reason: failed.reason };
  const pending = applicable.find((part) => part.status === "pending");
  if (pending && pending.status === "pending") return { status: "pending", reason: pending.reason };
  if (applicable.length === 0) return { status: "pending", reason: "NO_SCORABLE_COMPONENT" };
  const marks = applicable.flatMap((part) => (part.status === "scored" ? [part.marks] : []));
  if (marks.length !== applicable.length) return { status: "pending", reason: "INCOMPLETE_SCORE" };
  const total = addExactMarks(marks);
  const cap = parseExactPercent("100", "cap");
  if (!total || !cap) return { status: "invalid", reason: "MARK_UNREADABLE" };
  if (compareExactDecimal(total, cap) > 0) return { status: "invalid", reason: "SCORE_EXCEEDS_WEIGHTS" };
  return { status: "complete", matchPercentExact: total };
}

export function matchPercentOrNull(score: CommercialScore): ExactDecimal | null {
  return score.status === "complete" ? score.matchPercentExact : null;
}
