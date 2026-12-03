/**
 * R06 commercial revenue, settlement, and management metrics.
 * One derivation. Accounting Workspace reads this module. Other dashboards must call it
 * rather than recompute these figures.
 *
 * Money uses the existing half-up-to-paise rule in roundMoney2.
 * A missing percentage or commitment is null. It is never treated as zero.
 */

import { roundMoney2 } from "@/lib/enterprise-accounting-invoice/amounts";
import { financialYearKeyFromCalendar } from "@/lib/enterprise-accounting-invoice/financial-year";

export const COMMERCIAL_MODE = "commercial" as const;
export const INVOICE_MODE = "invoice" as const;

export const COMMERCIAL_SETTLEMENT_STATUS = {
  draft: "draft",
  submitted: "submitted",
  rejected: "rejected",
  posted: "posted",
  voided: "voided",
} as const;

export type CommercialSettlementStatus =
  (typeof COMMERCIAL_SETTLEMENT_STATUS)[keyof typeof COMMERCIAL_SETTLEMENT_STATUS];

export const COMMERCIAL_RECEIVABLE_STATUS = {
  confirmationPending: "Confirmation Pending",
  revenuePending: "Revenue Pending",
  billingPending: "Billing Pending",
  paymentPending: "Payment Pending",
  partiallyPaid: "Partially Paid",
  closed: "Closed",
} as const;

export type CommercialReceivableStatus =
  (typeof COMMERCIAL_RECEIVABLE_STATUS)[keyof typeof COMMERCIAL_RECEIVABLE_STATUS];

export function isCommercialSettlementApprover(role: string | null | undefined): boolean {
  return role === "ADMIN" || role === "SUPER_ADMIN";
}

export function toPaise(value: number): number {
  return Math.round(roundMoney2(value) * 100);
}

export function fromPaise(paise: number): number {
  return roundMoney2(paise / 100);
}

/** Gross Commercial Revenue = actual disbursement × commission percent / 100. */
export function calculateGrossCommercialRevenue(
  disbursementAmount: number,
  commissionPercent: number,
): number {
  if (!Number.isFinite(disbursementAmount) || disbursementAmount < 0) {
    throw Object.assign(new Error("Actual disbursement amount is required and cannot be negative"), {
      code: "DISBURSEMENT_REQUIRED",
    });
  }
  if (!Number.isFinite(commissionPercent) || commissionPercent < 0) {
    throw Object.assign(new Error("Commission percentage is required and cannot be negative"), {
      code: "COMMISSION_PERCENT_REQUIRED",
    });
  }
  return roundMoney2((roundMoney2(disbursementAmount) * commissionPercent) / 100);
}

/**
 * Partner commitment is calculated once from the Opportunity's combined confirmed gross revenue.
 * Null percent means the obligation is absent, not zero.
 */
export function calculatePartnerPayoutCommitment(
  confirmedGrossAmounts: readonly number[],
  partnerSharePercent: number | null,
): number | null {
  if (partnerSharePercent == null) return null;
  if (!Number.isFinite(partnerSharePercent) || partnerSharePercent < 0) {
    throw Object.assign(new Error("Partner share percentage cannot be negative"), {
      code: "PARTNER_PERCENT_INVALID",
    });
  }
  const combined = confirmedGrossAmounts.reduce((sum, amount) => sum + toPaise(amount), 0);
  // The stored share remains Float. Rounding happens here, in paise, and does not change the column.
  return fromPaise(Math.round((combined * partnerSharePercent) / 100));
}

export function outstandingAfterPosted(confirmed: number, postedAmounts: readonly number[]): number {
  const posted = postedAmounts.reduce((sum, amount) => sum + toPaise(amount), 0);
  const remaining = toPaise(confirmed) - posted;
  if (remaining < 0) {
    throw Object.assign(new Error("Posted settlements exceed the confirmed obligation"), {
      code: "OBLIGATION_OVER_SETTLED",
    });
  }
  return fromPaise(remaining);
}

export function assertSettlementAmount(amount: number): number {
  if (!Number.isFinite(amount) || toPaise(amount) <= 0) {
    throw Object.assign(new Error("Settlement amount must be greater than zero"), {
      code: "SETTLEMENT_AMOUNT_INVALID",
    });
  }
  return fromPaise(toPaise(amount));
}

export function assertCanPostSettlement(outstanding: number, amount: number): void {
  const accepted = assertSettlementAmount(amount);
  if (toPaise(accepted) > toPaise(outstanding)) {
    throw Object.assign(new Error("Settlement exceeds outstanding commercial revenue"), {
      code: "OVER_SETTLEMENT",
    });
  }
}

export function settlementReducesOutstanding(status: string): boolean {
  return status === COMMERCIAL_SETTLEMENT_STATUS.posted;
}

export function commercialSettlementPayloadHash(parts: readonly string[]): string {
  return parts.map((part) => part.trim()).join("|");
}

export function resolveIdempotentReplay(
  existingHash: string | null,
  nextHash: string,
): "create" | "replay" | "conflict" {
  if (existingHash == null) return "create";
  return existingHash === nextHash ? "replay" : "conflict";
}

export function deriveCommercialReceivableStatus(input: {
  confirmationReceived: boolean;
  revenueConfirmed: boolean;
  billingPartyPresent: boolean;
  billingCompleted: boolean;
  confirmedGross: number | null;
  postedSettlementAmounts: readonly number[];
}): CommercialReceivableStatus {
  if (!input.confirmationReceived) return COMMERCIAL_RECEIVABLE_STATUS.confirmationPending;
  if (!input.revenueConfirmed || !input.billingPartyPresent || input.confirmedGross == null) {
    return COMMERCIAL_RECEIVABLE_STATUS.revenuePending;
  }
  if (!input.billingCompleted) return COMMERCIAL_RECEIVABLE_STATUS.billingPending;
  const posted = input.postedSettlementAmounts.reduce((sum, amount) => sum + toPaise(amount), 0);
  const gross = toPaise(input.confirmedGross);
  if (posted > gross) {
    throw Object.assign(new Error("Posted settlements exceed confirmed revenue"), {
      code: "OBLIGATION_OVER_SETTLED",
    });
  }
  if (posted <= 0 && gross > 0) return COMMERCIAL_RECEIVABLE_STATUS.paymentPending;
  if (posted > 0 && posted < gross) return COMMERCIAL_RECEIVABLE_STATUS.partiallyPaid;
  return COMMERCIAL_RECEIVABLE_STATUS.closed;
}

export function settlementPostingAllowed(status: CommercialReceivableStatus): boolean {
  return (
    status === COMMERCIAL_RECEIVABLE_STATUS.paymentPending ||
    status === COMMERCIAL_RECEIVABLE_STATUS.partiallyPaid
  );
}

export type CommercialCaseFact = {
  id: string;
  opportunityId: string | null;
  commercialMode: string | null;
  ownerUserId: string | null;
  productLabel: string | null;
  lenderName: string | null;
  disbursementDate: string | null;
  actualDisbursed: number | null;
  revenueConfirmed: boolean;
  confirmedGross: number | null;
  confirmationReceived: boolean;
};

export type PostedSettlementFact = {
  parentId: string;
  amount: number;
  settlementDate: string;
  postedBy: string | null;
};

export type OpportunityObligationFact = {
  opportunityId: string;
  partnerSharePercent: number | null;
  /** Null means no Advantage commitment. Zero is an explicit zero commitment. */
  advantageAmount: number | null;
};

export type CommercialManagementMetrics = {
  population: "commercial";
  totalBusinessDisbursed: number;
  revenuePendingConfirmation: number;
  revenuePendingConfirmationCount: number;
  grossCommercialRevenue: number;
  revenueSettled: number;
  revenueOutstanding: number;
  partnerPayoutCommitments: number | null;
  partnerPayoutsSettled: number;
  partnerPayoutsOutstanding: number | null;
  advantageCommitments: number | null;
  advantageSettlements: number;
  advantageOutstanding: number | null;
  netCommercialRevenue: number | null;
  netUnavailableReason: string | null;
  partnerShareAbsentCount: number;
  advantageAbsentCount: number;
  collectionEfficiency: number | null;
  collectionCohortGross: number;
  collectionCohortSettled: number;
  historical: {
    invoiceModeCases: number;
    taxableCommercialGross: number | null;
    casesWithoutReliableGross: number;
    invoiceReceiptsIncluded: false;
    limitation: string;
  };
};

function inRange(isoDate: string | null, from: string | null, to: string | null): boolean {
  if (!from && !to) return true;
  if (!isoDate) return false;
  const day = isoDate.slice(0, 10);
  if (from && day < from) return false;
  if (to && day > to) return false;
  return true;
}

function onOrBefore(isoDate: string | null, asOf: string | null): boolean {
  if (!asOf) return true;
  if (!isoDate) return false;
  return isoDate.slice(0, 10) <= asOf;
}

function sumAmounts(amounts: readonly number[]): number {
  return fromPaise(amounts.reduce((sum, amount) => sum + toPaise(amount), 0));
}

export function deriveCommercialManagementMetrics(input: {
  cases: readonly CommercialCaseFact[];
  revenueSettlements: readonly PostedSettlementFact[];
  partnerSettlements: readonly PostedSettlementFact[];
  advantageSettlements: readonly PostedSettlementFact[];
  opportunities: readonly OpportunityObligationFact[];
  periodFrom: string | null;
  periodTo: string | null;
  asOf: string | null;
  /** When set, a shared obligation that is not wholly inside the filter makes period net unavailable. */
  caseFilter?: (row: CommercialCaseFact) => boolean;
}): CommercialManagementMetrics {
  const filter = input.caseFilter ?? (() => true);
  const commercial = input.cases.filter(
    (row) => row.commercialMode === COMMERCIAL_MODE && filter(row),
  );
  const invoiceMode = input.cases.filter((row) => row.commercialMode !== COMMERCIAL_MODE);

  const disbursedRows = commercial.filter(
    (row) =>
      row.actualDisbursed != null &&
      inRange(row.disbursementDate, input.periodFrom, input.periodTo),
  );
  const pendingRows = commercial.filter(
    (row) => row.actualDisbursed != null && !row.revenueConfirmed,
  );
  const confirmedRows = commercial.filter(
    (row) =>
      row.revenueConfirmed &&
      row.confirmedGross != null &&
      inRange(row.disbursementDate, input.periodFrom, input.periodTo),
  );
  const outstandingRows = commercial.filter(
    (row) =>
      row.revenueConfirmed &&
      row.confirmedGross != null &&
      onOrBefore(row.disbursementDate, input.asOf),
  );
  const confirmedIds = new Set(confirmedRows.map((row) => row.id));
  const outstandingIds = new Set(outstandingRows.map((row) => row.id));
  const settledInPeriod = input.revenueSettlements.filter(
    (row) => confirmedIds.has(row.parentId) && inRange(row.settlementDate, input.periodFrom, input.periodTo),
  );
  const settledAsOf = input.revenueSettlements.filter(
    (row) => outstandingIds.has(row.parentId) && onOrBefore(row.settlementDate, input.asOf),
  );

  const opportunityById = new Map(input.opportunities.map((row) => [row.opportunityId, row]));
  const allCommercial = input.cases.filter((row) => row.commercialMode === COMMERCIAL_MODE);
  const periodOpportunityIds = new Set(
    confirmedRows.map((row) => row.opportunityId).filter((id): id is string => Boolean(id)),
  );

  let netUnavailableReason: string | null = null;
  for (const opportunityId of periodOpportunityIds) {
    const siblings = allCommercial.filter(
      (row) => row.opportunityId === opportunityId && row.revenueConfirmed && row.confirmedGross != null,
    );
    const spansPeriod = siblings.some(
      (row) => !inRange(row.disbursementDate, input.periodFrom, input.periodTo),
    );
    const spansFilter = siblings.some((row) => !filter(row));
    if ((input.periodFrom || input.periodTo) && spansPeriod) {
      netUnavailableReason = "OPPORTUNITY_SPANS_PERIOD";
    }
    if (spansFilter) netUnavailableReason = "OPPORTUNITY_SPANS_FILTER";
  }

  const partnerCommitments: number[] = [];
  const advantageCommitments: number[] = [];
  let partnerAbsent = 0;
  let advantageAbsent = 0;
  for (const opportunityId of periodOpportunityIds) {
    const siblings = allCommercial.filter(
      (row) => row.opportunityId === opportunityId && row.revenueConfirmed && row.confirmedGross != null,
    );
    const obligation = opportunityById.get(opportunityId);
    const partner = calculatePartnerPayoutCommitment(
      siblings.map((row) => row.confirmedGross ?? 0),
      obligation?.partnerSharePercent ?? null,
    );
    if (partner == null) partnerAbsent += 1;
    else partnerCommitments.push(partner);
    if (!obligation || obligation.advantageAmount == null) advantageAbsent += 1;
    else advantageCommitments.push(obligation.advantageAmount);
  }

  const partnerSettled = sumAmounts(
    input.partnerSettlements
      .filter((row) => periodOpportunityIds.has(row.parentId))
      .map((row) => row.amount),
  );
  const advantageSettled = sumAmounts(
    input.advantageSettlements
      .filter((row) => periodOpportunityIds.has(row.parentId))
      .map((row) => row.amount),
  );
  const opportunityCount = periodOpportunityIds.size;
  const partnerCommitmentTotal =
    netUnavailableReason || opportunityCount === 0 || partnerAbsent === opportunityCount
      ? null
      : sumAmounts(partnerCommitments);
  const advantageCommitmentTotal =
    netUnavailableReason || opportunityCount === 0 || advantageAbsent === opportunityCount
      ? null
      : sumAmounts(advantageCommitments);
  const gross = sumAmounts(confirmedRows.map((row) => row.confirmedGross ?? 0));
  const knownPartner = sumAmounts(partnerCommitments);
  const knownAdvantage = sumAmounts(advantageCommitments);
  const net = netUnavailableReason
    ? null
    : fromPaise(toPaise(gross) - toPaise(knownPartner) - toPaise(knownAdvantage));

  const cohort = confirmedRows.filter((row) => (row.confirmedGross ?? 0) > 0);
  const cohortIds = new Set(cohort.map((row) => row.id));
  const cohortSettled = sumAmounts(
    input.revenueSettlements
      .filter((row) => cohortIds.has(row.parentId) && onOrBefore(row.settlementDate, input.asOf))
      .map((row) => row.amount),
  );
  const cohortGross = sumAmounts(cohort.map((row) => row.confirmedGross ?? 0));

  const historicalTaxable = invoiceMode
    .map((row) => row.confirmedGross)
    .filter((amount): amount is number => amount != null);
  return {
    population: "commercial",
    totalBusinessDisbursed: sumAmounts(
      disbursedRows.map((row) => row.actualDisbursed ?? 0),
    ),
    revenuePendingConfirmation: sumAmounts(
      pendingRows.map((row) => row.actualDisbursed ?? 0),
    ),
    revenuePendingConfirmationCount: pendingRows.length,
    grossCommercialRevenue: gross,
    revenueSettled: sumAmounts(settledInPeriod.map((row) => row.amount)),
    revenueOutstanding: fromPaise(
      outstandingRows.reduce((sum, row) => sum + toPaise(row.confirmedGross ?? 0), 0) -
        settledAsOf.reduce((sum, row) => sum + toPaise(row.amount), 0),
    ),
    partnerPayoutCommitments: partnerCommitmentTotal,
    partnerPayoutsSettled: partnerSettled,
    partnerPayoutsOutstanding:
      partnerCommitmentTotal == null
        ? null
        : fromPaise(toPaise(partnerCommitmentTotal) - toPaise(partnerSettled)),
    advantageCommitments: advantageCommitmentTotal,
    advantageSettlements: advantageSettled,
    advantageOutstanding:
      advantageCommitmentTotal == null
        ? null
        : fromPaise(toPaise(advantageCommitmentTotal) - toPaise(advantageSettled)),
    netCommercialRevenue: net,
    netUnavailableReason,
    partnerShareAbsentCount: partnerAbsent,
    advantageAbsentCount: advantageAbsent,
    collectionEfficiency:
      cohortGross > 0
        ? Math.round((toPaise(cohortSettled) * 10000) / toPaise(cohortGross)) / 10000
        : null,
    collectionCohortGross: cohortGross,
    collectionCohortSettled: cohortSettled,
    historical: {
      invoiceModeCases: invoiceMode.length,
      taxableCommercialGross: historicalTaxable.length ? sumAmounts(historicalTaxable) : null,
      casesWithoutReliableGross: invoiceMode.length - historicalTaxable.length,
      invoiceReceiptsIncluded: false,
      limitation:
        "Historical invoice receipts include statutory amounts and are not added to commercial revenue settled.",
    },
  };
}

export function assessRevenueAdjustment(input: {
  previousGross: number;
  revisedGross: number;
  postedRevenue: number;
  previousPartnerCommitment: number | null;
  revisedPartnerCommitment: number | null;
  postedPartner: number;
}): { allowed: true } | { allowed: false; code: string } {
  if (toPaise(input.revisedGross) < toPaise(input.postedRevenue)) {
    return { allowed: false, code: "ADJUSTMENT_BELOW_POSTED_REVENUE" };
  }
  if (
    input.revisedPartnerCommitment != null &&
    toPaise(input.revisedPartnerCommitment) < toPaise(input.postedPartner)
  ) {
    return { allowed: false, code: "ADJUSTMENT_BELOW_POSTED_PARTNER" };
  }
  if (input.previousPartnerCommitment != null && input.revisedPartnerCommitment == null) {
    return { allowed: false, code: "PARTNER_COMMITMENT_REMOVED" };
  }
  return { allowed: true };
}

export function assessCommercialConversion(input: {
  commercialMode: string | null;
  activeInvoiceCount: number;
  postedPaymentCount: number;
  creditNoteCount: number;
  tdsRecorded: boolean;
  voidedPaymentCount?: number;
  historicalTaxRecorded?: boolean;
}): { eligible: true } | { eligible: false; reasons: string[] } {
  if (input.commercialMode === COMMERCIAL_MODE) return { eligible: true };
  const reasons: string[] = [];
  if (input.activeInvoiceCount > 0) reasons.push("ACTIVE_INVOICE");
  if (input.postedPaymentCount > 0) reasons.push("POSTED_INVOICE_PAYMENT");
  if (input.creditNoteCount > 0) reasons.push("CREDIT_NOTE");
  if (input.tdsRecorded) reasons.push("TDS_RECORDED");
  if ((input.voidedPaymentCount ?? 0) > 0) reasons.push("VOIDED_INVOICE_PAYMENT");
  if (input.historicalTaxRecorded) reasons.push("HISTORICAL_TAX");
  return reasons.length ? { eligible: false, reasons } : { eligible: true };
}

export function boundsForFinancialYearKey(
  financialYearKey: string,
  startMonth = 4,
): { from: string; to: string } {
  const match = /^(\d{4})-(\d{2})$/.exec(financialYearKey.trim());
  if (!match) {
    throw Object.assign(new Error("Financial year must look like 2025-26"), {
      code: "INVALID_FINANCIAL_YEAR",
    });
  }
  const startYear = Number(match[1]);
  const start = String(startMonth).padStart(2, "0");
  const endMonth = startMonth === 1 ? 12 : startMonth - 1;
  const endYear = startMonth === 1 ? startYear : startYear + 1;
  const endDay = new Date(Date.UTC(endYear, endMonth, 0)).getUTCDate();
  return {
    from: `${startYear}-${start}-01`,
    to: `${endYear}-${String(endMonth).padStart(2, "0")}-${String(endDay).padStart(2, "0")}`,
  };
}

export function financialYearKeyForIsoDate(
  isoDate: string,
  startMonth = 4,
): string {
  const [year, month] = isoDate.slice(0, 10).split("-").map(Number);
  return financialYearKeyFromCalendar(year, month, startMonth);
}

export function formatInr(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "Not confirmed";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatPercent(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "Not confirmed";
  return `${value}%`;
}
