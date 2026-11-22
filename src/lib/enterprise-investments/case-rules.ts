export const INVESTMENT_CASE_STATUSES = [
  "draft",
  "discovery_complete",
  "recommendation_draft",
  "presentation_prepared",
  "in_progress",
  "closed",
] as const;

export type InvestmentCaseStatus = (typeof INVESTMENT_CASE_STATUSES)[number];

export const INVESTMENT_TRANSACTION_STATUSES = [
  "proposed",
  "customer_interested",
  "customer_consented",
  "processing",
  "submitted",
  "confirmed_executed",
  "rejected",
  "cancelled",
] as const;

export type InvestmentTransactionStatus = (typeof INVESTMENT_TRANSACTION_STATUSES)[number];

export const RECOMMENDATION_APPROVAL_BLOCK =
  "Live scheme recommendations stay draft until a suitability and distribution framework is approved.";

export const PRESENTATION_DELIVERY_BLOCK =
  "Customer presentation email is not sent in this phase.";

const TRANSACTION_TRANSITIONS: Record<InvestmentTransactionStatus, readonly InvestmentTransactionStatus[]> = {
  proposed: ["customer_interested", "rejected", "cancelled"],
  customer_interested: ["customer_consented", "rejected", "cancelled"],
  customer_consented: ["processing", "rejected", "cancelled"],
  processing: ["submitted", "rejected", "cancelled"],
  submitted: ["confirmed_executed", "rejected", "cancelled"],
  confirmed_executed: [],
  rejected: [],
  cancelled: [],
};

export type SuppliedExecutionEvidence = {
  transactionReference: string;
  confirmationDate: string;
  channel: string;
  confirmingEmployeeId: string;
  evidenceStatus: "supplied";
};

export function assertStructuredExecutionEvidence(evidence: unknown): SuppliedExecutionEvidence {
  if (!evidence || typeof evidence !== "object") {
    throw new Error("Confirmed execution requires structured confirmation evidence.");
  }
  const row = evidence as Record<string, unknown>;
  if (row.evidenceStatus === "independently_verified") {
    throw new Error("Independent verification of execution evidence is not available.");
  }
  const transactionReference = String(row.transactionReference ?? "").trim();
  const confirmationDate = String(row.confirmationDate ?? "").trim();
  const channel = String(row.channel ?? "").trim();
  const confirmingEmployeeId = String(row.confirmingEmployeeId ?? "").trim();
  if (
    row.evidenceStatus !== "supplied" ||
    !transactionReference ||
    !/^\d{4}-\d{2}-\d{2}$/.test(confirmationDate) ||
    !channel ||
    !confirmingEmployeeId
  ) {
    throw new Error("Confirmed execution requires a transaction reference, confirmation date, channel, confirming employee, and supplied evidence status.");
  }
  return { transactionReference, confirmationDate, channel, confirmingEmployeeId, evidenceStatus: "supplied" };
}

export function assertTransactionTransition(input: {
  current?: string | null;
  next: string;
  confirmationEvidence?: string | null;
  evidence?: unknown;
}): InvestmentTransactionStatus {
  if (!INVESTMENT_TRANSACTION_STATUSES.includes(input.next as InvestmentTransactionStatus)) {
    throw new Error("Unknown investment transaction status.");
  }
  const next = input.next as InvestmentTransactionStatus;
  if (next === "confirmed_executed") {
    if (input.confirmationEvidence?.trim() && !input.evidence) {
      throw new Error("Confirmed execution requires structured confirmation evidence.");
    }
    assertStructuredExecutionEvidence(input.evidence);
  }
  if (input.current) {
    if (!INVESTMENT_TRANSACTION_STATUSES.includes(input.current as InvestmentTransactionStatus)) {
      throw new Error("Unknown investment transaction status.");
    }
    const allowed = TRANSACTION_TRANSITIONS[input.current as InvestmentTransactionStatus];
    if (!allowed.includes(next)) {
      throw new Error(`Cannot move an investment transaction from ${input.current} to ${next}.`);
    }
  } else if (next !== "proposed") {
    throw new Error("Current transaction status is required.");
  }
  return next;
}

function assertAllocationGroup(input: {
  label: string;
  cap?: string | null;
  lines: Array<{ allocationAmount: string; allocationPercent?: string | null }>;
}): void {
  const percents = input.lines.map((line) => Number(line.allocationPercent ?? ""));
  if (percents.some((value) => Number.isFinite(value))) {
    if (percents.some((value) => !Number.isFinite(value) || value < 0)) {
      throw new Error(`${input.label} allocation percent must be a non-negative number when supplied.`);
    }
    const percentTotal = percents.reduce((sum, value) => sum + value, 0);
    if (percentTotal > 100.01) throw new Error(`${input.label} allocation percentages cannot exceed 100.`);
  }
  const cap = Number(input.cap ?? "");
  if (!Number.isFinite(cap) || cap <= 0) return;
  const amounts = input.lines.map((line) => Number(line.allocationAmount));
  if (amounts.some((value) => !Number.isFinite(value) || value < 0)) {
    throw new Error(`${input.label} allocation amount must be a non-negative number.`);
  }
  const amountTotal = amounts.reduce((sum, value) => sum + value, 0);
  if (amountTotal - cap > 0.01) {
    throw new Error(`${input.label} allocations cannot exceed the amount for that investment mode.`);
  }
}

export function assertDraftAllocation(input: {
  requirementAmount?: string | null;
  sipAmount?: string | null;
  lines: Array<{ allocationAmount: string; allocationPercent?: string | null; investmentMode?: string | null }>;
}): void {
  if (input.lines.length === 0) throw new Error("A draft recommendation needs at least one scheme line.");
  const lumpSum = input.lines.filter((line) => line.investmentMode === "lump_sum");
  const sip = input.lines.filter((line) => line.investmentMode === "sip");
  if (lumpSum.length > 0 || sip.length > 0) {
    if (lumpSum.length > 0) assertAllocationGroup({ label: "Lump-sum", cap: input.requirementAmount, lines: lumpSum });
    if (sip.length > 0) assertAllocationGroup({ label: "SIP", cap: input.sipAmount ?? input.requirementAmount, lines: sip });
    return;
  }
  assertAllocationGroup({ label: "Proposed", cap: input.requirementAmount, lines: input.lines });
}

export function investmentCaseReference(sequence: number, now = new Date()): string {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  const day = String(now.getUTCDate()).padStart(2, "0");
  return `INV-${year}${month}${day}-${String(sequence).padStart(4, "0")}`;
}
