"use client";

/**
 * CO-C1-DASH-001 — My Performance (EBI / ETE productivity only — no invented formulas).
 */

import { useEffect, useMemo, useState } from "react";
import { useAuthContext } from "@/components/providers/auth-provider";
import { Card, CardContent } from "@/components/ui/card";
import { formatINRCompact } from "@/lib/format-currency";
import { composeRmWorkspaceSnapshot } from "@/lib/enterprise-rm-workspace";
import { commercialAccountingClient } from "@/lib/enterprise-commercial-accounting/client";
import { explainNetUnavailable, formatInr } from "@/lib/enterprise-commercial-accounting";

export function MyPerformanceSection() {
  const { user } = useAuthContext();
  const snap = useMemo(() => composeRmWorkspaceSnapshot(user), [user]);
  const { pipeline, productivity } = snap;
  const [commercialLabel, setCommercialLabel] = useState("Loading commercial revenue…");

  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    void commercialAccountingClient.metrics({ ownerUserId: user.id }).then((result) => {
      if (cancelled) return;
      const period = result.period;
      const net = period.netCommercialRevenue == null
        ? explainNetUnavailable(period.netUnavailableReason)
        : formatInr(period.netCommercialRevenue);
      setCommercialLabel(
        `Your commercial gross ${formatInr(period.grossCommercialRevenue)} · outstanding ${formatInr(period.revenueOutstanding)} · net ${net}`,
      );
    }).catch(() => {
      if (!cancelled) setCommercialLabel("Commercial revenue is unavailable from the authoritative derivation.");
    });
    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  const metrics = [
    { label: "Opportunities", value: String(pipeline.myOpportunities) },
    { label: "Active Deals", value: String(pipeline.myActiveDeals) },
    {
      label: "Approval Conversion",
      value: `${pipeline.conversionRatePct.toFixed(1)}%`,
    },
    { label: "Disbursement", value: String(pipeline.myDisbursals) },
    { label: "Pipeline Value", value: formatINRCompact(pipeline.pipelineValue) },
    {
      label: "Average TAT",
      value: `${pipeline.averageTatDays.toFixed(1)} days`,
    },
    {
      label: "Tasks completed today",
      value: String(productivity.tasksCompletedToday),
    },
    {
      label: "Cases closed",
      value: String(productivity.casesClosed),
    },
  ];

  return (
    <section
      aria-label="My Performance"
      data-widget-slot="my_performance"
      data-sprint="CO-C1-DASH-001"
      className="space-y-3"
    >
      <div>
        <h2 className="text-sm font-semibold tracking-tight">My Performance</h2>
        <p className="text-[12px] text-muted-foreground">
          Pipeline activity stays on the EBI / ETE desk. Commercial revenue below uses deriveCommercialManagementMetrics for your Deal ownership and is not a second formula.
        </p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map((m) => (
          <Card key={m.label}>
            <CardContent className="p-3">
              <p className="text-[11px] text-muted-foreground">{m.label}</p>
              <p className="text-xl font-semibold tabular-nums">{m.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>
      <Card>
        <CardContent className="space-y-1 p-4 text-sm">
          <p>{productivity.pipelineMovementLabel}</p>
          <p className="text-muted-foreground">{productivity.weeklyTrendLabel}</p>
          <p className="text-muted-foreground">{commercialLabel}</p>
        </CardContent>
      </Card>
    </section>
  );
}
