/**
 * CO-ARCH-005 / CO-ARCH-007 / CO-MC-002 — Mission Control snapshot compose.
 * Heavy derive runs only inside EME (Night Mode / Admin Force) — never on MC page load.
 */

import { projectDealAssociatedActivity, type RadarAssociatedRecord } from "@/lib/chanakya-radar/associated-activity";
import { buildOperationalRadarDashboard } from "@/lib/chanakya-radar/operational-dashboard";
import { resolveApprovedRadarWorkingDayPolicy } from "@/lib/chanakya-radar/operational-policy";
import type { ChanakyaRadarDashboardModel } from "@/lib/chanakya-radar/derive-dashboard";
import { listActiveRadarDealFiles } from "@/lib/chanakya-radar/radar-deal-source";
import { deriveBusinessHealthScore } from "@/lib/enterprise-business-intelligence/business-health";
import { deriveChanakyaExecutiveInsights } from "@/lib/enterprise-business-intelligence/chanakya-insights";
import { deriveExecutiveKpis } from "@/lib/enterprise-business-intelligence/executive-kpis";
import { deriveOperationalKpis } from "@/lib/enterprise-business-intelligence/operational-kpis";
import type { EbiDataContext } from "@/lib/enterprise-business-intelligence/snapshot";
import { deriveTeamPerformance } from "@/lib/enterprise-business-intelligence/team-performance";
import type { EnterpriseDealApiRecord } from "@/lib/enterprise-deal/deal-api-client";
import type { EnterpriseDealActivityTimelineEvent } from "@/lib/enterprise-deal/enterprise-deal-activity-timeline";
import { mapEnterpriseDealToLoanFileStub } from "@/lib/enterprise-deal/map-deal-to-loan-file";
import { buildEteOperationalReport } from "@/lib/enterprise-task-engine/reporting";
import { deriveMissionControlEnterpriseIntelligence } from "@/lib/mission-control-enterprise-intelligence";
import type { LoanFile } from "@/types/catalyst-one";
import type { EbiSnapshot } from "@/types/enterprise-business-intelligence";
import type { MissionControlEnterpriseIntelligencePack } from "@/types/mission-control-enterprise-intelligence";
import type { EteTask } from "@/types/enterprise-task-engine";
import type { MissionControlDigitalIntelligencePack } from "@/types/mission-control-digital-intelligence";

export type RadarSnapshotSummary = {
  dealCount: number;
  healthScore: number;
  direction: string;
  quadrantCounts: Record<string, number>;
};

export type ChanakyaRadarIntelligenceSnapshotPayload = {
  version: string;
  program: "CO-ARCH-005" | "CO-ARCH-007";
  asOf: string;
  generatedAt: string;
  dashboard: ChanakyaRadarDashboardModel;
  summary: RadarSnapshotSummary;
  sourceModules: string[];
};

export type MissionControlExecutiveSnapshotPayload = {
  version: string;
  program: "CO-ARCH-005" | "CO-MC-002";
  asOf: string;
  generatedAt: string;
  ebi: EbiSnapshot;
  /** @deprecated prefer radar.dashboard via EME radar key — kept for MC summary. */
  radarSummary: RadarSnapshotSummary;
  radar: ChanakyaRadarIntelligenceSnapshotPayload;
  /** CO-MC-002 — precomputed full-width executive intelligence sections. */
  intelligence?: MissionControlEnterpriseIntelligencePack;
  digitalIntelligence?: MissionControlDigitalIntelligencePack;
  sourceModules: string[];
  governance?: {
    recordScope: "isolated_certification" | "governed_records";
    eteAvailable: boolean;
    eteTaskCount: number | null;
    opportunityCount: number;
    dealCount: number;
    programmeCommercialStatus: "not_represented";
    factsVsInterpretation: "verified_facts_plus_chanakya_interpretation";
  };
};

export type McComposeOpportunityLite = {
  id: string;
  lifecycleStatus?: string | null;
  requirementStage?: string | null;
  sourceCode?: string | null;
  sourceWealthPartnerId?: string | null;
  sourceContactName?: string | null;
  participationRole?: string | null;
  productLabel?: string | null;
  productCode?: string | null;
  cityLabel?: string | null;
  stateLabel?: string | null;
  requestedAmount?: number | null;
  primaryContactName?: string | null;
  companyName?: string | null;
};

function buildRadarSummary(radar: ChanakyaRadarDashboardModel): RadarSnapshotSummary {
  const quadrantCounts: Record<string, number> = {};
  for (const row of radar.rows) {
    const q = row.quadrant || "unknown";
    quadrantCounts[q] = (quadrantCounts[q] ?? 0) + 1;
  }
  return {
    dealCount: radar.rows.length,
    healthScore: radar.vector.healthScore,
    direction: String(radar.vector.direction),
    quadrantCounts,
  };
}

export function composeMissionControlExecutiveSnapshot(input: {
  deals: EnterpriseDealApiRecord[];
  opportunities?: McComposeOpportunityLite[];
  version?: string;
  /**
   * CO-RADAR-005 — Enterprise Deal Timeline SSOT projected into Radar LoanFile stubs.
   * Keyed by dealId. Missing keys → empty array (never invent events).
   */
  timelinesByDealId?: Record<string, EnterpriseDealActivityTimelineEvent[]>;
  /** Deal-linked rows from existing registries. Opportunity-only rows are ignored. */
  associatedRecords?: RadarAssociatedRecord[];
  /** Organisation holiday calendar JSON. Empty means no approved holiday dates. */
  holidayCalendar?: unknown;
  /** Snapshot instant. Defaults to the time of composition. */
  asOf?: string;
  /** Durable ETE tasks. Null means the task ledger was unavailable. */
  eteTasks?: EteTask[] | null;
  recordScope?: "isolated_certification" | "governed_records";
  digitalIntelligence?: MissionControlDigitalIntelligencePack;
}): MissionControlExecutiveSnapshotPayload {
  const asOf = input.asOf ?? new Date().toISOString();
  const timelinesByDealId = input.timelinesByDealId ?? {};
  const files: LoanFile[] = listActiveRadarDealFiles(
    input.deals.map((d) =>
      mapEnterpriseDealToLoanFileStub(d, null, timelinesByDealId[d.id] ?? []),
    ),
  );

  const approvedWorkingDayPolicy = resolveApprovedRadarWorkingDayPolicy(input.holidayCalendar ?? []);
  const associatedByDeal = new Map<string, ReturnType<typeof projectDealAssociatedActivity>>();
  for (const event of projectDealAssociatedActivity(input.associatedRecords ?? [])) {
    const dealId =
      event.payload && typeof event.payload.dealId === "string" ? event.payload.dealId : "";
    if (!dealId) continue;
    const list = associatedByDeal.get(dealId) ?? [];
    list.push(event);
    associatedByDeal.set(dealId, list);
  }
  const radar = buildOperationalRadarDashboard({
    asOf: new Date(asOf),
    policy: approvedWorkingDayPolicy,
    deals: input.deals.map((deal) => {
      const source = deal as typeof deal & { productCode?: string | null };
      const timelineEvents = (timelinesByDealId[source.id] ?? []).map((event) => ({
        id: event.id,
        eventType: event.eventType,
        occurredAt: event.occurredAt,
        summary: event.summary,
        payload:
          event.payload && typeof event.payload === "object"
            ? (event.payload as Record<string, unknown>)
            : null,
      }));
      return {
        dealId: source.id,
        productCode: source.productCode ?? null,
        createdAt: deal.createdAt ?? null,
        stageEnteredAt: deal.stageEnteredAt ?? null,
        grossStage: deal.grossStage,
        archived: deal.archived,
        isDeleted: deal.isDeleted,
        lifecycleStatus: deal.lifecycleStatus,
        borrower: deal.primaryContactName || deal.companyName || null,
        productLabel: deal.productLabel ?? null,
        amount: deal.requestedAmount ?? null,
        dealNumber: deal.dealNumber,
        opportunityNumber: deal.opportunityNumber ?? null,
        relationshipManager: deal.relationshipManagerName ?? null,
        primaryOwnerUserId: deal.primaryOwnerUserId ?? null,
        relationshipManagerUserId: deal.relationshipManagerUserId ?? null,
        events: [...timelineEvents, ...(associatedByDeal.get(source.id) ?? [])],
      };
    }),
  });
  const eteAvailable = Array.isArray(input.eteTasks);
  const eteTasks = eteAvailable ? input.eteTasks ?? [] : [];
  const ctx: EbiDataContext = {
    asOf,
    files,
    radar,
    eteReport: eteAvailable
      ? buildEteOperationalReport(eteTasks)
      : {
          asOf,
          completedToday: 0,
          overdueOpen: 0,
          averageCompletionHours: null,
          byAssignee: [],
          byStage: [],
          byWorkType: [],
        },
    tasks: eteTasks,
    isLiveTrusted: true,
  };

  const executive = deriveExecutiveKpis(ctx);
  const operational = deriveOperationalKpis(ctx);
  const team = deriveTeamPerformance(ctx);
  const health = deriveBusinessHealthScore({ ctx, executive, operational, team });
  const insights = deriveChanakyaExecutiveInsights({
    executive,
    operational,
    team,
    health,
  });

  const ebi: EbiSnapshot = {
    asOf,
    executive,
    operational,
    team,
    health,
    insights,
  };

  const summary = buildRadarSummary(radar);
  const version = input.version ?? `mc-${asOf.slice(0, 10)}`;

  const radarPayload: ChanakyaRadarIntelligenceSnapshotPayload = {
    version: `radar-${asOf.slice(0, 10)}`,
    program: "CO-ARCH-007",
    asOf,
    generatedAt: asOf,
    dashboard: radar,
    summary,
    sourceModules: [
      "buildChanakyaRadarDashboard",
      "EnterpriseDeal",
      "EnterpriseDealTimelineEvent",
      "CO-RADAR-005",
    ],
  };

  const intelligence = deriveMissionControlEnterpriseIntelligence({
    ebi,
    opportunities: input.opportunities ?? [],
    eteAvailable,
    digitalIntelligence: input.digitalIntelligence,
    deals: input.deals.map((d) => {
      const row = d as EnterpriseDealApiRecord & {
        productCode?: string | null;
        expectedRevenue?: number | null;
        revenueReceived?: number | null;
        cityLabel?: string | null;
        stateLabel?: string | null;
        sourceCode?: string | null;
      };
      return {
        id: row.id,
        grossStage: row.grossStage,
        productLabel: row.productLabel,
        productCode: row.productCode,
        primaryCounterpartyName: row.primaryCounterpartyName,
        lenderId: row.lenderId,
        requestedAmount: row.requestedAmount ?? null,
        expectedRevenue: row.expectedRevenue ?? null,
        revenueReceived: row.revenueReceived ?? null,
        cityLabel: row.cityLabel,
        stateLabel: row.stateLabel,
        relationshipManagerName: row.relationshipManagerName,
        sourceCode: row.sourceCode,
      };
    }),
    asOf,
  });

  return {
    version,
    program: "CO-MC-002",
    asOf,
    generatedAt: asOf,
    ebi,
    radarSummary: summary,
    radar: radarPayload,
    intelligence,
    digitalIntelligence: input.digitalIntelligence,
    sourceModules: [
      "CO-MC-002",
      "buildChanakyaRadarDashboard",
      "deriveExecutiveKpis",
      "deriveBusinessHealthScore",
      "deriveMissionControlEnterpriseIntelligence",
      "EnterpriseDeal",
      "EnterpriseDealTimelineEvent",
      "EnterpriseOpportunity",
      "Enterprise Task Engine",
      "Digital Lead Workbench",
      "COMPASS Journey",
      "CO-RADAR-005",
    ],
    governance: {
      recordScope: input.recordScope ?? "governed_records",
      eteAvailable,
      eteTaskCount: eteAvailable ? eteTasks.length : null,
      opportunityCount: (input.opportunities ?? []).length,
      dealCount: input.deals.length,
      programmeCommercialStatus: "not_represented",
      factsVsInterpretation: "verified_facts_plus_chanakya_interpretation",
    },
  };
}
