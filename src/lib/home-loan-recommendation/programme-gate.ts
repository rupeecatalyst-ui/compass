import {
  isPublishedCommercialProgram,
  isSyntheticCertificationProgramme,
} from "@/lib/enterprise-lender-registry/program-architecture";
import { recommendationProductCodesEquivalent } from "@/lib/product-recommendation/product-code";

export type ProgrammeGateInput = {
  isDeleted?: boolean | null;
  enabled?: boolean | null;
  isLivePublished?: boolean | null;
  publicationState?: string | null;
  completenessState?: string | null;
  approvalStatus?: string | null;
  lifecycleStatus?: string | null;
  status?: string | null;
  effectiveFrom?: Date | string | null;
  effectiveUntil?: Date | string | null;
  suspendedByOverride?: boolean;
  calculationComplete?: boolean;
  code?: string | null;
  lenderCode?: string | null;
};

export type ProgrammeGateResult = {
  passed: boolean;
  reasons: string[];
};

/** Prisma LenderProgramLifecycleStatus. "published" is not a member of this enum. */
export const CUSTOMER_PROGRAMME_LIFECYCLE_STATUS = "active" as const;

export function customerProgrammeInventoryFilter() {
  return {
    isDeleted: false as const,
    enabled: true as const,
    lifecycleStatus: CUSTOMER_PROGRAMME_LIFECYCLE_STATUS,
  };
}

/** Customer journey inventory is limited to the product being assessed. Ranking is unchanged. */
export function programmeMatchesCustomerProduct(
  programmeProductCode: string | null | undefined,
  customerProductCode: string,
): boolean {
  return recommendationProductCodesEquivalent(programmeProductCode, customerProductCode);
}

const BUSINESS_UTC_OFFSET = "+05:30";

function parsedInstant(value: Date | string): Date | null {
  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function dateOnlyCalendar(value: Date | string, parsed: Date): string | null {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) return value.trim();
  if (
    parsed.getUTCHours() === 0
    && parsed.getUTCMinutes() === 0
    && parsed.getUTCSeconds() === 0
    && parsed.getUTCMilliseconds() === 0
  ) {
    return parsed.toISOString().slice(0, 10);
  }
  return null;
}

/** Date-only activation dates take effect at the start of that calendar date in India. */
function effectiveFromInstant(value: Date | string): Date | null {
  const parsed = parsedInstant(value);
  if (!parsed) return null;
  const calendar = dateOnlyCalendar(value, parsed);
  return calendar ? new Date(`${calendar}T00:00:00${BUSINESS_UTC_OFFSET}`) : parsed;
}

/** Date-only end dates remain available through that calendar date in India. */
function effectiveUntilInstant(value: Date | string): Date | null {
  const parsed = parsedInstant(value);
  if (!parsed) return null;
  const calendar = dateOnlyCalendar(value, parsed);
  return calendar ? new Date(`${calendar}T23:59:59.999${BUSINESS_UTC_OFFSET}`) : parsed;
}

export function isProgrammeAvailableForPublicRecommendation(
  program: ProgrammeGateInput,
  now = new Date(),
): ProgrammeGateResult {
  const reasons: string[] = [];
  if (!isPublishedCommercialProgram(program)) {
    reasons.push("Programme is not approved, complete and live-published.");
  }
  if (isSyntheticCertificationProgramme(program)) {
    reasons.push("Synthetic certification programmes are excluded from business recommendations.");
  }
  if (program.suspendedByOverride) {
    reasons.push("Programme is suspended by an active recommendation override.");
  }
  if (program.calculationComplete === false) {
    reasons.push("Programme does not contain sufficient verified data for the required calculation.");
  }
  const from = program.effectiveFrom ? effectiveFromInstant(program.effectiveFrom) : null;
  const until = program.effectiveUntil ? effectiveUntilInstant(program.effectiveUntil) : null;
  if (from && from.getTime() > now.getTime()) {
    reasons.push("Programme effective-from date is in the future.");
  }
  if (until && until.getTime() < now.getTime()) {
    reasons.push("Programme effective period has ended.");
  }
  return { passed: reasons.length === 0, reasons };
}
