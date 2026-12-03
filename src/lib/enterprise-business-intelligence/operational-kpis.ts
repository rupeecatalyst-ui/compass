/**
 * CO-BIZ-003 Phase 2 — Operational KPI Engine.
 * Task metrics via ETE SSOT (`buildEteOperationalReport`). Deal ops via Radar rows.
 */

import {
  recordedRadarCount,
  recordedRadarCountIsPositive,
} from "@/lib/chanakya-radar/derive-dashboard";
import type { EbiOperationalKpis } from "@/types/enterprise-business-intelligence";
import { isOpenTask, taskColumn, type EbiDataContext } from "./snapshot";

export function deriveOperationalKpis(ctx: EbiDataContext): EbiOperationalKpis {
  const ete = ctx.eteReport;
  const tasksDueToday = ctx.tasks.filter(
    (t) => isOpenTask(t) && taskColumn(t) === "due_today",
  ).length;

  // CO-MC-001 — inactive = operational neglect, not Healthy Waiting
  const inactiveOpportunities = ctx.radar.rows.filter(
    (r) => r.idleDays >= 5 && !r.isHealthyWaiting,
  ).length;
  const dealsAwaitingDocuments = ctx.radar.rows.filter((r) =>
    recordedRadarCountIsPositive(r.pendingDocs),
  ).length;
  const dealsAwaitingLenderAction = ctx.radar.rows.filter(
    (r) =>
      /login|credit|pending|await/i.test(r.stageLabel) ||
      r.quadrant === "follow_up_required" ||
      r.quadrant === "needs_attention",
  ).length;

  const withDocs = ctx.radar.rows.filter((r) => recordedRadarCount(r.pendingDocs) != null);
  let docProgress = 100;
  if (withDocs.length > 0) {
    const totalPending = withDocs.reduce((s, r) => {
      const count = recordedRadarCount(r.pendingDocs);
      return count == null ? s : s + Math.max(0, count);
    }, 0);
    const estimatedRequired = withDocs.length * 5;
    docProgress = Math.max(
      0,
      Math.min(100, Math.round(((estimatedRequired - totalPending) / estimatedRequired) * 100)),
    );
  }

  return {
    asOf: ctx.asOf,
    tasksDueToday,
    overdueTasks: ete.overdueOpen,
    averageTaskCompletionHours: ete.averageCompletionHours,
    inactiveOpportunities,
    dealsAwaitingDocuments,
    dealsAwaitingLenderAction,
    documentCollectionProgressPct: docProgress,
    completedTasksToday: ete.completedToday,
    sourceModules: ["Enterprise Task Engine", "Chanakya Radar Dashboard"],
  };
}
