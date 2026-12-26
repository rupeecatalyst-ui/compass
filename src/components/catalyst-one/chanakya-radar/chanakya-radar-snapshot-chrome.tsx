"use client";

/**
 * CO-ARCH-007 — Snapshot metadata + CHANAKYA philosophy on Radar landing.
 */

import { Info } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  CHANAKYA_PHILOSOPHY_ATTRIBUTION,
  CHANAKYA_PHILOSOPHY_QUOTE,
} from "@/constants/chanakya-operating-model";
import type { CertifiedRadarSnapshotMeta } from "@/lib/chanakya-radar/load-certified-radar-snapshot";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

export function ChanakyaRadarSnapshotChrome({
  meta,
  className,
}: {
  meta: CertifiedRadarSnapshotMeta;
  className?: string;
}) {
  const when = meta.asOf ? new Date(meta.asOf) : null;
  const next = meta.nextScheduledRefresh ? new Date(meta.nextScheduledRefresh) : null;
  const dateLabel = when
    ? when.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })
    : "—";
  const timeLabel = when
    ? when.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })
    : "—";
  const nextLabel = next
    ? `${next.toLocaleDateString(undefined, { month: "short", day: "numeric" })} · ${next.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}`
    : "—";
  const sourceNote =
    meta.source === "awaiting_snapshot"
      ? "Snapshot pending — Administrator refresh required"
      : "View only · Score is organisation-wide · Scope filters the deals shown";

  return (
    <div className={cn("flex min-w-0 items-start gap-2", className)} data-testid="chanakya-radar-snapshot-chrome">
      <blockquote className="min-w-0 flex-1 rounded-lg border border-amber-500/25 bg-gradient-to-r from-amber-500/10 to-transparent px-3 py-1.5">
        <p className="font-serif text-sm italic leading-snug text-amber-50/95 md:text-[15px]">
          “{CHANAKYA_PHILOSOPHY_QUOTE}”
        </p>
        <footer className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-amber-200/80">
          — {CHANAKYA_PHILOSOPHY_ATTRIBUTION}
        </footer>
      </blockquote>

      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-zinc-700/80 bg-zinc-950/80 text-zinc-300 hover:border-zinc-500 hover:text-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60"
            aria-label="Intelligence refresh information"
            data-testid="chanakya-radar-refresh-info"
          >
            <Info className="h-3.5 w-3.5" />
          </button>
        </TooltipTrigger>
        <TooltipContent
          side="bottom"
          align="end"
          className="max-w-xs space-y-1 bg-zinc-950 px-3 py-2 text-[11px] text-zinc-100"
        >
          <p>
            Last Intelligence Refresh · {dateLabel} · {timeLabel}
            {meta.version ? ` · Version ${meta.version}` : ""}
          </p>
          <p>Next Scheduled Refresh · {nextLabel}</p>
          <p className="text-zinc-300">{sourceNote}</p>
        </TooltipContent>
      </Tooltip>
    </div>
  );
}
