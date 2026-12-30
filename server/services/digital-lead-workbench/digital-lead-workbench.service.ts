import { prisma } from "@server/lib/prisma";
import { enterpriseOpportunityService } from "@server/services/enterprise-opportunity";
import { enterpriseActivityService } from "@server/services/enterprise-activity/enterprise-activity.service";
import {
  persistEnterpriseTasks,
  saveEnterpriseTaskState,
} from "@server/services/enterprise-task-engine/ete-durable.store";
import { registerEteTask } from "@/lib/enterprise-task-engine/task-registry";
import type { EteTask } from "@/types/enterprise-task-engine";
import type { EnterpriseActivityEvent } from "@/types/enterprise-activity-registry";
import { ETE_TASK_TYPES } from "@/constants/enterprise-task-engine/lifecycle";
import {
  DIGITAL_COMPASS_SOURCE_CODES,
  DIGITAL_LEAD_STATUS_LABELS,
  isDigitalLeadDropReason,
  type DigitalLeadStatus,
} from "@/constants/digital-lead-workbench";
import {
  channelLabel,
  entryPointLabel,
  optionalText,
  readJsonRecord,
  resolveAcquisitionChannel,
  resolveEntryPoint,
} from "@/lib/digital-lead-workbench/attribution";
import {
  assertDropPayload,
  deriveDigitalLeadStatus,
  isUnattendedActionable,
  priorityLabel,
} from "@/lib/digital-lead-workbench/lifecycle";
import { buildContact360Href } from "@/lib/document-workspace/contact-href";
import { projectDigitalLeadAssessmentProfile } from "@/lib/digital-lead-workbench/assessment-profile";
import { resolveResumeJourneyHref } from "@/lib/loan-journey/adr-018-routing";
import type {
  DigitalLeadCounts,
  DigitalLeadDetail,
  DigitalLeadListItem,
  DigitalLeadListResponse,
} from "@/types/digital-lead-workbench";

type Actor = { userId: string; role: string; name?: string | null };

type OverlayRow = {
  leadKey: string;
  workbenchStatus: string;
  assignedUserId: string | null;
  dropReason: string | null;
  dropRemarks: string | null;
  firstRespondedAt: Date | null;
  convertedByUserId: string | null;
  convertedAt: Date | null;
};

function startOfToday(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function httpError(status: number, code: string, message: string): Error {
  return Object.assign(new Error(message), { status, code });
}

function leadKeyFor(input: { opportunityId?: string | null; sessionId?: string | null }): string {
  if (input.opportunityId) return `opp:${input.opportunityId}`;
  if (input.sessionId) return `qc:${input.sessionId}`;
  throw httpError(400, "LEAD_KEY_REQUIRED", "Lead identity is required.");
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

async function followUpIndex(organizationId: string): Promise<{
  open: Set<string>;
  overdue: Set<string>;
}> {
  const rows = await prisma.enterpriseEngineTask.findMany({
    where: {
      organizationId,
      status: { in: ["open", "in_progress", "pending"] },
      autoRuleId: { startsWith: "digital-lead-follow-up:" },
    },
    select: { autoRuleId: true, dueOn: true, contactId: true, opportunityRef: true },
  });
  const open = new Set<string>();
  const overdue = new Set<string>();
  const now = Date.now();
  for (const row of rows) {
    const keys = [
      row.opportunityRef ? `opp:${row.opportunityRef}` : null,
      row.autoRuleId?.replace("digital-lead-follow-up:", "") ?? null,
    ].filter((value): value is string => Boolean(value));
    for (const key of keys) {
      open.add(key);
      if (row.dueOn && row.dueOn.getTime() < now) overdue.add(key);
    }
  }
  return { open, overdue };
}

async function loadOverlays(organizationId: string): Promise<Map<string, OverlayRow>> {
  const rows = await prisma.digitalLeadDeskState.findMany({ where: { organizationId } });
  return new Map(rows.map((row) => [row.leadKey, row]));
}

async function upsertOverlay(
  organizationId: string,
  leadKey: string,
  data: Record<string, unknown>,
) {
  return prisma.digitalLeadDeskState.upsert({
    where: { organizationId_leadKey: { organizationId, leadKey } },
    create: {
      organizationId,
      leadKey,
      workbenchStatus: "new",
      ...data,
    },
    update: data,
  });
}

async function resolveActor(actor: Actor): Promise<Actor> {
  if (actor.name?.trim()) return actor;
  const user = await prisma.user.findUnique({
    where: { id: actor.userId },
    select: { firstName: true, lastName: true },
  });
  const name = user ? `${user.firstName} ${user.lastName}`.trim() : "";
  return { ...actor, name: name || null };
}

function leadActivityKeys(detail: {
  leadKey: string;
  opportunityId?: string | null;
  quickCompareSessionId?: string | null;
}): Set<string> {
  return new Set(
    [
      detail.leadKey,
      detail.opportunityId ? `opp:${detail.opportunityId}` : null,
      detail.quickCompareSessionId ? `qc:${detail.quickCompareSessionId}` : null,
    ].filter((value): value is string => Boolean(value)),
  );
}

function eventBelongsToLead(
  event: EnterpriseActivityEvent,
  detail: {
    leadKey: string;
    contactId?: string | null;
    opportunityId?: string | null;
    quickCompareSessionId?: string | null;
  },
): boolean {
  const keys = leadActivityKeys(detail);
  const payloadKey = typeof event.payload?.leadKey === "string" ? event.payload.leadKey : null;
  if (payloadKey) return keys.has(payloadKey);
  const sourceEventId = event.sourceEventId ?? "";
  for (const key of keys) {
    if (sourceEventId.startsWith(`digital-lead:${key}:`)) return true;
  }
  return false;
}

async function listLeadActivity(
  organizationId: string,
  detail: {
    leadKey: string;
    contactId?: string | null;
    opportunityId?: string | null;
    quickCompareSessionId?: string | null;
  },
): Promise<EnterpriseActivityEvent[]> {
  const keys = [...leadActivityKeys(detail)];
  const batches = await Promise.all([
    detail.contactId
      ? enterpriseActivityService.list({ organizationId, contactId: detail.contactId, limit: 80 })
      : Promise.resolve([]),
    detail.opportunityId
      ? enterpriseActivityService.list({ organizationId, opportunityId: detail.opportunityId, limit: 80 })
      : Promise.resolve([]),
    ...keys.map((key) =>
      enterpriseActivityService.list({
        organizationId,
        sourceEventIdStartsWith: `digital-lead:${key}:`,
        limit: 80,
      }),
    ),
  ]);
  const byId = new Map<string, EnterpriseActivityEvent>();
  for (const event of batches.flat()) {
    if (eventBelongsToLead(event, detail)) byId.set(event.id, event);
  }
  return [...byId.values()].sort(
    (a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime(),
  );
}

async function pendingFollowUpFor(
  organizationId: string,
  detail: { leadKey: string; opportunityId?: string | null; quickCompareSessionId?: string | null },
): Promise<DigitalLeadDetail["pendingFollowUp"]> {
  const keys = [...leadActivityKeys(detail)].map((key) => `digital-lead-follow-up:${key}`);
  const row = await prisma.enterpriseEngineTask.findFirst({
    where: {
      organizationId,
      status: { in: ["open", "in_progress", "pending"] },
      OR: [
        { autoRuleId: { in: keys } },
        ...(detail.opportunityId
          ? [{ opportunityRef: detail.opportunityId, autoRuleId: { startsWith: "digital-lead-follow-up:" } }]
          : []),
      ],
    },
    select: { dueOn: true, taskJson: true },
    orderBy: { dueOn: "asc" },
  });
  if (!row) return null;
  const task = row.taskJson as { description?: string | null };
  const dueOn = row.dueOn?.toISOString() ?? null;
  return {
    dueOn,
    remarks: typeof task?.description === "string" ? task.description : null,
    overdue: Boolean(row.dueOn && row.dueOn.getTime() < Date.now()),
  };
}

async function emitActivity(input: {
  organizationId: string;
  leadKey: string;
  title: string;
  summary: string;
  actor: Actor;
  contactId?: string | null;
  opportunityId?: string | null;
  payload?: Record<string, unknown>;
}) {
  const saved = await enterpriseActivityService.emit({
    organizationId: input.organizationId,
    eventKind: "notes",
    sourceSystem: "manual",
    sourceEventId: `digital-lead:${input.leadKey}:${Date.now()}`,
    title: input.title,
    summary: input.summary,
    payload: { leadKey: input.leadKey, ...(input.payload ?? {}) },
    contactId: input.contactId ?? null,
    opportunityId: input.opportunityId ?? null,
    actorUserId: input.actor.userId,
    actorName: input.actor.name ?? null,
  });
  if (!saved) {
    throw httpError(503, "ACTIVITY_NOT_DURABLE", "Activity could not be persisted.");
  }
}

function productFromObjective(objective: string | null): string {
  return objective?.trim() || "Not Specified";
}

export const digitalLeadWorkbenchService = {
  async list(organizationId: string, actor: Actor, query: URLSearchParams): Promise<DigitalLeadListResponse> {
    const items = await this.compose(organizationId);
    const teamIds =
      query.get("team") === "1"
        ? new Set(
            (
              await prisma.user.findMany({
                where: { reportingManagerId: actor.userId, isActive: true },
                select: { id: true },
              })
            ).map((row) => row.id),
          )
        : null;
    const filtered = this.applyFilters(items, actor, query, teamIds);
    if (query.get("countsOnly") === "1") {
      return { items: [], counts: this.counts(items) };
    }
    return { items: filtered, counts: this.counts(items) };
  },

  counts(items: DigitalLeadListItem[]): DigitalLeadCounts {
    return {
      all: items.length,
      saarathi: items.filter((row) => row.entryPoint === "saarathi_loan_fitness_check").length,
      compassDirect: items.filter((row) => row.entryPoint === "compass_direct_product_journey").length,
      campaign: items.filter((row) => Boolean(row.campaignId || row.campaignLabel)).length,
      other: items.filter(
        (row) =>
          row.entryPoint !== "saarathi_loan_fitness_check" &&
          row.entryPoint !== "compass_direct_product_journey",
      ).length,
      new: items.filter((row) => row.status === "new").length,
      inProgress: items.filter((row) => row.status === "in_progress").length,
      followUp: items.filter((row) => row.status === "follow_up").length,
      onHold: items.filter((row) => row.status === "on_hold").length,
      converted: items.filter((row) => row.status === "converted").length,
      dropped: items.filter((row) => row.status === "dropped").length,
      unattendedActionable: items.filter((row) => row.unattended).length,
    };
  },

  applyFilters(
    items: DigitalLeadListItem[],
    actor: Actor,
    query: URLSearchParams,
    teamIds: Set<string> | null = null,
  ): DigitalLeadListItem[] {
    const q = (query.get("q") ?? "").trim().toLowerCase();
    const mobile = (query.get("mobile") ?? "").replace(/\D/g, "");
    const status = query.get("status");
    const entryPoint = query.get("entryPoint");
    const channel = query.get("channel");
    const campaign = (query.get("campaign") ?? "").trim().toLowerCase();
    const product = (query.get("product") ?? "").trim().toLowerCase();
    const assigned = query.get("assigned");
    const mine = query.get("mine") === "1";
    const unassigned = query.get("unassigned") === "1";
    const followUps = query.get("followUps") === "1";
    const from = query.get("from");
    const to = query.get("to");
    const summary = query.get("summary");

    return items.filter((row) => {
      if (summary === "saarathi" && row.entryPoint !== "saarathi_loan_fitness_check") return false;
      if (summary === "compass" && row.entryPoint !== "compass_direct_product_journey") return false;
      if (summary === "campaign" && !(row.campaignId || row.campaignLabel)) return false;
      if (
        summary === "other" &&
        (row.entryPoint === "saarathi_loan_fitness_check" || row.entryPoint === "compass_direct_product_journey")
      ) {
        return false;
      }
      if (summary === "new" && row.status !== "new") return false;
      if (summary === "in_progress" && row.status !== "in_progress") return false;
      if (summary === "follow_up" && row.status !== "follow_up") return false;
      if (summary === "on_hold" && row.status !== "on_hold") return false;
      if (summary === "converted" && row.status !== "converted") return false;
      if (summary === "dropped" && row.status !== "dropped") return false;
      if (status && row.status !== status) return false;
      if (entryPoint && row.entryPoint !== entryPoint) return false;
      if (channel && row.acquisitionChannel !== channel) return false;
      if (campaign && !(row.campaignLabel ?? row.campaignId ?? "").toLowerCase().includes(campaign)) return false;
      if (product && !row.productLabel.toLowerCase().includes(product)) return false;
      if (assigned && row.assignedUserId !== assigned) return false;
      if (mine && row.assignedUserId !== actor.userId) return false;
      if (query.get("team") === "1" && (!row.assignedUserId || !teamIds?.has(row.assignedUserId))) return false;
      if (unassigned && row.assignedUserId) return false;
      if (followUps && row.status !== "follow_up" && row.priorityLabel !== "Overdue follow-up") return false;
      if (from && new Date(row.receivedAt) < new Date(from)) return false;
      if (to && new Date(row.receivedAt) > new Date(`${to}T23:59:59`)) return false;
      if (q && !`${row.customerName} ${row.productLabel} ${row.opportunityNumber ?? ""}`.toLowerCase().includes(q)) {
        return false;
      }
      if (mobile && !(row as DigitalLeadListItem & { mobile?: string | null }).mobile?.replace(/\D/g, "").includes(mobile)) {
        return false;
      }
      return true;
    });
  },

  async compose(organizationId: string): Promise<Array<DigitalLeadListItem & { mobile?: string | null }>> {
    const [sessions, opportunities, overlays, followUps] = await Promise.all([
      prisma.quickCompareSession.findMany({
        where: { organizationId, contactId: { not: null }, status: { not: "redacted" } },
        select: {
          id: true,
          contactId: true,
          claimedByUserId: true,
          objective: true,
          attributionJson: true,
          assistanceStatus: true,
          linkedOpportunityId: true,
          createdAt: true,
          contact: { select: { id: true, name: true, mobilePrimary: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 500,
      }),
      prisma.enterpriseOpportunity.findMany({
        where: {
          organizationId,
          isDeleted: false,
          sourceCode: { in: [...DIGITAL_COMPASS_SOURCE_CODES] },
        },
        select: {
          id: true,
          opportunityNumber: true,
          lifecycleStatus: true,
          legacyLoanFileId: true,
          primaryOwnerUserId: true,
          primaryContactId: true,
          primaryContactName: true,
          primaryContactMobile: true,
          productLabel: true,
          sourceCode: true,
          sourceCampaignLabel: true,
          marketingCampaignId: true,
          snapshot: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
        take: 800,
      }),
      loadOverlays(organizationId),
      followUpIndex(organizationId),
    ]);

    const sessionByOpp = new Map<string, (typeof sessions)[number]>();
    const consumedSessions = new Set<string>();
    for (const session of sessions) {
      if (session.linkedOpportunityId) {
        sessionByOpp.set(session.linkedOpportunityId, session);
        consumedSessions.add(session.id);
      }
    }

    const assigneeIds = [
      ...sessions.map((row) => row.claimedByUserId).filter((value): value is string => Boolean(value)),
      ...opportunities.map((row) => row.primaryOwnerUserId).filter((value): value is string => Boolean(value)),
      ...[...overlays.values()].map((row) => row.assignedUserId).filter((value): value is string => Boolean(value)),
    ];
    const labels = await userLabels(assigneeIds);
    const today = startOfToday().getTime();
    const items: Array<DigitalLeadListItem & { mobile?: string | null }> = [];

    for (const opportunity of opportunities) {
      const session = sessionByOpp.get(opportunity.id) ?? null;
      const leadKey = leadKeyFor({ opportunityId: opportunity.id });
      const overlay = overlays.get(leadKey) ?? (session ? overlays.get(`qc:${session.id}`) : undefined);
      const snapshot = readJsonRecord(opportunity.snapshot);
      const attribution = readJsonRecord(session?.attributionJson);
      const campaignId =
        optionalText(opportunity.marketingCampaignId) ||
        optionalText(snapshot.compassCampaignId) ||
        optionalText(attribution.utm_campaign) ||
        optionalText(snapshot.utmCampaign);
      const campaignLabel =
        optionalText(opportunity.sourceCampaignLabel) ||
        optionalText(attribution.utm_campaign) ||
        optionalText(snapshot.utmCampaign);
      const assignedUserId =
        overlay?.assignedUserId || session?.claimedByUserId || opportunity.primaryOwnerUserId || null;
      const status = deriveDigitalLeadStatus({
        overlayStatus: overlay?.workbenchStatus,
        opportunityId: opportunity.id,
        assignedUserId,
        firstRespondedAt: overlay?.firstRespondedAt,
        hasOpenFollowUp: followUps.open.has(leadKey),
      });
      const overdue = followUps.overdue.has(leadKey);
      const unattended = isUnattendedActionable({
        status,
        assignedUserId,
        firstRespondedAt: overlay?.firstRespondedAt,
        assistanceStatus: session?.assistanceStatus,
        overdueFollowUp: overdue,
      });
      const entryPoint = resolveEntryPoint({
        hasSaarathiSession: Boolean(session),
        hasCompassOpportunity: true,
        sourceCode: opportunity.sourceCode,
      });
      const channel = resolveAcquisitionChannel({
        utmSource: attribution.utm_source ?? snapshot.utmSource ?? snapshot.utm_source,
        utmMedium: attribution.utm_medium ?? snapshot.utmMedium ?? snapshot.utm_medium,
        sourceCode: opportunity.sourceCode,
        compassChannel: snapshot.compassChannel,
        campaignId,
        gclid: attribution.gclid ?? snapshot.gclid,
        fbclid: attribution.fbclid ?? snapshot.fbclid,
      });
      items.push({
        id: leadKey,
        leadKey,
        contactId: opportunity.primaryContactId,
        customerName: opportunity.primaryContactName?.trim() || session?.contact?.name || "Not Specified",
        receivedAt: (session?.createdAt ?? opportunity.createdAt).toISOString(),
        productLabel: opportunity.productLabel?.trim() || productFromObjective(session?.objective ?? null),
        entryPoint,
        entryPointLabel: entryPointLabel(entryPoint),
        acquisitionChannel: channel,
        acquisitionChannelLabel: channelLabel(channel),
        campaignId,
        campaignLabel: campaignLabel === "COMPASS Website" || campaignLabel === "quick-compare" ? campaignId : campaignLabel,
        status,
        statusLabel: DIGITAL_LEAD_STATUS_LABELS[status],
        assignedUserId,
        assignedLabel: assignedUserId ? labels.get(assignedUserId) || "Assigned" : "Unassigned",
        opportunityId: opportunity.id,
        opportunityNumber: opportunity.opportunityNumber,
        opportunityHref: resolveResumeJourneyHref({
          id: opportunity.id,
          opportunityNumber: opportunity.opportunityNumber,
          lifecycleStatus: opportunity.lifecycleStatus,
          legacyLoanFileId: opportunity.legacyLoanFileId,
        }),
        quickCompareSessionId: session?.id ?? null,
        assistanceStatus: session?.assistanceStatus ?? null,
        unattended,
        priorityLabel: priorityLabel({
          status,
          assignedUserId,
          assistanceStatus: session?.assistanceStatus,
          overdueFollowUp: overdue,
          pendingFollowUp: followUps.open.has(leadKey),
        }),
        newlyReceived: (session?.createdAt ?? opportunity.createdAt).getTime() >= today,
        mobile: opportunity.primaryContactMobile || session?.contact?.mobilePrimary || null,
      });
    }

    for (const session of sessions) {
      if (consumedSessions.has(session.id)) continue;
      const leadKey = leadKeyFor({ sessionId: session.id });
      const overlay = overlays.get(leadKey);
      const attribution = readJsonRecord(session.attributionJson);
      const assignedUserId = overlay?.assignedUserId || session.claimedByUserId || null;
      const status = deriveDigitalLeadStatus({
        overlayStatus: overlay?.workbenchStatus,
        opportunityId: overlay?.workbenchStatus === "converted" ? session.linkedOpportunityId : null,
        assignedUserId,
        firstRespondedAt: overlay?.firstRespondedAt,
        hasOpenFollowUp: followUps.open.has(leadKey),
      });
      const overdue = followUps.overdue.has(leadKey);
      const campaignId = optionalText(attribution.utm_campaign);
      const entryPoint = resolveEntryPoint({ hasSaarathiSession: true, hasCompassOpportunity: false });
      const channel = resolveAcquisitionChannel({
        utmSource: attribution.utm_source,
        utmMedium: attribution.utm_medium,
        campaignId,
        gclid: attribution.gclid,
        fbclid: attribution.fbclid,
      });
      items.push({
        id: leadKey,
        leadKey,
        contactId: session.contactId,
        customerName: session.contact?.name?.trim() || "Not Specified",
        receivedAt: session.createdAt.toISOString(),
        productLabel: productFromObjective(session.objective),
        entryPoint,
        entryPointLabel: entryPointLabel(entryPoint),
        acquisitionChannel: channel,
        acquisitionChannelLabel: channelLabel(channel),
        campaignId,
        campaignLabel: campaignId,
        status,
        statusLabel: DIGITAL_LEAD_STATUS_LABELS[status],
        assignedUserId,
        assignedLabel: assignedUserId ? labels.get(assignedUserId) || "Assigned" : "Unassigned",
        opportunityId: session.linkedOpportunityId,
        opportunityNumber: null,
        opportunityHref: session.linkedOpportunityId
          ? resolveResumeJourneyHref({ id: session.linkedOpportunityId })
          : null,
        quickCompareSessionId: session.id,
        assistanceStatus: session.assistanceStatus,
        unattended: isUnattendedActionable({
          status,
          assignedUserId,
          firstRespondedAt: overlay?.firstRespondedAt,
          assistanceStatus: session.assistanceStatus,
          overdueFollowUp: overdue,
        }),
        priorityLabel: priorityLabel({
          status,
          assignedUserId,
          assistanceStatus: session.assistanceStatus,
          overdueFollowUp: overdue,
          pendingFollowUp: followUps.open.has(leadKey),
        }),
        newlyReceived: session.createdAt.getTime() >= today,
        mobile: session.contact?.mobilePrimary ?? null,
      });
    }

    return items.sort((a, b) => new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime());
  },

  async detail(organizationId: string, leadKey: string): Promise<DigitalLeadDetail> {
    const items = await this.compose(organizationId);
    const item = items.find((row) => row.leadKey === leadKey);
    if (!item) throw httpError(404, "LEAD_NOT_FOUND", "Digital lead was not found.");

    const overlay = await prisma.digitalLeadDeskState.findUnique({
      where: { organizationId_leadKey: { organizationId, leadKey } },
    });
    const session = item.quickCompareSessionId
      ? await prisma.quickCompareSession.findFirst({
          where: { id: item.quickCompareSessionId, organizationId },
          include: {
            contact: { select: { id: true, name: true, mobilePrimary: true, personalEmail: true, employmentType: true } },
            messages: { orderBy: { createdAt: "asc" }, take: 200 },
          },
        })
      : null;
    const opportunity = item.opportunityId
      ? await prisma.enterpriseOpportunity.findFirst({
          where: { id: item.opportunityId, organizationId, isDeleted: false },
        })
      : null;
    const snapshot = readJsonRecord(opportunity?.snapshot);
    const profile = readJsonRecord(session?.profileJson);
    const amountRaw =
      opportunity?.requestedAmount ?? profile.additionalFunding ?? profile.loanAmount ?? profile.requiredAmount;
    const loanAmount =
      amountRaw == null || amountRaw === ""
        ? null
        : Number(amountRaw);

    const detail = {
      ...item,
      mobile: session?.contact?.mobilePrimary || opportunity?.primaryContactMobile || item.mobile || null,
      email: session?.contact?.personalEmail || opportunity?.primaryContactEmail || null,
      loanAmount: Number.isFinite(loanAmount) ? loanAmount : null,
      objective: optionalText(session?.objective) || optionalText(profile.objective) || optionalText(opportunity?.productLabel),
      employmentType:
        optionalText(session?.employmentType) ||
        optionalText(profile.employmentType) ||
        optionalText(opportunity?.employmentTypeCode) ||
        optionalText(session?.contact?.employmentType),
      customer360Href: buildContact360Href({ contactId: item.contactId }),
      dropReason: overlay?.dropReason ?? null,
      dropRemarks: overlay?.dropRemarks ?? null,
      conversation: (session?.messages ?? []).map((row) => ({
        id: row.id,
        role: row.role,
        body: row.body,
        createdAt: row.createdAt.toISOString(),
      })),
      fitnessReport: session?.reportJson ? readJsonRecord(session.reportJson) : null,
      assessmentProfile: session ? projectDigitalLeadAssessmentProfile(profile) : null,
      journeyAnswers: snapshot.compassAnswers ? readJsonRecord(snapshot.compassAnswers) : null,
      journeyProgress: opportunity
        ? `${opportunity.lifecycleStatus} · ${opportunity.requirementStage}`
        : null,
      recommendations:
        snapshot.compassRecommendations ??
        snapshot.recommendations ??
        snapshot.compassRecommendationVersions ??
        null,
      enquiryNotes: optionalText(snapshot.compassChannel) || optionalText(session?.attributionJson),
      hasSaarathiConversation: Boolean(session?.messages.length),
      hasCompassJourney: Boolean(opportunity),
      activity: [] as EnterpriseActivityEvent[],
      pendingFollowUp: null as DigitalLeadDetail["pendingFollowUp"],
    };
    const [activity, pendingFollowUp] = await Promise.all([
      listLeadActivity(organizationId, detail),
      pendingFollowUpFor(organizationId, detail),
    ]);
    return { ...detail, activity, pendingFollowUp };
  },

  async act(
    organizationId: string,
    actor: Actor,
    leadKey: string,
    body: Record<string, unknown>,
  ) {
    const detail = await this.detail(organizationId, leadKey);
    const resolvedActor = await resolveActor(actor);
    const action = String(body.action ?? "");
    const now = new Date();

    if (action === "assign") {
      const assignedUserId = String(body.assignedUserId ?? "").trim();
      if (!assignedUserId) throw httpError(400, "ASSIGNEE_REQUIRED", "Select a team member.");
      const assignee = await prisma.user.findFirst({
        where: { id: assignedUserId, isActive: true, role: { not: "VIEWER" } },
        select: { id: true },
      });
      if (!assignee) throw httpError(400, "ASSIGNEE_INVALID", "Select an authorised internal employee.");
      await upsertOverlay(organizationId, leadKey, {
        assignedUserId,
        contactId: detail.contactId,
        quickCompareSessionId: detail.quickCompareSessionId,
        opportunityId: detail.opportunityId,
        workbenchStatus: detail.status === "new" ? "in_progress" : detail.status,
        firstRespondedAt: now,
      });
      if (detail.quickCompareSessionId) {
        await prisma.quickCompareSession.updateMany({
          where: { id: detail.quickCompareSessionId, organizationId },
          data: { claimedByUserId: assignedUserId, lastInteractionAt: now },
        });
      }
      if (detail.opportunityId) {
        await prisma.enterpriseOpportunity.updateMany({
          where: { id: detail.opportunityId, organizationId },
          data: { primaryOwnerUserId: assignedUserId },
        });
      }
      await emitActivity({
        organizationId,
        leadKey,
        title: "Digital lead assigned",
        summary: "Team member assignment updated.",
        actor: resolvedActor,
        contactId: detail.contactId,
        opportunityId: detail.opportunityId,
        payload: { assignedUserId },
      });
      return this.detail(organizationId, leadKey);
    }

    if (action === "status") {
      const next = String(body.status ?? "") as DigitalLeadStatus;
      if (!["new", "in_progress", "follow_up", "on_hold"].includes(next)) {
        throw httpError(400, "STATUS_NOT_ALLOWED", "Use Convert or Drop for those lifecycle changes.");
      }
      if (detail.status === "converted" || detail.status === "dropped") {
        throw httpError(409, "STATUS_LOCKED", "Converted or dropped leads cannot change to this status here.");
      }
      await upsertOverlay(organizationId, leadKey, {
        workbenchStatus: next,
        contactId: detail.contactId,
        quickCompareSessionId: detail.quickCompareSessionId,
        opportunityId: detail.opportunityId,
        firstRespondedAt: now,
        holdReason: next === "on_hold" ? String(body.holdReason ?? "").trim() || null : null,
        heldAt: next === "on_hold" ? now : null,
      });
      await emitActivity({
        organizationId,
        leadKey,
        title: "Digital lead status changed",
        summary: `Status set to ${DIGITAL_LEAD_STATUS_LABELS[next]}.`,
        actor: resolvedActor,
        contactId: detail.contactId,
        opportunityId: detail.opportunityId,
        payload: { from: detail.status, to: next },
      });
      return this.detail(organizationId, leadKey);
    }

    if (action === "reactivate") {
      if (detail.status !== "on_hold" && detail.status !== "dropped") {
        throw httpError(409, "NOT_HELD", "Only On Hold or Dropped leads can be reactivated.");
      }
      await upsertOverlay(organizationId, leadKey, {
        workbenchStatus: "in_progress",
        holdReason: null,
        heldAt: null,
        dropReason: null,
        dropRemarks: null,
        droppedAt: null,
        droppedByUserId: null,
        firstRespondedAt: now,
      });
      await emitActivity({
        organizationId,
        leadKey,
        title: "Digital lead reactivated",
        summary: "Governed reactivation recorded.",
        actor: resolvedActor,
        contactId: detail.contactId,
        opportunityId: detail.opportunityId,
      });
      return this.detail(organizationId, leadKey);
    }

    if (action === "note" || action === "activity") {
      const remarks = String(body.remarks ?? "").trim();
      if (!remarks) throw httpError(400, "REMARKS_REQUIRED", "Enter the activity or discussion note.");
      await upsertOverlay(organizationId, leadKey, {
        contactId: detail.contactId,
        quickCompareSessionId: detail.quickCompareSessionId,
        opportunityId: detail.opportunityId,
        workbenchStatus: detail.status === "new" ? "in_progress" : detail.status === "converted" ? "converted" : detail.status,
        firstRespondedAt: now,
      });
      await emitActivity({
        organizationId,
        leadKey,
        title: action === "note" ? "Discussion note recorded" : "Digital lead activity recorded",
        summary: remarks,
        actor: resolvedActor,
        contactId: detail.contactId,
        opportunityId: detail.opportunityId,
      });
      return this.detail(organizationId, leadKey);
    }

    if (action === "follow_up") {
      const dueOn = String(body.dueOn ?? "").trim();
      const remarks = String(body.remarks ?? "").trim();
      if (!dueOn) throw httpError(400, "DUE_REQUIRED", "Follow-up date is required.");
      if (!remarks) throw httpError(400, "REMARKS_REQUIRED", "Follow-up remarks are required.");
      const dueDate = new Date(dueOn);
      if (Number.isNaN(dueDate.getTime())) {
        throw httpError(400, "DUE_INVALID", "Enter a valid follow-up date and time.");
      }
      const dueIso = dueDate.toISOString();
      const autoRuleId = `digital-lead-follow-up:${leadKey}`;
      const entityId = detail.opportunityId || detail.contactId || leadKey;
      const existing = await prisma.enterpriseEngineTask.findFirst({
        where: { organizationId, autoRuleId, entityId },
      });
      let taskId: string;
      if (existing) {
        const current = existing.taskJson as unknown as EteTask;
        const updated: EteTask = {
          ...current,
          dueOn: dueIso,
          description: remarks,
          assigneeRef: detail.assignedUserId || resolvedActor.userId,
          modifiedBy: resolvedActor.userId,
          modifiedOn: now.toISOString(),
          status: current.status === "completed" || current.status === "cancelled" ? "open" : current.status,
        };
        await saveEnterpriseTaskState(organizationId, updated);
        taskId = existing.id;
      } else {
        const task = registerEteTask({
          taskType: detail.opportunityId ? ETE_TASK_TYPES.OPPORTUNITY : ETE_TASK_TYPES.INDEPENDENT,
          category: "workflow",
          assigneeRef: detail.assignedUserId || resolvedActor.userId,
          createdBy: resolvedActor.userId,
          contactId: detail.contactId ?? undefined,
          opportunityRef: detail.opportunityId ?? undefined,
          entityKind: detail.opportunityId ? "Opportunity" : "Customer",
          entityId,
          workType: "Customer Call",
          predefinedDescription: "Call Customer",
          title: "Digital lead follow-up",
          description: remarks,
          priority: "high",
          dueOn: dueIso,
          autoRuleId,
          systemGenerated: false,
        });
        await persistEnterpriseTasks({
          organizationId,
          tasks: [task],
          businessEvent: "digital_lead_follow_up",
        });
        taskId = task.id;
      }
      if (detail.status !== "converted" && detail.status !== "dropped") {
        await upsertOverlay(organizationId, leadKey, {
          workbenchStatus: "follow_up",
          contactId: detail.contactId,
          quickCompareSessionId: detail.quickCompareSessionId,
          opportunityId: detail.opportunityId,
          firstRespondedAt: now,
        });
      }
      await emitActivity({
        organizationId,
        leadKey,
        title: existing ? "Follow-up updated" : "Follow-up scheduled",
        summary: remarks,
        actor: resolvedActor,
        contactId: detail.contactId,
        opportunityId: detail.opportunityId,
        payload: { dueOn: dueIso, taskId },
      });
      return this.detail(organizationId, leadKey);
    }

    if (action === "drop") {
      if (detail.opportunityId) {
        throw httpError(409, "CONVERTED_LEAD", "Open the Opportunity to continue operational work. Converted digital arrivals are not dropped here.");
      }
      const payload = assertDropPayload(body.reason, body.remarks);
      if (!isDigitalLeadDropReason(payload.reason)) {
        throw httpError(400, "DROP_REASON_INVALID", "Select a governed drop reason.");
      }
      await prisma.$transaction(async (tx) => {
        await tx.digitalLeadDeskState.upsert({
          where: { organizationId_leadKey: { organizationId, leadKey } },
          create: {
            organizationId,
            leadKey,
            contactId: detail.contactId,
            quickCompareSessionId: detail.quickCompareSessionId,
            opportunityId: detail.opportunityId,
            workbenchStatus: "dropped",
            dropReason: payload.reason,
            dropRemarks: payload.remarks,
            droppedByUserId: actor.userId,
            droppedAt: now,
          },
          update: {
            workbenchStatus: "dropped",
            dropReason: payload.reason,
            dropRemarks: payload.remarks,
            droppedByUserId: actor.userId,
            droppedAt: now,
          },
        });
      });
      await emitActivity({
        organizationId,
        leadKey,
        title: "Digital lead dropped",
        summary: payload.remarks,
        actor: resolvedActor,
        contactId: detail.contactId,
        opportunityId: detail.opportunityId,
        payload: { reason: payload.reason },
      });
      return this.detail(organizationId, leadKey);
    }

    if (action === "convert") {
      if (body.confirm !== true) {
        throw httpError(400, "CONFIRM_REQUIRED", "Confirm Opportunity creation before converting this lead.");
      }
      if (detail.opportunityId) {
        await upsertOverlay(organizationId, leadKey, {
          workbenchStatus: "converted",
          opportunityId: detail.opportunityId,
          convertedByUserId: actor.userId,
          convertedAt: now,
        });
        return this.detail(organizationId, `opp:${detail.opportunityId}`);
      }
      if (!detail.contactId) throw httpError(400, "CONTACT_REQUIRED", "Customer identity is required to create an Opportunity.");

      const lockKey = `digital-lead-convert:${organizationId}:${detail.contactId}:${detail.productLabel}`;
      await prisma.$executeRaw`SELECT pg_advisory_lock(872023, hashtext(${lockKey}))`;
      try {
        const existing = await prisma.enterpriseOpportunity.findFirst({
          where: {
            organizationId,
            primaryContactId: detail.contactId,
            isDeleted: false,
            sourceCode: { in: [...DIGITAL_COMPASS_SOURCE_CODES] },
            ...(detail.productLabel !== "Not Specified" ? { productLabel: detail.productLabel } : {}),
          },
          orderBy: { createdAt: "desc" },
        });
        const created =
          existing ??
          (await enterpriseOpportunityService.createOpportunity(
            {
              primaryContactId: detail.contactId,
              createAsDialogue: true,
              lifecycleStatus: "dialogue",
              requirementStage: "dialogue",
              primaryContactName: detail.customerName,
              primaryContactMobile: detail.mobile,
              sourceCode: "website_compass",
              sourceCampaignLabel: detail.campaignLabel,
            },
            actor.userId,
          ));
        const opportunityId = String((created as { id: string }).id);
        if (detail.quickCompareSessionId) {
          await prisma.quickCompareSession.updateMany({
            where: { id: detail.quickCompareSessionId, organizationId },
            data: { linkedOpportunityId: opportunityId },
          });
        }
        const nextKey = `opp:${opportunityId}`;
        await upsertOverlay(organizationId, nextKey, {
          workbenchStatus: "converted",
          contactId: detail.contactId,
          quickCompareSessionId: detail.quickCompareSessionId,
          opportunityId,
          convertedByUserId: actor.userId,
          convertedAt: now,
          assignedUserId: detail.assignedUserId,
        });
        await emitActivity({
          organizationId,
          leadKey: nextKey,
          title: "Digital lead converted",
          summary: "Opportunity created and linked.",
          actor: resolvedActor,
          contactId: detail.contactId,
          opportunityId,
        });
        return this.detail(organizationId, nextKey);
      } finally {
        await prisma.$executeRaw`SELECT pg_advisory_unlock(872023, hashtext(${lockKey}))`;
      }
    }

    throw httpError(400, "UNKNOWN_ACTION", "Unsupported workbench action.");
  },
};
