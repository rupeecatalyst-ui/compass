"use client";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { QuickLodRow } from "@/lib/document-center/quick-lod";

const GROUP_ORDER = ["company", "applicant", "shared", "transaction"] as const;

export function QuickLodDocumentList({
  rows,
  onUpload,
  onView,
}: {
  rows: QuickLodRow[];
  onUpload: (typeRef: string, label: string) => void;
  onView: (typeRef: string, label: string) => void;
}) {
  if (!rows.length) {
    return (
      <p className="rounded-xl border border-dashed border-border/70 px-3 py-4 text-sm text-muted-foreground">
        Generate the List of Documents to see every required document here.
      </p>
    );
  }

  return (
    <div className="space-y-3" data-surface="quick-lod-document-list">
      {GROUP_ORDER.map((groupId) => {
        const groupRows = rows.filter((row) => row.groupId === groupId);
        if (!groupRows.length) return null;
        const namedGroups = [...new Set(groupRows.map((row) => row.groupLabel))];
        return namedGroups.map((groupLabel) => {
          const namedRows = groupRows.filter((row) => row.groupLabel === groupLabel);
          return (
          <section key={groupLabel} className="overflow-hidden rounded-xl border border-border/70 bg-card">
            <header className="border-b border-border/60 px-3 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-teal-700 dark:text-teal-300">
                {groupLabel}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {namedRows.filter((row) => row.classification === "Mandatory").length} mandatory ·{" "}
                {namedRows.length} documents
              </p>
            </header>
            <ul className="divide-y divide-border/50">
              {namedRows.map((row) => (
                <li
                  key={row.item.requestRef || row.item.typeRef}
                  className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="break-words text-sm font-medium text-foreground">{row.item.label}</p>
                    <p className="break-words text-[11px] text-muted-foreground">
                      {row.ownerLabel} · {row.moduleLabel} · {row.classification}
                      {row.item.excluded ? " · Excluded from customer LOD" : ""}
                      {row.item.custom ? " · Custom" : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[10px] font-semibold",
                        row.statusLabel === "Verified"
                          ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-200"
                          : row.statusLabel === "Uploaded" || row.statusLabel === "Under Verification"
                            ? "bg-amber-500/15 text-amber-900 dark:text-amber-200"
                            : "bg-rose-500/15 text-rose-800 dark:text-rose-200",
                      )}
                    >
                      {row.statusLabel}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-8"
                      onClick={() => onView(row.item.typeRef, row.item.label)}
                    >
                      View
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      className="h-8"
                      onClick={() => onUpload(row.item.typeRef, row.item.label)}
                    >
                      Upload
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
          );
        });
      })}
    </div>
  );
}
