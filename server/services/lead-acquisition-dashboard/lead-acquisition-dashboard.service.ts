import { prisma } from "@server/lib/prisma";
import { resolveCaseReadAccess } from "@server/services/enterprise-case-visibility/read-access";
import { digitalLeadWorkbenchService } from "@server/services/digital-lead-workbench/digital-lead-workbench.service";
import {
  DIGITAL_LEAD_WORKBENCH_ROUTE,
  isDigitalLeadWorkbenchRole,
} from "@/constants/digital-lead-workbench";
import { formatOpportunitySourceDisplay } from "@/constants/opportunity-business-source";
import { opportunityLifecycleLabel } from "@/constants/opportunity-lifecycle";
import { readJsonRecord } from "@/lib/digital-lead-workbench/attribution";
import {
  OFFLINE_OPPORTUNITY_SOURCE_CODES,
  classifyOpportunityAcquisition,
} from "@/lib/lead-acquisition-dashboard/classify";
import {
  isIsoInLeadAcquisitionRange,
  leadAcquisitionRangeToDateBounds,
  resolveLeadAcquisitionDateRange,
} from "@/lib/lead-acquisition-dashboard/date-range";
import { buildContact360Href } from "@/lib/document-workspace/contact-href";
import { resolveResumeJourneyHref } from "@/lib/loan-journey/adr-018-routing";
import type { DigitalLeadListItem } from "@/types/digital-lead-workbench";
import type {
  LeadAcquisitionDashboardResponse,
  LeadAcquisitionDatePresetId,
  LeadAcquisitionRecord,
} from "@/types/lead-acquisition-dashboard";

type Actor = { userId: string; role: string };

function asAmount(value: unknown): number | null {
  if (value == null || value === "") return null;
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : null;
}

function displayName(value: string | null | undefined): string {
  return value?.trim() || "Not Specified";
}

function displayProduct(value: string | null | undefined): string {
  return value?.trim() || "Not Specified";
}

async function userLabels(ids: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return new Map();
  const rows = await prisma.user.findMany({
    where: { id: { in: unique } },
    select: { id: true, firstName: true, lastName: true },
  });
  return new Map(rows.map((row) => [row.id, `${row.firstName} ${row.lastName}`.trim()]));
}

export const leadAcquisitionDashboardService = {
  resolveRange(query: URLSearchParams) {
    const preset = (query.get("preset") || "date") as LeadAcquisitionDatePresetId;
    const allowed: LeadAcquisitionDatePresetId[] = ["date", "week", "month", "custom"];
    return resolveLeadAcquisitionDateRange({
      preset: allowed.includes(preset) ? preset : "date",
      date: query.get("date") ?? undefined,
      customFrom: query.get("from") ?? undefined,
      customTo: query.get("to") ?? undefined,
    });
  },

  async load(actor: Actor, query: URLSearchParams): Promise<LeadAcquisitionDashboardResponse> {
    const range = this.resolveRange(query);
    const access = await resolveCaseReadAccess(actor.userId);
    const canDigital = isDigitalLeadWorkbenchRole(actor.role);
    const composed = await digitalLeadWorkbenchService.compose(access.organizationId);
    const digitalOpportunityIds = new Set(
      composed.map((row) => row.opportunityId).filter((value): value is string => Boolean(value)),
    );

    const digitalItems = canDigital
      ? await this.projectDigital(access.organizationId, composed, range)
      : null;
    const offlineItems = await this.loadOffline(access.opportunityWhere, range, digitalOpportunityIds);

    return {
      range,
      digital: digitalItems ? { count: digitalItems.length, items: digitalItems } : null,
      offline: { count: offlineItems.length, items: offlineItems },
      permissions: { digital: canDigital, offline: true },
    };
  },

  async projectDigital(
    organizationId: string,
    composed: Array<DigitalLeadListItem & { mobile?: string | null }>,
    range: { from: string; to: string },
  ): Promise<LeadAcquisitionRecord[]> {
    const inRange = composed.filter((row) => isIsoInLeadAcquisitionRange(row.receivedAt, range));
    const opportunityIds = inRange
      .map((row) => row.opportunityId)
      .filter((value): value is string => Boolean(value));
    const sessionIds = inRange
      .map((row) => row.quickCompareSessionId)
      .filter((value): value is string => Boolean(value));

    const [opportunities, sessions] = await Promise.all([
      opportunityIds.length
        ? prisma.enterpriseOpportunity.findMany({
            where: { organizationId, id: { in: opportunityIds } },
            select: { id: true, requestedAmount: true },
          })
        : Promise.resolve([]),
      sessionIds.length
        ? prisma.quickCompareSession.findMany({
            where: { organizationId, id: { in: sessionIds } },
            select: { id: true, profileJson: true },
          })
        : Promise.resolve([]),
    ]);

    const amountByOpp = new Map(opportunities.map((row) => [row.id, asAmount(row.requestedAmount)]));
    const amountBySession = new Map(
      sessions.map((row) => {
        const profile = readJsonRecord(row.profileJson);
        return [row.id, asAmount(profile.loanAmount ?? profile.requiredAmount)] as const;
      }),
    );

    return inRange.map((row) => {
      const loanAmount =
        (row.opportunityId ? amountByOpp.get(row.opportunityId) : null) ??
        (row.quickCompareSessionId ? amountBySession.get(row.quickCompareSessionId) : null) ??
        null;
      const openHref =
        row.opportunityHref ||
        `${DIGITAL_LEAD_WORKBENCH_ROUTE}?lead=${encodeURIComponent(row.leadKey)}`;
      return {
        id: row.leadKey,
        acquisition: "digital" as const,
        customerName: displayName(row.customerName),
        productLabel: displayProduct(row.productLabel),
        loanAmount,
        acquisitionSource: `${row.entryPointLabel} · ${row.acquisitionChannelLabel}`,
        acquiredAt: row.receivedAt,
        statusLabel: row.statusLabel,
        assignedLabel: row.assignedLabel || "Unassigned",
        openHref,
        openLabel: row.opportunityHref ? "Open Opportunity" : "Open Lead",
      };
    });
  },

  async loadOffline(
    opportunityWhere: object,
    range: { from: string; to: string },
    digitalOpportunityIds: Set<string>,
  ): Promise<LeadAcquisitionRecord[]> {
    const bounds = leadAcquisitionRangeToDateBounds(range);
    const rows = await prisma.enterpriseOpportunity.findMany({
      where: {
        AND: [
          opportunityWhere,
          { archived: false },
          { isDeleted: false },
          { sourceCode: { in: [...OFFLINE_OPPORTUNITY_SOURCE_CODES] } },
          { createdAt: { gte: bounds.gte, lte: bounds.lte } },
        ],
      },
      select: {
        id: true,
        opportunityNumber: true,
        lifecycleStatus: true,
        legacyLoanFileId: true,
        primaryOwnerUserId: true,
        relationshipManagerUserId: true,
        relationshipManagerName: true,
        primaryContactId: true,
        primaryContactName: true,
        productLabel: true,
        requestedAmount: true,
        sourceCode: true,
        sourceContactName: true,
        sourceCampaignLabel: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 800,
    });

    const offlineRows = rows.filter((row) => {
      if (digitalOpportunityIds.has(row.id)) return false;
      return classifyOpportunityAcquisition(row.sourceCode) === "offline";
    });

    const labels = await userLabels(
      offlineRows
        .flatMap((row) => [row.primaryOwnerUserId, row.relationshipManagerUserId])
        .filter((value): value is string => Boolean(value)),
    );

    return offlineRows.map((row) => {
      const assignedId = row.primaryOwnerUserId || row.relationshipManagerUserId;
      const assignedLabel = assignedId
        ? labels.get(assignedId) || row.relationshipManagerName?.trim() || "Assigned"
        : row.relationshipManagerName?.trim() || "Unassigned";
      const opportunityHref = resolveResumeJourneyHref({
        id: row.id,
        opportunityNumber: row.opportunityNumber,
        lifecycleStatus: row.lifecycleStatus,
        legacyLoanFileId: row.legacyLoanFileId,
      });
      const customerHref = buildContact360Href({ contactId: row.primaryContactId });
      return {
        id: row.id,
        acquisition: "offline" as const,
        customerName: displayName(row.primaryContactName),
        productLabel: displayProduct(row.productLabel),
        loanAmount: asAmount(row.requestedAmount),
        acquisitionSource:
          formatOpportunitySourceDisplay(row.sourceCode, row.sourceContactName, {
            campaignLabel: row.sourceCampaignLabel,
          }) || "Not Specified",
        acquiredAt: row.createdAt.toISOString(), // Opportunity Registry createdAt is the original acquisition timestamp.
        statusLabel: opportunityLifecycleLabel(row.lifecycleStatus),
        assignedLabel,
        openHref: opportunityHref || customerHref || "/my-opportunities",
        openLabel: opportunityHref ? "Open Opportunity" : customerHref ? "Open Customer" : "Open Opportunities",
      };
    });
  },
};
