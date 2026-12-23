"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { apiRequest } from "@/lib/api-client";
import { DIGITAL_LEAD_WORKBENCH_ROUTE } from "@/constants/digital-lead-workbench";
import type { DigitalLeadListItem, DigitalLeadListResponse } from "@/types/digital-lead-workbench";

function formatWhen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

export function DigitalLeadsSection() {
  const [rows, setRows] = useState<DigitalLeadListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const viewportRef = useRef<HTMLDivElement | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await apiRequest<DigitalLeadListResponse>({
        url: "/api/digital-lead-workbench",
        method: "GET",
        timeout: 180000,
      });
      if (response.success && response.data) {
        setRows(response.data.items.slice(0, 20));
        setError(null);
      } else {
        setError(response.error?.message || "Unable to load digital leads.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load digital leads.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 20000);
    return () => {
      window.clearInterval(timer);
    };
  }, [load]);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el || paused || rows.length < 2) return;
    const timer = window.setInterval(() => {
      if (!viewportRef.current) return;
      const next = viewportRef.current.scrollTop + 1;
      viewportRef.current.scrollTop =
        next + viewportRef.current.clientHeight >= viewportRef.current.scrollHeight ? 0 : next;
    }, 40);
    return () => window.clearInterval(timer);
  }, [paused, rows.length]);

  return (
    <section
      aria-label="Digital Leads"
      data-widget-slot="digital_leads"
      className="flex min-h-0 w-full flex-col gap-2"
    >
      <div className="flex items-end justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold tracking-tight">Digital Leads</h2>
          <p className="text-[11px] text-muted-foreground">Newest digital acquisitions, including converted COMPASS arrivals.</p>
        </div>
        <Link href={DIGITAL_LEAD_WORKBENCH_ROUTE} className="text-xs font-medium text-primary underline-offset-4 hover:underline">
          View All
        </Link>
      </div>
      <div
        className="flex h-[21rem] min-h-0 flex-col overflow-hidden rounded-lg border border-border/80 bg-card/40"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
      >
        <div className="flex shrink-0 items-center justify-between border-b px-3 py-1.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Live feed</p>
          <p className="text-[10px] text-muted-foreground">{paused ? "Paused" : "Auto-scroll"} · hover to pause</p>
        </div>
        <div ref={viewportRef} className="min-h-0 flex-1 overflow-y-auto" aria-live="polite">
          {loading && rows.length === 0 ? <p className="p-3 text-xs text-muted-foreground">Loading digital leads…</p> : null}
          {!loading && error && rows.length === 0 ? (
            <div className="flex items-center gap-2 p-3">
              <p className="text-xs text-destructive">{error}</p>
              <button
                type="button"
                className="h-7 rounded-md border px-2 text-[11px]"
                onClick={() => {
                  setLoading(true);
                  setError(null);
                  void load();
                }}
              >
                Retry
              </button>
            </div>
          ) : null}
          {!loading && !error && rows.length === 0 ? <p className="p-3 text-xs text-muted-foreground">No digital leads received yet.</p> : null}
          {rows.map((row) => (
            <Link
              key={row.leadKey}
              href={`${DIGITAL_LEAD_WORKBENCH_ROUTE}?lead=${encodeURIComponent(row.leadKey)}`}
              className="block border-b border-border/60 px-3 py-1.5 transition-colors hover:bg-muted/40"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold">{row.customerName}</p>
                  <p className="truncate text-[11px] text-muted-foreground">{row.productLabel}</p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {row.entryPointLabel} · {row.acquisitionChannelLabel}
                  </p>
                  <p className="truncate text-[11px] tabular-nums text-muted-foreground">{formatWhen(row.receivedAt)}</p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {row.statusLabel} · {row.assignedLabel}
                    {row.opportunityNumber ? ` · ${row.opportunityNumber}` : ""}
                  </p>
                </div>
                <span className="shrink-0 text-[11px] font-medium text-primary">Open</span>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
