"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { MyDealsKanbanCard } from "@/components/catalyst-one/my-deals/my-deals-kanban-card";
import {
  MyDealsKanbanComposer,
  type MyDealsKanbanComposerKind,
} from "@/components/catalyst-one/my-deals/my-deals-kanban-composer";
import { MyDealsKanbanFieldsControl } from "@/components/catalyst-one/my-deals/my-deals-kanban-fields-control";
import { MyDealsKanbanStageFilter } from "@/components/catalyst-one/my-deals/my-deals-kanban-stage-filter";
import {
  MY_DEALS_KANBAN_COLUMN_WIDTH_PX,
  MY_DEALS_KANBAN_OPERATIONAL_DENSITY,
} from "@/constants/my-deals-kanban";
import type { MyDealsKanbanFieldId } from "@/constants/my-deals-kanban";
import { formatINRCompact } from "@/lib/format-currency";
import { enterpriseDealApiClient } from "@/lib/enterprise-deal/deal-api-client";
import { notifyLoanFilesUpdated } from "@/lib/loan-data-sync";
import { groupDealsForMyDealsKanban, resolveMyDealsKanbanColumnId } from "@/lib/my-deals/kanban-board";
import {
  assessKanbanDrop,
  kanbanDropAccepts,
  listKanbanDropChoices,
} from "@/lib/my-deals/kanban-drop";
import { postDisbursementApiClient } from "@/lib/post-disbursement-confirmation/client";
import type { DealRegistryRow } from "@/types/deal-registry";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export function MyDealsKanbanBoard({
  rows,
  selectedStageIds,
  visibleFieldIds,
  role,
  boardScrollLeft,
  columnScrollTops,
  onStageIdsChange,
  onFieldsApply,
  onScrollPersist,
  onOpenDeal,
  onOpenHref,
  actorSignedIn = false,
  onAccountingLinked,
}: {
  rows: DealRegistryRow[];
  selectedStageIds: string[];
  visibleFieldIds: MyDealsKanbanFieldId[];
  role?: string | null;
  boardScrollLeft: number;
  columnScrollTops: Record<string, number>;
  onStageIdsChange: (next: string[]) => void;
  onFieldsApply: (next: MyDealsKanbanFieldId[]) => void;
  onScrollPersist: (patch: {
    boardScrollLeft?: number;
    columnScrollTops?: Record<string, number>;
  }) => void;
  onOpenDeal: (row: DealRegistryRow) => void;
  onOpenHref: (href: string, row: DealRegistryRow) => void;
  actorSignedIn?: boolean;
  onAccountingLinked?: (dealId: string, accountingCaseId: string) => void;
}) {
  const boardRef = useRef<HTMLDivElement | null>(null);
  const columnRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const boardScrollRef = useRef(boardScrollLeft);
  const columnScrollRef = useRef(columnScrollTops);
  const onScrollPersistRef = useRef(onScrollPersist);
  const pendingScroll = useRef<{
    boardScrollLeft?: number;
    columnScrollTops?: Record<string, number>;
  } | null>(null);
  const scrollTimer = useRef<number | null>(null);
  const stageKey = selectedStageIds.join("|");
  onScrollPersistRef.current = onScrollPersist;
  const [composer, setComposer] = useState<{
    kind: MyDealsKanbanComposerKind;
    row: DealRegistryRow;
  } | null>(null);
  const [draggingRow, setDraggingRow] = useState<DealRegistryRow | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [settlementRow, setSettlementRow] = useState<DealRegistryRow | null>(null);
  const [menu, setMenu] = useState<{ row: DealRegistryRow; top: number; left: number } | null>(null);
  const dragRef = useRef<{
    row: DealRegistryRow;
    pointerId: number;
    x: number;
    y: number;
    moved: boolean;
  } | null>(null);
  const dragOverRef = useRef<string | null>(null);
  const suppressClick = useRef(false);

  const columns = useMemo(
    () => groupDealsForMyDealsKanban(rows, selectedStageIds),
    [rows, selectedStageIds],
  );
  const visibleFields = useMemo(() => new Set(visibleFieldIds), [visibleFieldIds]);

  useEffect(() => {
    const el = boardRef.current;
    if (el && Math.abs(el.scrollLeft - boardScrollRef.current) > 1) {
      el.scrollLeft = boardScrollRef.current;
    }
    for (const [id, top] of Object.entries(columnScrollRef.current)) {
      const column = columnRefs.current[id];
      if (!column || Math.abs(column.scrollTop - top) <= 1) continue;
      column.scrollTop = top;
    }
  }, [stageKey]);

  useEffect(() => {
    return () => {
      if (scrollTimer.current != null) window.clearTimeout(scrollTimer.current);
      if (pendingScroll.current) onScrollPersistRef.current(pendingScroll.current);
    };
  }, []);

  const scheduleScrollPersist = (patch: {
    boardScrollLeft?: number;
    columnScrollTops?: Record<string, number>;
  }) => {
    pendingScroll.current = { ...pendingScroll.current, ...patch };
    if (scrollTimer.current != null) window.clearTimeout(scrollTimer.current);
    scrollTimer.current = window.setTimeout(() => {
      scrollTimer.current = null;
      const next = pendingScroll.current;
      pendingScroll.current = null;
      if (next) onScrollPersistRef.current(next);
    }, 180);
  };

  const persistBoardScroll = () => {
    const el = boardRef.current;
    if (!el) return;
    if (Math.abs(el.scrollLeft - boardScrollRef.current) < 1) return;
    boardScrollRef.current = el.scrollLeft;
    scheduleScrollPersist({ boardScrollLeft: el.scrollLeft });
  };

  const persistColumnScroll = (id: string) => {
    const el = columnRefs.current[id];
    if (!el) return;
    const previous = columnScrollRef.current[id] ?? 0;
    if (Math.abs(el.scrollTop - previous) < 1) return;
    const next = { ...columnScrollRef.current, [id]: el.scrollTop };
    columnScrollRef.current = next;
    scheduleScrollPersist({ columnScrollTops: next });
  };

  const onBoardKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const el = boardRef.current;
    if (!el) return;
    if (event.key === "ArrowRight") {
      event.preventDefault();
      el.scrollBy({ left: MY_DEALS_KANBAN_COLUMN_WIDTH_PX, behavior: "smooth" });
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      el.scrollBy({ left: -MY_DEALS_KANBAN_COLUMN_WIDTH_PX, behavior: "smooth" });
    }
  };

  const dealKey = (row: DealRegistryRow) => row.enterpriseDealId || row.id;

  const columnFromPoint = (x: number, y: number): string | null => {
    for (const node of document.elementsFromPoint(x, y)) {
      if (!(node instanceof Element)) continue;
      const id = node.closest("[data-kanban-column]")?.getAttribute("data-kanban-column");
      if (id) return id;
    }
    return null;
  };

  const commitDrop = async (row: DealRegistryRow, targetColumnId: string) => {
    if (busyId) {
      setNotice("Wait for the current Deal update to finish.");
      return;
    }
    const decision = assessKanbanDrop(row, targetColumnId, { actorSignedIn });
    if (decision.kind === "same") return;
    if (decision.kind === "blocked") {
      setNotice(decision.message);
      return;
    }
    if (decision.kind === "settlement") {
      setSettlementRow(row);
      setNotice("Confirm Initiate Settlement. The Deal stays here until Accounting accepts the handoff.");
      return;
    }
    const dealId = row.enterpriseDealId?.trim() || row.id;
    if (busyId) return;
    setBusyId(dealId);
    setNotice(null);
    try {
      await enterpriseDealApiClient.transitionDeal(dealId, {
        rowVersion: row.rowVersion ?? 0,
        toGrossStage: decision.toGrossStage,
        reason: "my_deals_kanban_drag",
      });
      setNotice(`${row.borrowerName} is now ${decision.label}.`);
      notifyLoanFilesUpdated();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "The stage change was rejected. The Deal stayed in its column.");
    } finally {
      setBusyId(null);
    }
  };

  const confirmSettlement = async () => {
    const row = settlementRow;
    if (!row || busyId) return;
    const dealId = row.enterpriseDealId?.trim() || row.id;
    setBusyId(dealId);
    try {
      const result = await postDisbursementApiClient.initiateSettlement(dealId, row.rowVersion ?? 0);
      onAccountingLinked?.(dealId, result.accountingCaseId);
      setNotice(
        result.idempotentReplay
          ? `${row.borrowerName} was already handed to Accounting.`
          : `${row.borrowerName} is now Accounting. Outcome remains WON.`,
      );
      setSettlementRow(null);
      notifyLoanFilesUpdated();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Initiate Settlement was rejected. The Deal stayed in its column.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      className="flex min-h-0 flex-1 flex-col overflow-hidden"
      data-surface="my-deals-kanban"
      data-density={MY_DEALS_KANBAN_OPERATIONAL_DENSITY}
    >
      <div className="shrink-0 border-b border-zinc-800 px-2 py-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <MyDealsKanbanStageFilter
            selectedStageIds={selectedStageIds}
            onChange={onStageIdsChange}
          />
          <div className="ml-auto shrink-0">
            <MyDealsKanbanFieldsControl
              role={role}
              selectedFieldIds={visibleFieldIds}
              onApply={onFieldsApply}
            />
          </div>
        </div>
        {notice ? (
          <p role="status" className="px-1 pt-1 text-[11px] leading-snug text-zinc-100">
            {notice}
          </p>
        ) : null}
      </div>

      {selectedStageIds.length === 0 ? (
        <div className="flex flex-1 items-center justify-center px-6 py-16 text-center">
          <div>
            <p className="text-sm font-medium text-zinc-100">No stages selected</p>
            <p className="mt-1 max-w-md text-[12px] text-zinc-500">
              Choose one or more stages above to render Deal columns. Restore Default to return
              to the operational loan pipeline.
            </p>
          </div>
        </div>
      ) : (
        <div
          ref={boardRef}
          tabIndex={0}
          role="region"
          aria-label="Loan Deal Kanban"
          onScroll={persistBoardScroll}
          onKeyDown={onBoardKeyDown}
          className="flex min-h-0 flex-1 touch-pan-x gap-2 overflow-x-auto overflow-y-hidden px-2 py-1 outline-none [overflow-anchor:none]"
          style={{ WebkitOverflowScrolling: "touch" }}
        >
          {columns.map((col) => {
            const overDecision =
              draggingRow && dragOverId === col.column.id
                ? assessKanbanDrop(draggingRow, col.column.id, { actorSignedIn })
                : null;
            const dropOpen = overDecision ? kanbanDropAccepts(overDecision) : false;
            return (
            <section
              key={col.column.id}
              data-kanban-column={col.column.id}
              aria-dropeffect={draggingRow ? (dropOpen ? "move" : "none") : undefined}
              className={cn(
                "flex min-h-0 shrink-0 flex-col rounded-lg border border-zinc-800 bg-zinc-950/40",
                dropOpen && "ring-2 ring-teal-300",
                draggingRow && dragOverId === col.column.id && !dropOpen && "ring-1 ring-zinc-600",
              )}
              style={{ width: MY_DEALS_KANBAN_COLUMN_WIDTH_PX }}
            >
              <header className="sticky top-0 z-10 border-b border-zinc-800 bg-zinc-950/95 px-2 py-1 backdrop-blur">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="min-w-0 truncate text-[12px] font-semibold text-zinc-100">
                    {col.column.label}
                  </h2>
                  <span className="shrink-0 tabular-nums text-[11px] text-zinc-400">
                    {col.dealCount}
                    <span className="ml-1.5 font-medium text-teal-200">
                      {formatINRCompact(col.combinedLoanValue)}
                    </span>
                  </span>
                </div>
              </header>
              <div
                ref={(node) => {
                  columnRefs.current[col.column.id] = node;
                }}
                onScroll={() => persistColumnScroll(col.column.id)}
                className={cn(
                  "min-h-0 flex-1 space-y-1.5 overflow-y-auto overflow-x-hidden p-1.5 [overflow-anchor:none] [scrollbar-gutter:stable]",
                )}
              >
                {col.deals.length === 0 ? (
                  <p className="px-1 py-6 text-center text-[11px] text-zinc-500">No deals</p>
                ) : (
                  col.deals.map((row) => {
                    const choices = listKanbanDropChoices(row, selectedStageIds, { actorSignedIn });
                    const source = resolveMyDealsKanbanColumnId(row);
                    const other = selectedStageIds.find((id) => id !== source);
                    const blocked = other
                      ? assessKanbanDrop(row, other, { actorSignedIn })
                      : null;
                    return (
                    <MyDealsKanbanCard
                      key={dealKey(row)}
                      row={row}
                      columnId={col.column.id}
                      visibleFields={visibleFields}
                      moveEnabled={choices.length > 0 && busyId == null}
                      moveTitle={
                        choices.length > 0
                          ? "Drag to an eligible stage, or press to choose a stage"
                          : blocked && blocked.kind === "blocked"
                            ? blocked.message
                            : "No other stage is on the board."
                      }
                      dragging={draggingRow ? dealKey(draggingRow) === dealKey(row) : false}
                      onGripPointerDown={(event) => {
                        if (event.button !== 0 || choices.length === 0) return;
                        dragRef.current = {
                          row,
                          pointerId: event.pointerId,
                          x: event.clientX,
                          y: event.clientY,
                          moved: false,
                        };
                        event.currentTarget.setPointerCapture(event.pointerId);
                      }}
                      onGripPointerMove={(event) => {
                        const session = dragRef.current;
                        if (!session || session.pointerId !== event.pointerId || dealKey(session.row) !== dealKey(row)) return;
                        const distance = Math.hypot(event.clientX - session.x, event.clientY - session.y);
                        if (!session.moved && distance < 10) return;
                        session.moved = true;
                        suppressClick.current = true;
                        setMenu(null);
                        setDraggingRow(row);
                        const over = columnFromPoint(event.clientX, event.clientY);
                        dragOverRef.current = over;
                        setDragOverId(over);
                      }}
                      onGripPointerUp={(event) => {
                        const session = dragRef.current;
                        if (!session || session.pointerId !== event.pointerId) return;
                        const target = dragOverRef.current;
                        const moved = session.moved;
                        dragRef.current = null;
                        dragOverRef.current = null;
                        setDraggingRow(null);
                        setDragOverId(null);
                        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                          event.currentTarget.releasePointerCapture(event.pointerId);
                        }
                        if (moved && target) void commitDrop(session.row, target);
                      }}
                      onGripClick={() => {
                        if (suppressClick.current) {
                          suppressClick.current = false;
                          return;
                        }
                        const button = document.activeElement;
                        const rect = button instanceof HTMLElement ? button.getBoundingClientRect() : null;
                        setMenu({
                          row,
                          top: (rect?.bottom ?? 80) + 4,
                          left: rect?.left ?? 16,
                        });
                      }}
                      onOpenDeal={onOpenDeal}
                      onOpenHref={(href) => onOpenHref(href, row)}
                      onComposer={(kind, deal) => setComposer({ kind, row: deal })}
                    />
                    );
                  })
                )}
              </div>
            </section>
            );
          })}
        </div>
      )}

      <MyDealsKanbanComposer
        kind={composer?.kind ?? null}
        row={composer?.row ?? null}
        onClose={() => setComposer(null)}
      />
      {menu && typeof document !== "undefined"
        ? createPortal(
            <div
              role="menu"
              aria-label={`Move ${menu.row.borrowerName}`}
              className="fixed z-50 max-h-64 w-56 overflow-y-auto rounded-md border border-zinc-700 bg-zinc-950 p-1 shadow-lg"
              style={{ top: menu.top, left: menu.left }}
              onKeyDown={(event) => {
                if (event.key === "Escape") setMenu(null);
              }}
            >
              {listKanbanDropChoices(menu.row, selectedStageIds, { actorSignedIn }).map((choice) => (
                <button
                  key={choice.columnId}
                  type="button"
                  role="menuitem"
                  className="block w-full rounded px-2 py-1 text-left text-[12px] text-zinc-100 hover:bg-zinc-800"
                  onClick={() => {
                    const next = menu.row;
                    setMenu(null);
                    void commitDrop(next, choice.columnId);
                  }}
                >
                  {choice.kind === "settlement" ? "Initiate Settlement" : choice.label}
                </button>
              ))}
              <button
                type="button"
                className="mt-1 block w-full rounded px-2 py-1 text-left text-[11px] text-zinc-400 hover:bg-zinc-900"
                onClick={() => setMenu(null)}
              >
                Cancel
              </button>
            </div>,
            document.body,
          )
        : null}
      <Dialog open={Boolean(settlementRow)} onOpenChange={(open) => !open && setSettlementRow(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Initiate Settlement</DialogTitle>
            <DialogDescription>
              {settlementRow
                ? `${settlementRow.borrowerName} is fully disbursed. Confirming creates or links the Accounting Case and marks the Deal WON. Lender confirmation stays separate.`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setSettlementRow(null)} disabled={Boolean(busyId)}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void confirmSettlement()} disabled={Boolean(busyId)}>
              Initiate Settlement
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
