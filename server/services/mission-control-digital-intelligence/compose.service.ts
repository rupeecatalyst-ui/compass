/**
 * Mission Control digital intelligence compose.
 * Reads Digital Lead Workbench, Opportunity, Deal, COMPASS assessment, Document Registry,
 * and Quick Compare session records. Does not create a parallel analytics store.
 */

import { prisma } from "@server/lib/prisma";
import { digitalLeadWorkbenchService } from "@server/services/digital-lead-workbench/digital-lead-workbench.service";
import { DIGITAL_LEAD_WORKBENCH_ROUTE } from "@/constants/digital-lead-workbench";
import { FRESH_LOGIN_DEAL_STAGES } from "@/constants/opportunity-business-source";
import {
  applyDigitalRegisterFilters,
  deriveMissionControlDigitalIntelligence,
} from "@/lib/mission-control-digital-intelligence";
import { readJsonRecord } from "@/lib/digital-lead-workbench/attribution";
import type {
  MissionControlDigitalIntelligencePack,
  MissionControlDigitalIntelligenceResponse,
  MissionControlDigitalRegisterRow,
} from "@/types/mission-control-digital-intelligence";

const SANCTION_STAGES = new Set(["final_approved", "closure_wip", "sanctioned", "approved"]);
const DISBURSED_STAGES = new Set([
  "disbursed",
  "disbursement",
  "partially_disbursed",
  "fully_disbursed",
  "won",
]);
const LOGIN_STAGES = new Set<string>(FRESH_LOGIN_DEAL_STAGES);

function isolatedScope(): "isolated_certification" | "governed_records" {
  const url = process.env.DATABASE_URL ?? "";
  return url.includes("127.0.0.1") || url.includes("localhost")
    ? "isolated_certification"
    : "governed_records";
}

function amount(value: unknown): number | null {
  if (value == null || value === "") return null;
  const next = Number(value);
  return Number.isFinite(next) ? next : null;
}

function laterIso(values: Array<string | Date | null | undefined>): string | null {
  let latest: number | null = null;
  for (const value of values) {
    if (!value) continue;
    const time = value instanceof Date ? value.getTime() : new Date(value).getTime();
    if (!Number.isFinite(time)) continue;
    if (latest == null || time > latest) latest = time;
  }
  return latest == null ? null : new Date(latest).toISOString();
}

function eligibilityFromAssessment(snapshot: unknown, lenderCards: unknown): {
  status: string;
  availability: "actual" | "unavailable";
} {
  const rec = readJsonRecord(snapshot);
  const outcome = typeof rec.outcome === "string" ? rec.outcome : "";
  const cards = Array.isArray(lenderCards) ? lenderCards : [];
  if (outcome === "lender_offers") {
    return { status: cards.length > 0 ? "Eligible — lender matches" : "Eligible", availability: "actual" };
  }
  if (outcome === "assisted_offer") {
    return { status: "Assisted review", availability: "actual" };
  }
  return { status: "Not assessed", availability: "unavailable" };
}

function uniqueSorted(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

export async function composeMissionControlDigitalIntelligence(input: {
  organizationId: string;
  query?: URLSearchParams;
  asOf?: string;
}): Promise<MissionControlDigitalIntelligenceResponse> {
  const recordScope = isolatedScope();
  const leads = await digitalLeadWorkbenchService.compose(input.organizationId);
  const opportunityIds = [...new Set(leads.map((row) => row.opportunityId).filter((id): id is string => Boolean(id)))];
  const contactIds = [...new Set(leads.map((row) => row.contactId).filter((id): id is string => Boolean(id)))];
  const sessionIds = [...new Set(leads.map((row) => row.quickCompareSessionId).filter((id): id is string => Boolean(id)))];

  const [
    opportunities,
    contacts,
    assessments,
    deals,
    documents,
    overlays,
    sessions,
    unidentifiedJourneyStarts,
    priorOpportunities,
    sessionAttributions,
  ] = await Promise.all([
    opportunityIds.length
      ? prisma.enterpriseOpportunity.findMany({
          where: { organizationId: input.organizationId, id: { in: opportunityIds }, isDeleted: false },
          select: {
            id: true,
            opportunityNumber: true,
            lifecycleStatus: true,
            productLabel: true,
            requestedAmount: true,
            cityLabel: true,
            stateLabel: true,
            employmentTypeCode: true,
            advantageCommittedAmount: true,
            updatedAt: true,
            createdAt: true,
            primaryContactId: true,
            snapshot: true,
          },
        })
      : Promise.resolve([]),
    contactIds.length
      ? prisma.ecmContact.findMany({
          where: { organizationId: input.organizationId, id: { in: contactIds } },
          select: { id: true, city: true, state: true, employmentType: true },
        })
      : Promise.resolve([]),
    opportunityIds.length
      ? prisma.compassHomeLoanAssessment.findMany({
          where: { organizationId: input.organizationId, opportunityId: { in: opportunityIds } },
          select: {
            opportunityId: true,
            journeyStatus: true,
            recommendationSnapshotJson: true,
            lenderAssessmentsJson: true,
            assessedAt: true,
            updatedAt: true,
          },
        })
      : Promise.resolve([]),
    opportunityIds.length
      ? prisma.enterpriseDeal.findMany({
          where: {
            organizationId: input.organizationId,
            opportunityId: { in: opportunityIds },
            isDeleted: false,
            archived: false,
          },
          select: {
            id: true,
            dealNumber: true,
            opportunityId: true,
            grossStage: true,
            updatedAt: true,
          },
        })
      : Promise.resolve([]),
    opportunityIds.length
      ? prisma.enterpriseTransactionDocument.groupBy({
          by: ["opportunityId"],
          where: { organizationId: input.organizationId, opportunityId: { in: opportunityIds } },
          _count: { _all: true },
        })
      : Promise.resolve([]),
    prisma.digitalLeadDeskState.findMany({
      where: { organizationId: input.organizationId },
      select: {
        leadKey: true,
        dropReason: true,
        firstRespondedAt: true,
        updatedAt: true,
        assignedUserId: true,
      },
    }),
    sessionIds.length
      ? prisma.quickCompareSession.findMany({
          where: { organizationId: input.organizationId, id: { in: sessionIds } },
          select: {
            id: true,
            lastInteractionAt: true,
            reportJson: true,
            employmentType: true,
            profileJson: true,
            attributionJson: true,
          },
        })
      : Promise.resolve([]),
    prisma.quickCompareSession.count({
      where: { organizationId: input.organizationId, contactId: null, status: { not: "redacted" } },
    }),
    contactIds.length
      ? prisma.enterpriseOpportunity.findMany({
          where: {
            organizationId: input.organizationId,
            isDeleted: false,
            primaryContactId: { in: contactIds },
          },
          select: { id: true, primaryContactId: true, createdAt: true },
        })
      : Promise.resolve([]),
    prisma.quickCompareSession.findMany({
      where: { organizationId: input.organizationId, status: { not: "redacted" } },
      select: { attributionJson: true },
    }),
  ]);

  const opportunityById = new Map(opportunities.map((row) => [row.id, row]));
  const contactById = new Map(contacts.map((row) => [row.id, row]));
  const assessmentByOpp = new Map(assessments.map((row) => [row.opportunityId, row]));
  const dealsByOpp = new Map<string, typeof deals>();
  for (const deal of deals) {
    if (!deal.opportunityId) continue;
    const list = dealsByOpp.get(deal.opportunityId) ?? [];
    list.push(deal);
    dealsByOpp.set(deal.opportunityId, list);
  }
  const docsByOpp = new Map(documents.map((row) => [row.opportunityId, row._count._all]));
  const overlayByLead = new Map(overlays.map((row) => [row.leadKey, row]));
  const sessionById = new Map(sessions.map((row) => [row.id, row]));
  const priorByContact = new Map<string, Array<{ id: string; createdAt: Date }>>();
  for (const row of priorOpportunities) {
    if (!row.primaryContactId) continue;
    const list = priorByContact.get(row.primaryContactId) ?? [];
    list.push({ id: row.id, createdAt: row.createdAt });
    priorByContact.set(row.primaryContactId, list);
  }

  const register: MissionControlDigitalRegisterRow[] = leads.map((lead) => {
    const opportunity = lead.opportunityId ? opportunityById.get(lead.opportunityId) : undefined;
    const contact = lead.contactId ? contactById.get(lead.contactId) : undefined;
    const assessment = lead.opportunityId ? assessmentByOpp.get(lead.opportunityId) : undefined;
    const linkedDeals = lead.opportunityId ? dealsByOpp.get(lead.opportunityId) ?? [] : [];
    const overlay = overlayByLead.get(lead.leadKey);
    const session = lead.quickCompareSessionId ? sessionById.get(lead.quickCompareSessionId) : undefined;
    const profile = readJsonRecord(session?.profileJson);
    const requested =
      amount(opportunity?.requestedAmount) ?? amount(profile.loanAmount) ?? amount(profile.requiredAmount);
    const city = opportunity?.cityLabel?.trim() || contact?.city?.trim() || "";
    const state = opportunity?.stateLabel?.trim() || contact?.state?.trim() || "";
    const geographyLabel = [city, state].filter(Boolean).join(", ") || "Not captured";
    const eligibility = assessment
      ? eligibilityFromAssessment(assessment.recommendationSnapshotJson, assessment.lenderAssessmentsJson)
      : session?.reportJson
        ? { status: "Recommendation recorded", availability: "actual" as const }
        : { status: "Not assessed", availability: "unavailable" as const };
    const lost =
      lead.status === "dropped" ||
      opportunity?.lifecycleStatus === "lost" ||
      opportunity?.lifecycleStatus === "cancelled";
    const converted =
      opportunity?.lifecycleStatus === "converted_to_deal" ||
      opportunity?.lifecycleStatus === "completed" ||
      linkedDeals.length > 0;
    const prior = lead.contactId ? priorByContact.get(lead.contactId) ?? [] : [];
    const earlier = prior.filter((row) => row.id !== lead.opportunityId && row.createdAt < new Date(lead.receivedAt));
    const customerKind = !lead.contactId ? "unidentified" : earlier.length > 0 ? "returning" : "new";
    const employment =
      opportunity?.employmentTypeCode?.trim() ||
      session?.employmentType?.trim() ||
      contact?.employmentType?.trim() ||
      "Not captured";

    return {
      leadKey: lead.leadKey,
      receivedAt: lead.receivedAt,
      customerOrJourneyRef: lead.opportunityNumber || lead.customerName || lead.leadKey,
      productLabel: lead.productLabel || opportunity?.productLabel || "Not Specified",
      requestedAmount: requested,
      requestedAmountAvailability: requested == null ? "unavailable" : "actual",
      geographyLabel,
      geographyAvailability: geographyLabel === "Not captured" ? "unavailable" : "actual",
      sourceLabel: lead.acquisitionChannelLabel,
      campaignLabel: lead.campaignLabel || lead.campaignId || "Unattributed",
      campaignAvailability: lead.campaignLabel || lead.campaignId ? "actual" : "unattributed",
      journeyOrOpportunityStatus: opportunity?.lifecycleStatus || lead.statusLabel,
      eligibilityStatus: overlay?.dropReason ? `Dropped — ${overlay.dropReason}` : eligibility.status,
      eligibilityAvailability: overlay?.dropReason ? "actual" : eligibility.availability,
      assignedLabel: lead.assignedLabel,
      assignedUserId: lead.assignedUserId,
      lastActivityAt: laterIso([
        overlay?.updatedAt,
        overlay?.firstRespondedAt,
        opportunity?.updatedAt,
        assessment?.updatedAt,
        session?.lastInteractionAt,
        ...linkedDeals.map((deal) => deal.updatedAt),
        lead.receivedAt,
      ]),
      opportunityId: lead.opportunityId,
      opportunityNumber: lead.opportunityNumber,
      opportunityHref: lead.opportunityHref,
      dealRefs: linkedDeals.map((deal) => ({
        dealId: deal.id,
        dealNumber: deal.dealNumber,
        href: `/deals/${deal.id}`,
      })),
      workbenchHref: `${DIGITAL_LEAD_WORKBENCH_ROUTE}?lead=${encodeURIComponent(lead.leadKey)}`,
      conversionStatus: lost ? "lost" : converted ? "converted" : "open",
      employmentLabel: employment,
      customerKind,
    };
  });

  register.sort((a, b) => new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime());

  const extrasFor = (rows: MissionControlDigitalRegisterRow[]) => {
    const oppIds = new Set(rows.map((row) => row.opportunityId).filter((id): id is string => Boolean(id)));
    const scopedAssessments = assessments.filter((row) => oppIds.has(row.opportunityId));
    const scopedDeals = deals.filter((row) => row.opportunityId && oppIds.has(row.opportunityId));
    return {
      assessmentsCompleted: scopedAssessments.filter((row) => row.journeyStatus === "assessed" || Boolean(row.assessedAt)).length,
      lenderMatchAssessments: scopedAssessments.filter((row) => Array.isArray(row.lenderAssessmentsJson) && row.lenderAssessmentsJson.length > 0).length,
      documentsUploaded: [...oppIds].reduce((sum, id) => sum + (docsByOpp.get(id) ?? 0), 0),
      advantageCommitments: opportunities.filter((row) => oppIds.has(row.id) && row.advantageCommittedAmount != null).length,
      capturedLandingPages:
        opportunities.filter((row) => {
          const snapshot = readJsonRecord(row.snapshot);
          return Boolean(snapshot.landingPath || snapshot.landing_path);
        }).length +
        sessionAttributions.filter((row) => {
          const attribution = readJsonRecord(row.attributionJson);
          return Boolean(attribution.landing_path || attribution.landingPath);
        }).length,
      capturedCreatives:
        opportunities.filter((row) => {
          const snapshot = readJsonRecord(row.snapshot);
          return Boolean(snapshot.utmContent || snapshot.utm_content);
        }).length +
        sessionAttributions.filter((row) => {
          const attribution = readJsonRecord(row.attributionJson);
          return Boolean(attribution.utm_content || attribution.utmContent);
        }).length,
      dealsLinked: scopedDeals.length,
      logins: scopedDeals.filter((row) => LOGIN_STAGES.has((row.grossStage ?? "").toLowerCase())).length,
      sanctions: scopedDeals.filter((row) => SANCTION_STAGES.has((row.grossStage ?? "").toLowerCase())).length,
      disbursements: scopedDeals.filter((row) => DISBURSED_STAGES.has((row.grossStage ?? "").toLowerCase())).length,
    };
  };

  const filtered = input.query ? applyDigitalRegisterFilters(register, input.query) : register;
  const pack = deriveMissionControlDigitalIntelligence({
    register: filtered,
    unidentifiedJourneyStarts,
    recordScope,
    asOf: input.asOf,
    extras: extrasFor(filtered),
  });

  return {
    ...pack,
    live: true,
    filteredCount: filtered.length,
    filterOptions: {
      products: uniqueSorted(register.map((row) => row.productLabel)),
      geographies: uniqueSorted(register.map((row) => row.geographyLabel)),
      sources: uniqueSorted(register.map((row) => row.sourceLabel)),
      campaigns: uniqueSorted(register.map((row) => row.campaignLabel)),
      employees: [
        { id: "unassigned", label: "Unassigned" },
        ...uniqueSorted(register.map((row) => row.assignedUserId ?? "")).map((id) => ({
          id,
          label: register.find((row) => row.assignedUserId === id)?.assignedLabel || "Assigned",
        })),
      ],
      eligibility: uniqueSorted(register.map((row) => row.eligibilityStatus)),
      conversion: ["open", "converted", "lost"],
    },
  };
}

export async function composeMissionControlDigitalSnapshot(input: {
  organizationId: string;
  asOf?: string;
}): Promise<MissionControlDigitalIntelligencePack> {
  const live = await composeMissionControlDigitalIntelligence(input);
  const { live: _live, filteredCount: _filtered, filterOptions: _options, ...pack } = live;
  return { ...pack, register: [] };
}
