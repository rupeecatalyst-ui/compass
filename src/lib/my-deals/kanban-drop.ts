/**
 * My Deals Kanban drop preview.
 * The Enterprise Deal transition endpoint remains the writer.
 * This module only decides which drops may call that endpoint.
 */
import { MY_DEALS_KANBAN_ACCOUNTING_COLUMN_ID, MY_DEALS_KANBAN_COLUMN_BY_ID } from "@/constants/my-deals-kanban";
import { resolveMyDealsKanbanColumnId } from "@/lib/my-deals/kanban-board";
import { assessSettlementHandoff } from "@/lib/post-disbursement-confirmation/settlement-handoff";
import type { LenderCaseStage } from "@/types/catalyst-one";
import type { DealRegistryRow } from "@/types/deal-registry";

const OPERATIONAL = new Set<LenderCaseStage>([
  "identified",
  "prelogin",
  "logged_in_wip",
  "soft_approved",
  "final_approved",
  "closure_wip",
]);

const DISBURSEMENT_MESSAGE =
  "Disbursement date, amount, and sub-stage are recorded in Deal Workspace. Dragging into Disbursed does not mark the Deal Fully Disbursed.";

const CONFIRMATION_MESSAGE =
  "Post-Disbursement Confirmation is not a drag destination. Initiate Settlement after full disbursement. Lender confirmation stays a separate step.";

const LOST_HOLD_MESSAGE =
  "Lost and Hold need a reason in Deal Workspace. Dragging does not record that reason.";

export type KanbanDropDecision =
  | { kind: "same" }
  | { kind: "transition"; toGrossStage: LenderCaseStage; label: string }
  | { kind: "settlement"; label: string }
  | { kind: "blocked"; message: string };

export function kanbanDropAccepts(decision: KanbanDropDecision): boolean {
  return decision.kind === "transition" || decision.kind === "settlement";
}

function columnLabel(columnId: string): string {
  return MY_DEALS_KANBAN_COLUMN_BY_ID[columnId]?.label ?? columnId;
}

function sourceLock(columnId: string): string | null {
  if (columnId === MY_DEALS_KANBAN_ACCOUNTING_COLUMN_ID) {
    return "This Deal is already in Accounting. Dragging does not reverse WON or the linked Accounting Case.";
  }
  if (columnId === "lost" || columnId === "rejected") {
    return "A Lost Deal cannot change stage from My Deals.";
  }
  if (columnId === "post_disbursement_confirmation") {
    return "Confirmation stays on this Deal. Use Confirmation Received in Deal Workspace. Dragging does not record lender confirmation.";
  }
  if (columnId === "cancelled" || columnId === "completed") {
    return "This outcome cannot be changed by dragging.";
  }
  return null;
}

function requireVersion(row: DealRegistryRow): KanbanDropDecision | null {
  const dealId = row.enterpriseDealId?.trim() || row.id?.trim();
  if (!dealId) {
    return { kind: "blocked", message: "This card has no Enterprise Deal id. Open Deal Workspace." };
  }
  if (row.rowVersion == null) {
    return { kind: "blocked", message: "Refresh My Deals before moving this Deal." };
  }
  return null;
}

export function assessKanbanDrop(
  row: DealRegistryRow,
  targetColumnId: string,
  options?: { actorSignedIn?: boolean },
): KanbanDropDecision {
  const source = resolveMyDealsKanbanColumnId(row);
  if (source === targetColumnId) return { kind: "same" };

  if (options?.actorSignedIn === false) {
    return { kind: "blocked", message: "Sign in before moving a Deal." };
  }

  const locked = sourceLock(source);
  if (locked) return { kind: "blocked", message: locked };

  if (targetColumnId === MY_DEALS_KANBAN_ACCOUNTING_COLUMN_ID) {
    const eligibility = assessSettlementHandoff({
      grossStage: row.lenderCaseStage,
      subStage: row.subStage,
      lifecycleStatus: row.lifecycleStatus,
      fulfilledAmount: row.disbursedAmount,
      approvedAmount: row.sanctionAmount,
      hasAccountingCase: Boolean(row.accountingCaseId?.trim()),
    });
    if (!eligibility.eligible) return { kind: "blocked", message: eligibility.message };
    return requireVersion(row) ?? { kind: "settlement", label: columnLabel(targetColumnId) };
  }

  if (targetColumnId === "disbursed") {
    return { kind: "blocked", message: DISBURSEMENT_MESSAGE };
  }
  if (targetColumnId === "post_disbursement_confirmation") {
    return { kind: "blocked", message: CONFIRMATION_MESSAGE };
  }
  if (targetColumnId === "lost" || targetColumnId === "hold" || targetColumnId === "rejected") {
    return { kind: "blocked", message: LOST_HOLD_MESSAGE };
  }
  if (targetColumnId === "cancelled" || targetColumnId === "completed") {
    return {
      kind: "blocked",
      message: `${columnLabel(targetColumnId)} is not a Deal stage you can drag into.`,
    };
  }

  const target = MY_DEALS_KANBAN_COLUMN_BY_ID[targetColumnId]?.lenderStage;
  if (!target || !OPERATIONAL.has(target)) {
    return { kind: "blocked", message: "That column is not an eligible Deal stage." };
  }

  if (source === "disbursed") {
    return {
      kind: "blocked",
      message: "A Disbursed Deal moves to Accounting with Initiate Settlement. Dragging does not change the disbursement.",
    };
  }

  if (source === "hold" || OPERATIONAL.has(source as LenderCaseStage)) {
    return requireVersion(row) ?? {
      kind: "transition",
      toGrossStage: target,
      label: columnLabel(targetColumnId),
    };
  }

  return { kind: "blocked", message: "That move is not available from this column." };
}

export function listKanbanDropChoices(
  row: DealRegistryRow,
  columnIds: readonly string[],
  options?: { actorSignedIn?: boolean },
): Array<{ columnId: string; label: string; kind: "transition" | "settlement" }> {
  const choices: Array<{ columnId: string; label: string; kind: "transition" | "settlement" }> = [];
  for (const columnId of columnIds) {
    const decision = assessKanbanDrop(row, columnId, options);
    if (decision.kind === "transition" || decision.kind === "settlement") {
      choices.push({ columnId, label: decision.label, kind: decision.kind });
    }
  }
  return choices;
}
