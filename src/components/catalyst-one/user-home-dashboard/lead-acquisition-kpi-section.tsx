"use client";

/**
 * Interactive Digital / Offline lead acquisition KPIs for User Home.
 * Totals and drawer rows share the same dashboard API classification.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { useAuthContext } from "@/components/providers/auth-provider";
import { isDigitalLeadWorkbenchRole } from "@/constants/digital-lead-workbench";
import { apiRequest } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { formatINR } from "@/lib/format-currency";
import {
  LEAD_ACQUISITION_DATE_PRESETS,
  LEAD_ACQUISITION_DEFAULT_PRESET,
  resolveLeadAcquisitionDateRange,
} from "@/lib/lead-acquisition-dashboard/date-range";
import { toLocalDateKey } from "@/lib/user-home-dashboard/new-arrivals/date-range";
import { cn } from "@/lib/utils";
import type {
  LeadAcquisitionDashboardResponse,
  LeadAcquisitionKind,
  LeadAcquisitionRecord,
} from "@/types/lead-acquisition-dashboard";
import type { LeadAcquisitionDatePresetId } from "@/types/lead-acquisition-dashboard";

function formatWhen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Not Specified";
  return date.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

function amountLabel(amount: number | null): string {
  return amount == null ? "Not Specified" : formatINR(amount);
}

export function LeadAcquisitionKpiSection() {
  const { user } = useAuthContext();
  const showDigital = isDigitalLeadWorkbenchRole(user?.role);
  const [preset, setPreset] = useState<LeadAcquisitionDatePresetId>(LEAD_ACQUISITION_DEFAULT_PRESET);
  const [selectedDate, setSelectedDate] = useState(() => toLocalDateKey(new Date()));
  const [customFrom, setCustomFrom] = useState(() => toLocalDateKey(new Date()));
  const [customTo, setCustomTo] = useState(() => toLocalDateKey(new Date()));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [payload, setPayload] = useState<LeadAcquisitionDashboardResponse | null>(null);
  const [openKind, setOpenKind] = useState<LeadAcquisitionKind | null>(null);
  const requestSeq = useRef(0);

  const range = useMemo(
    () =>
      resolveLeadAcquisitionDateRange({
        preset,
        date: selectedDate,
        customFrom,
        customTo,
      }),
    [preset, selectedDate, customFrom, customTo],
  );

  const load = useCallback(async () => {
    const seq = ++requestSeq.current;
    setLoading(true);
    setPayload(null);
    try {
      const params = new URLSearchParams({ preset });
      if (preset === "date") params.set("date", selectedDate);
      if (preset === "custom") {
        params.set("from", customFrom);
        params.set("to", customTo);
      }
      const response = await apiRequest<LeadAcquisitionDashboardResponse>({
        url: `/api/lead-acquisition-dashboard?${params.toString()}`,
        method: "GET",
        timeout: 180000,
      });
      if (seq !== requestSeq.current) return;
      if (response.success && response.data) {
        setPayload(response.data);
        setError(null);
      } else {
        setError(response.error?.message || "Unable to load lead acquisition.");
      }
    } catch (err) {
      if (seq !== requestSeq.current) return;
      setError(err instanceof Error ? err.message : "Unable to load lead acquisition.");
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }, [preset, selectedDate, customFrom, customTo]);

  useEffect(() => {
    void load();
  }, [load]);

  const drawerItems: LeadAcquisitionRecord[] =
    openKind === "digital" ? payload?.digital?.items ?? [] : openKind === "offline" ? payload?.offline.items ?? [] : [];
  const drawerCount =
    openKind === "digital" ? payload?.digital?.count ?? 0 : openKind === "offline" ? payload?.offline.count ?? 0 : 0;
  return (
    <section
      aria-label="Lead acquisition"
      data-widget-slot="lead_acquisition_kpis"
      className="flex w-full min-w-0 flex-col gap-2 lg:max-w-[28rem]"
    >
      <div className="flex flex-wrap items-center justify-end gap-1.5">
        {LEAD_ACQUISITION_DATE_PRESETS.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={preset === item.id}
            onClick={() => setPreset(item.id)}
            className={cn(
              "h-7 rounded-md border px-2 text-[11px] font-semibold transition-colors",
              preset === item.id
                ? "border-foreground/30 bg-foreground text-background"
                : "border-border/80 bg-background/70 text-muted-foreground hover:text-foreground",
            )}
          >
            {item.label}
          </button>
        ))}
      </div>
      {preset === "date" ? (
        <Input
          type="date"
          value={selectedDate}
          onChange={(event) => setSelectedDate(event.target.value)}
          className="ml-auto h-8 w-[10.5rem] text-xs"
          aria-label="Lead acquisition date"
        />
      ) : null}
      {preset === "custom" ? (
        <div className="flex flex-wrap justify-end gap-1.5">
          <Input
            type="date"
            value={customFrom}
            onChange={(event) => setCustomFrom(event.target.value)}
            className="h-8 w-[9.5rem] text-xs"
            aria-label="Custom from date"
          />
          <Input
            type="date"
            value={customTo}
            onChange={(event) => setCustomTo(event.target.value)}
            className="h-8 w-[9.5rem] text-xs"
            aria-label="Custom to date"
          />
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-2">
        {showDigital ? (
          <button
            type="button"
            onClick={() => setOpenKind("digital")}
            className="rounded-xl border border-teal-700/30 bg-teal-500/15 px-3 py-2 text-left shadow-[var(--ei-depth-1)] transition-colors hover:bg-teal-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
            aria-label={loading ? "Digital Leads loading" : `Digital Leads ${payload?.digital?.count ?? 0}`}
          >
            <p className="text-[10px] font-semibold uppercase tracking-wide text-teal-800 dark:text-teal-200">
              Digital Leads
            </p>
            <p className="text-xl font-semibold tabular-nums text-teal-950 dark:text-teal-50">
              {loading ? "—" : payload?.digital?.count ?? 0}
            </p>
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => setOpenKind("offline")}
          className={cn(
            "rounded-xl border border-amber-700/30 bg-amber-200/40 px-3 py-2 text-left shadow-[var(--ei-depth-1)] transition-colors hover:bg-amber-200/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 dark:bg-amber-400/15 dark:hover:bg-amber-400/25",
            !showDigital && "col-span-2",
          )}
          aria-label={loading ? "Offline Leads loading" : `Offline Leads ${payload?.offline.count ?? 0}`}
        >
          <p className="text-[10px] font-semibold uppercase tracking-wide text-amber-900 dark:text-amber-100">
            Offline Leads
          </p>
          <p className="text-xl font-semibold tabular-nums text-amber-950 dark:text-amber-50">
            {loading ? "—" : payload?.offline.count ?? 0}
          </p>
        </button>
      </div>
      <p className="text-right text-[10px] text-muted-foreground">{range.label}</p>
      {error ? <p className="text-right text-[11px] text-destructive">{error}</p> : null}

      <Sheet open={openKind !== null} onOpenChange={(open) => !open && setOpenKind(null)}>
        <SheetContent
          side="right"
          hideCloseButton
          className="flex h-full w-full flex-col gap-0 p-0 sm:max-w-md"
        >
          <SheetHeader className="shrink-0 space-y-1 border-b px-4 py-3 text-left">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <SheetTitle className="text-base">
                  {openKind === "digital" ? "Digital Leads" : "Offline Leads"}
                </SheetTitle>
                <SheetDescription>
                  {drawerCount} record{drawerCount === 1 ? "" : "s"} · {range.label}
                </SheetDescription>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 shrink-0"
                aria-label="Close lead drawer"
                onClick={() => setOpenKind(null)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </SheetHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3" role="list">
            {drawerItems.length === 0 ? (
              <p className="text-xs text-muted-foreground">No leads in this period.</p>
            ) : null}
            {drawerItems.map((row) => (
              <article
                key={row.id}
                role="listitem"
                className="mb-2 rounded-lg border border-border/70 bg-card/50 p-3"
              >
                <p className="truncate text-sm font-semibold">{row.customerName}</p>
                <dl className="mt-1 space-y-0.5 text-[11px] text-muted-foreground">
                  <div className="flex justify-between gap-2">
                    <dt>Product</dt>
                    <dd className="truncate text-foreground">{row.productLabel}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt>Loan amount</dt>
                    <dd className="tabular-nums text-foreground">{amountLabel(row.loanAmount)}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt>Source</dt>
                    <dd className="truncate text-foreground">{row.acquisitionSource}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt>Acquired</dt>
                    <dd className="text-foreground">{formatWhen(row.acquiredAt)}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt>Status</dt>
                    <dd className="text-foreground">{row.statusLabel}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt>Assigned Team Member</dt>
                    <dd className="truncate text-foreground">{row.assignedLabel}</dd>
                  </div>
                </dl>
                <Link
                  href={row.openHref}
                  className="mt-2 inline-flex text-xs font-medium text-primary underline-offset-4 hover:underline"
                >
                  {row.openLabel}
                </Link>
              </article>
            ))}
          </div>
        </SheetContent>
      </Sheet>
    </section>
  );
}
