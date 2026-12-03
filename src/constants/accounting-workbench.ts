/**
 * CO-SPRINT-097 — Accounting Workspace workbench navigation (architecture SSOT).
 *
 * Catalyst One Workspace Standard:
 *   Accounting Workspace (module)
 *     → Workbenches (operational surfaces)
 *       → Screens / lanes (e.g. Invoice Management inside Invoice Workbench)
 *
 * Invoice Management must never be the identity of the Accounting module.
 */

export type AccountingWorkbenchId =
  | "dashboard"
  | "revenue_accounts"
  | "partner_payouts"
  | "customer_advantage"
  | "invoices"
  | "receivables"
  | "payouts"
  | "collections"
  | "gst_tax"
  | "invoice_party_master"
  | "payee_master"
  | "notes";

export interface AccountingWorkbenchDef {
  id: AccountingWorkbenchId;
  /** Short label for the workbench navigation band. */
  label: string;
  description: string;
}

export const ACCOUNTING_WORKBENCHES: readonly AccountingWorkbenchDef[] = [
  { id: "dashboard", label: "Overview", description: "Commercial disbursement, revenue, and settlement position" },
  { id: "revenue_accounts", label: "Revenue Accounts", description: "One revenue account for each Accounting Case" },
  { id: "partner_payouts", label: "Partner Payouts", description: "Opportunity-level partner payout commitments and settlements" },
  { id: "customer_advantage", label: "Customer Advantage", description: "Opportunity-level Advantage commitments and settlements" },
  { id: "invoice_party_master", label: "Billing Parties", description: "Billing party master" },
] as const;

export const HISTORICAL_ACCOUNTING_WORKBENCHES: readonly AccountingWorkbenchDef[] = [
  { id: "invoices", label: "Historical invoices", description: "Issued invoices, payments, and credit notes" },
  { id: "receivables", label: "Historical receivables", description: "Invoice outstanding" },
  { id: "payouts", label: "Historical receipts", description: "Inbound invoice receipts" },
  { id: "collections", label: "Historical collections", description: "Invoice collection activity" },
  { id: "gst_tax", label: "Historical tax", description: "Historical GST and TDS records" },
] as const;

export const DEFAULT_ACCOUNTING_WORKBENCH: AccountingWorkbenchId = "dashboard";

/** Invoice Workbench lane filters — maps onto existing invoice/payment statuses. */
export type InvoiceWorkbenchLane =
  | "all"
  | "draft"
  | "generated"
  | "sent"
  | "paid"
  | "cancelled"
  | "credit_notes";

export const INVOICE_WORKBENCH_LANES: readonly {
  id: InvoiceWorkbenchLane;
  label: string;
}[] = [
  { id: "all", label: "All" },
  { id: "draft", label: "Draft Invoices" },
  { id: "generated", label: "Generated Invoices" },
  { id: "sent", label: "Sent" },
  { id: "paid", label: "Paid" },
  { id: "cancelled", label: "Cancelled" },
  { id: "credit_notes", label: "Credit Notes" },
] as const;
