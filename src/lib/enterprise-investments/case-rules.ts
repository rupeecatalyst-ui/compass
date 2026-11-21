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

export function assertTransactionTransition(input: {
  next: string;
  confirmationEvidence?: string | null;
}): InvestmentTransactionStatus {
  if (!INVESTMENT_TRANSACTION_STATUSES.includes(input.next as InvestmentTransactionStatus)) {
    throw new Error("Unknown investment transaction status.");
  }
  const next = input.next as InvestmentTransactionStatus;
  if (next === "confirmed_executed" && !input.confirmationEvidence?.trim()) {
    throw new Error("Confirmed execution requires external confirmation evidence.");
  }
  return next;
}

export function investmentCaseReference(sequence: number, now = new Date()): string {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  const day = String(now.getUTCDate()).padStart(2, "0");
  return `INV-${year}${month}${day}-${String(sequence).padStart(4, "0")}`;
}
