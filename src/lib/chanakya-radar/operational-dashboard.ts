/**
 * Snapshot builder for the revised Radar classification.
 * Momentum does not change the quadrant or the health anchor.
 * Hold stays off the four health quadrants.
 */

import {
  CHANAKYA_RADAR_CLASSIFICATION_THRESHOLDS,
  CHANAKYA_RADAR_QUADRANTS,
} from "@/constants/chanakya-radar";
import type { ChanakyaOperationalQuadrantId } from "@/constants/chanakya-radar";
import { formatINR } from "@/lib/format-currency";
import {
  RADAR_QUADRANT_ATTENTION_PULL,
  type ChanakyaRadarDashboardModel,
  type ChanakyaRadarDealRow,
} from "@/lib/chanakya-radar/derive-dashboard";
import {
  classifyRadarOperationalDeal,
  type RadarOperationalDealInput,
} from "@/lib/chanakya-radar/operational-classification";
import { quadrantLabel, computeOperationalVector } from "@/lib/chanakya-radar/operational-vector";
import type { RadarWorkingDayPolicy } from "@/lib/chanakya-radar/working-days";
import type { TransactionActivityStateId } from "@/types/enterprise-activity-intelligence";

export type OperationalRadarDealInput = RadarOperationalDealInput & {
  borrower?: string | null;
  productLabel?: string | null;
  amount?: number | null;
  dealNumber?: string | null;
  opportunityNumber?: string | null;
  relationshipManager?: string | null;
  primaryOwnerUserId?: string | null;
  relationshipManagerUserId?: string | null;
  assignedUserIds?: string[];
};

const ACTIVITY_STATE: Record<ChanakyaOperationalQuadrantId, TransactionActivityStateId> = {
  on_track: "recently_active",
  follow_up_required: "needs_follow_up",
  needs_attention: "needs_follow_up",
  at_risk: "at_risk",
};

function sizeWeight(amount: number): number {
  return Math.min(3, 1 + Math.max(0, amount) / 50_000_000);
}

export function buildOperationalRadarDashboard(input: {
  deals: OperationalRadarDealInput[];
  policy: RadarWorkingDayPolicy;
  asOf: Date;
}): ChanakyaRadarDashboardModel {
  const rows: ChanakyaRadarDealRow[] = [];
  const operationalExceptions: NonNullable<ChanakyaRadarDashboardModel["operationalExceptions"]> = [];
  const lifecycleHolds: NonNullable<ChanakyaRadarDashboardModel["lifecycleHolds"]> = [];

  for (const deal of input.deals) {
    const result = classifyRadarOperationalDeal(deal, input.policy, input.asOf);
    if (result.status === "held") {
      lifecycleHolds.push({
        dealId: result.dealId,
        reason: result.reason,
        productCode: result.productCode,
      });
      continue;
    }
    if (result.status !== "classified") {
      if (result.status !== "excluded") {
        operationalExceptions.push({
          dealId: result.dealId,
          status: result.status,
          reason: result.reason,
        });
      }
      continue;
    }
    const amount = deal.amount ?? 0;
    const anchor = CHANAKYA_RADAR_CLASSIFICATION_THRESHOLDS.healthScoreByQuadrant[result.quadrant];
    rows.push({
      id: deal.dealId,
      fileId: deal.dealId,
      enterpriseDealId: deal.dealId,
      dealId: deal.dealNumber?.trim() || deal.dealId,
      opportunityNumber: deal.opportunityNumber ?? undefined,
      borrower: deal.borrower?.trim() || "—",
      product: deal.productLabel?.trim() || result.productCode,
      loanAmount: amount,
      loanAmountLabel: formatINR(amount),
      assignedRm: deal.relationshipManager?.trim() || "—",
      primaryOwnerUserId: deal.primaryOwnerUserId ?? undefined,
      relationshipManagerUserId: deal.relationshipManagerUserId ?? undefined,
      assignedUserIds: deal.assignedUserIds,
      quadrant: result.quadrant,
      quadrantLabel: quadrantLabel(result.quadrant),
      stageLabel: result.stage.replace(/_/g, " "),
      subStageLabel: "—",
      lender: "—",
      lastActivity: result.lastActivityAt,
      lastActivityLabel: result.lastActivityLabel,
      idleDays: result.workingDaysSinceActivity,
      daysInStage: result.stageAgeWorkingDays ?? result.workingDaysSinceActivity,
      workedToday: result.workingDaysSinceActivity === 0,
      activityMomentumScore: anchor,
      activityState: ACTIVITY_STATE[result.quadrant],
      activityStateLabel: quadrantLabel(result.quadrant),
      activityMomentumTrend: "stable",
      isHealthyWaiting: false,
      pendingDocs: null,
      openTasks: null,
      priority: "—",
      status: "active",
      dealHealthScore: anchor,
      classificationReason: result.reason,
      recommendation: result.nextThreshold,
      radarCategory: result.category,
      workingDaysSinceActivity: result.workingDaysSinceActivity,
      stageAgeWorkingDays: result.stageAgeWorkingDays,
      nextInactivityThreshold: result.nextThreshold,
      lifecycleCondition: "active",
    });
  }

  const vectorInputs = rows.map((row) => {
    const weight = sizeWeight(row.loanAmount);
    return {
      quadrant: row.quadrant,
      weight,
      attentionWeight: weight * RADAR_QUADRANT_ATTENTION_PULL[row.quadrant],
      momentum: "stable" as const,
    };
  });
  const vectorBase = computeOperationalVector(vectorInputs);
  const healthScore =
    rows.length > 0
      ? Math.round(rows.reduce((sum, row) => sum + row.dealHealthScore, 0) / rows.length)
      : 100;

  const total = rows.length || 1;
  const kpis = CHANAKYA_RADAR_QUADRANTS.map((quadrant) => {
    const count = rows.filter((row) => row.quadrant === quadrant.id).length;
    return {
      id: quadrant.id,
      label: quadrant.label,
      count,
      percentage: Math.round((count / total) * 100),
      dailyMovement: 0,
      tone: quadrant.tone,
    };
  });

  return {
    rows,
    vector: { ...vectorBase, healthScore },
    kpis,
    intelligence: [],
    activeCount: rows.length,
    hoverSummary: {
      healthScore,
      direction: vectorBase.direction,
      largestConcern: vectorBase.largestConcern,
      dominantCategory: vectorBase.dominantQuadrant,
      totalActive: rows.length,
    },
    operationalExceptions,
    lifecycleHolds,
    operationalClassifier: "chanakya-radar-operational",
    workingDayPolicy: {
      timeZone: input.policy.timeZone,
      workingWeekdays: [...input.policy.workingWeekdays],
      holidayDates: [...input.policy.holidays],
      holidaySource: input.policy.holidays.length > 0 ? "organization_calendar" : "none_approved",
    },
  };
}
