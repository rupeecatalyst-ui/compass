/**
 * Case Workbench uses the same Accounting linkage as My Deals.
 * No database and no live records.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  deskConfirmationLabel,
  displayDealStage,
  filterDesk,
  groupDealsByOpportunity,
  mapRegistryDealToDeskInput,
  projectDeskDeals,
  systemDefaultDeskFilters,
  deskFilterCatalog,
} from "../src/lib/case-workbench/operational-desk.ts";
import { resolveMyDealsKanbanColumnId } from "../src/lib/my-deals/kanban-board.ts";

const handedOff = mapRegistryDealToDeskInput({
  id: "deal-vikas",
  primaryContactName: "Vikas Sukhwal",
  primaryCounterpartyName: "Central Bank of India",
  productLabel: "Home Loan",
  requestedAmount: 17500000,
  grossStage: "post_disbursement_confirmation",
  subStage: "confirmation_received",
  accountingCaseId: "acct-vikas",
  updatedAt: "2026-11-16T00:00:00.000Z",
});
assert.ok(handedOff);
assert.equal(handedOff.stageLabel, "Accounting");
assert.equal(handedOff.confirmationLabel, "Confirmation Received");
assert.equal(handedOff.grossStage, "post_disbursement_confirmation");

const pendingHandoff = mapRegistryDealToDeskInput({
  id: "deal-pending",
  primaryContactName: "Pending Customer",
  primaryCounterpartyName: "Lender",
  productLabel: "Home Loan",
  requestedAmount: 1000000,
  grossStage: "post_disbursement_confirmation",
  subStage: "confirmation_pending",
  accountingCaseId: "acct-pending",
  updatedAt: "2026-11-16T00:00:00.000Z",
});
assert.equal(pendingHandoff?.stageLabel, "Accounting");
assert.equal(pendingHandoff?.confirmationLabel, "Confirmation Pending");

const disbursed = mapRegistryDealToDeskInput({
  id: "deal-disbursed",
  primaryContactName: "Disbursed Customer",
  primaryCounterpartyName: "Lender",
  productLabel: "Home Loan",
  requestedAmount: 1000000,
  grossStage: "disbursed",
  subStage: "fully_disbursed",
  updatedAt: "2026-11-16T00:00:00.000Z",
});
assert.equal(disbursed?.stageLabel, "Disbursed");
assert.equal(disbursed?.confirmationLabel, null);

const confirmationWithoutHandoff = mapRegistryDealToDeskInput({
  id: "deal-open",
  primaryContactName: "Open Customer",
  primaryCounterpartyName: "Lender",
  productLabel: "Home Loan",
  requestedAmount: 1000000,
  grossStage: "post_disbursement_confirmation",
  subStage: "confirmation_pending",
  updatedAt: "2026-11-16T00:00:00.000Z",
});
assert.equal(confirmationWithoutHandoff?.stageLabel, "Post-Disbursement Confirmation");
assert.equal(confirmationWithoutHandoff?.confirmationLabel, "Confirmation Pending");
assert.equal(
  displayDealStage("post_disbursement_confirmation").label,
  "Post-Disbursement Confirmation",
);
assert.equal(deskConfirmationLabel("disbursed", "fully_disbursed"), null);

const catalog = deskFilterCatalog([]);
const filters = systemDefaultDeskFilters(catalog);
const grouped = groupDealsByOpportunity(projectDeskDeals([handedOff]));
const visible = filterDesk([], grouped, filters, catalog);
assert.equal(visible.groups[0]?.deals[0]?.stageLabel, "Accounting");
assert.equal(visible.groups[0]?.deals[0]?.grossStage, "post_disbursement_confirmation");

const kanbanRow = {
  lifecycleStatus: "won",
  lenderCaseStage: "post_disbursement_confirmation",
  subStage: "confirmation_received",
  status: "on_track",
  accountingCaseId: "acct-vikas",
};
assert.equal(resolveMyDealsKanbanColumnId(kanbanRow), "accounting");
assert.equal(
  resolveMyDealsKanbanColumnId({ ...kanbanRow, accountingCaseId: undefined, lenderCaseStage: "disbursed" }),
  "disbursed",
);
assert.equal(
  resolveMyDealsKanbanColumnId({
    ...kanbanRow,
    accountingCaseId: undefined,
    lenderCaseStage: "post_disbursement_confirmation",
  }),
  "post_disbursement_confirmation",
);

const root = new URL("../", import.meta.url);
const kanbanCard = readFileSync(
  new URL("src/components/catalyst-one/my-deals/my-deals-kanban-card.tsx", root),
  "utf8",
);
const invoice = readFileSync(
  new URL(
    "server/services/enterprise-accounting-invoice/enterprise-accounting-invoice.service.ts",
    root,
  ),
  "utf8",
);
assert.match(kanbanCard, /overflow-y-hidden/);
assert.ok(invoice.includes("CONFIRMATION_NOT_RECEIVED"));

console.log(
  JSON.stringify({
    ok: true,
    handedOffDisplaysAccounting: true,
    confirmationStaysSeparate: true,
    disbursedStaysDisbursed: true,
    confirmationWithoutCaseStaysLenderStage: true,
    kanbanRuleUnchanged: true,
    invoiceRuleUnchanged: true,
  }),
);
