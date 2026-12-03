/**
 * CO-ARCH-002-W1/W2 — Enterprise Deal Engine repository (no UI).
 * Append-only timeline & snapshots enforced here.
 */
import type {
  DealCounterpartyType,
  DealDocumentLinkStatus,
  DealLifecycleStatus,
  DealOperationalStatus,
  DealPriority,
  DealProductFamily,
  Prisma,
  PrismaClient,
} from "@prisma/client";
import { prisma } from "@server/lib/prisma";
import { ENTERPRISE_DEAL_SOFT_DELETE_MODULE } from "@/constants/enterprise-deal-registry";
import type { EnterpriseDealSearchQuery } from "@/types/enterprise-deal";
import { allocateDealNumberInTransaction } from "@server/services/enterprise-deal/deal-number.service";
import { POST_DISBURSEMENT_CONFIRMATION_DELAY_HOURS } from "@/constants/post-disbursement-confirmation";
import {
  DealConflictError,
  DealNotFoundError,
  DealValidationError,
  assertSelectedLenderProgram,
} from "@server/services/enterprise-deal/deal-validation";
import { emitDealTimelineToEarBestEffort } from "@server/services/enterprise-activity/deal-timeline-ear";
import { buildDealVisibilityOrFilters } from "@server/services/enterprise-case-visibility/build-visibility-where";

/**
 * Create the pending PDC schedule if missing. Existing rows are never overwritten.
 * Does not update EnterpriseDeal (preserves updatedAt / disbursedAt).
 */
/**
 * Serialises Deal cancellation with Accounting Case creation.
 * The Deal row lock is held until the surrounding transaction commits.
 * A database error escapes the transaction, so the Deal is not cancelled.
 */
export async function lockDealForAccountingBoundary(
  tx: Prisma.TransactionClient,
  input: { organizationId: string; dealId: string; intent: "cancel" | "accounting" },
) {
  const locked = await tx.$queryRaw<Array<{ id: string; lifecycle_status: string }>>`
    SELECT id, lifecycle_status
    FROM enterprise_deals
    WHERE id = ${input.dealId}
      AND organization_id = ${input.organizationId}
      AND is_deleted = false
    FOR UPDATE
  `;
  if (locked.length === 0) throw new DealNotFoundError();
  if (input.intent === "cancel") {
    const accountingCase = await tx.enterpriseAccountingCase.findFirst({
      where: { organizationId: input.organizationId, dealId: input.dealId },
      select: { id: true },
    });
    if (accountingCase) {
      throw new DealValidationError(
        "Deals linked to an Accounting Case cannot be cancelled.",
      );
    }
  }
  if (input.intent === "accounting" && locked[0]?.lifecycle_status === "cancelled") {
    throw new DealValidationError(
      "A cancelled Deal cannot be linked to an Accounting Case.",
    );
  }
}

export async function ensurePendingPostDisbursementSchedule(
  db: Prisma.TransactionClient | PrismaClient,
  input: { organizationId: string; dealId: string; dueAt: Date },
) {
  return db.enterprisePostDisbursementSchedule.upsert({
    where: { dealId: input.dealId },
    create: {
      organizationId: input.organizationId,
      dealId: input.dealId,
      dueAt: input.dueAt,
      status: "pending",
    },
    update: {},
  });
}

export type CreateEnterpriseDealInput = {
  organizationId: string;
  productFamily: DealProductFamily;
  grossStage: string;
  /** CO-ARCH-003 BI-2 — required */
  opportunityId: string;
  /** CO-ARCH-003 BI-3 — required */
  lenderId: string;
  lenderProgramId?: string | null;
  actorUserId?: string | null;
  legacyLoanFileId?: string | null;
  fileNumber?: string | null;
  productId?: string | null;
  productCode?: string | null;
  productLabel?: string | null;
  transactionType?: string | null;
  lifecyclePhase?: string | null;
  subStage?: string | null;
  primaryContactId?: string | null;
  primaryContactName?: string | null;
  primaryContactMobile?: string | null;
  primaryContactEmail?: string | null;
  companyId?: string | null;
  relationshipManagerUserId?: string | null;
  relationshipManagerName?: string | null;
  primaryOwnerUserId?: string | null;
  assignmentMode?: string | null;
  priority?: DealPriority;
  requestedAmount?: Prisma.Decimal | number | null;
  currencyCode?: string;
  snapshot?: Prisma.InputJsonValue | null;
  lendingExtension?: Prisma.InputJsonValue | null;
  commercialTerms?: Prisma.InputJsonValue | null;
  primaryCounterpartyName?: string | null;
  invoicePartyType?: string | null;
  invoicePartySpecify?: string | null;
  invoicePartyContactId?: string | null;
  invoicePartyId?: string | null;
};

function buildWorkingSnapshot(input: CreateEnterpriseDealInput): Prisma.InputJsonValue {
  if (input.snapshot) return input.snapshot;
  return {
    primaryContact: {
      id: input.primaryContactId ?? null,
      name: input.primaryContactName ?? null,
      mobile: input.primaryContactMobile ?? null,
      email: input.primaryContactEmail ?? null,
    },
    company: {
      id: input.companyId ?? null,
      name:
        (input.snapshot &&
        typeof input.snapshot === "object" &&
        !Array.isArray(input.snapshot) &&
        typeof (input.snapshot as Record<string, unknown>).companyName === "string"
          ? ((input.snapshot as Record<string, unknown>).companyName as string)
          : null) ??
        null,
    },
    primaryBorrowerKind: input.companyId ? "company" : "individual",
    companyName:
      (input.snapshot &&
      typeof input.snapshot === "object" &&
      !Array.isArray(input.snapshot) &&
      typeof (input.snapshot as Record<string, unknown>).companyName === "string"
        ? ((input.snapshot as Record<string, unknown>).companyName as string)
        : null) ?? null,
    product: {
      id: input.productId ?? null,
      code: input.productCode ?? null,
      label: input.productLabel ?? null,
      family: input.productFamily,
      transactionType: input.transactionType ?? null,
    },
    stage: {
      grossStage: input.grossStage,
      subStage: input.subStage ?? null,
      lifecyclePhase: input.lifecyclePhase ?? null,
    },
  };
}

export class EnterpriseDealRepository {
  async findById(organizationId: string, dealId: string, opts?: { includeDeleted?: boolean }) {
    return prisma.enterpriseDeal.findFirst({
      where: {
        id: dealId,
        organizationId,
        ...(opts?.includeDeleted ? {} : { isDeleted: false }),
      },
    });
  }

  async findByLegacyLoanFileId(organizationId: string, legacyLoanFileId: string) {
    // Prefer an active per-lender Deal; fall back to any non-deleted bridge row
    const withLender = await prisma.enterpriseDeal.findFirst({
      where: {
        organizationId,
        legacyLoanFileId,
        isDeleted: false,
        lenderId: { not: null },
      },
      orderBy: { createdAt: "asc" },
    });
    if (withLender) return withLender;
    return prisma.enterpriseDeal.findFirst({
      where: { organizationId, legacyLoanFileId, isDeleted: false },
      orderBy: { createdAt: "asc" },
    });
  }

  async findManyByLegacyLoanFileId(organizationId: string, legacyLoanFileId: string) {
    return prisma.enterpriseDeal.findMany({
      where: { organizationId, legacyLoanFileId, isDeleted: false },
      orderBy: { createdAt: "asc" },
    });
  }

  async findByOpportunityAndLender(
    organizationId: string,
    opportunityId: string,
    lenderId: string,
  ) {
    return prisma.enterpriseDeal.findFirst({
      where: {
        organizationId,
        opportunityId,
        lenderId,
        isDeleted: false,
      },
    });
  }

  /** CO-ARCH-007 — All lender Deals for an Opportunity (SSOT list). */
  async listByOpportunity(organizationId: string, opportunityId: string) {
    return prisma.enterpriseDeal.findMany({
      where: {
        organizationId,
        opportunityId,
        isDeleted: false,
        lenderId: { not: null },
      },
      orderBy: [{ updatedAt: "desc" }, { createdAt: "asc" }],
    });
  }

  async findByDealNumber(organizationId: string, dealNumber: string) {
    return prisma.enterpriseDeal.findFirst({
      where: { organizationId, dealNumber, isDeleted: false },
    });
  }

  /**
   * Creates a Deal with immutable Deal Number, working snapshot, historical snapshot v1,
   * and append-only timeline event `deal_created`. Health fields remain null (ARB A3).
   */
  async createDeal(input: CreateEnterpriseDealInput) {
    if (!input.opportunityId?.trim()) {
      throw new DealValidationError("opportunityId is required (BI-2)");
    }
    if (!input.lenderId?.trim()) {
      throw new DealValidationError("lenderId is required (BI-3)");
    }

    const opportunity = await prisma.enterpriseOpportunity.findFirst({
      where: {
        id: input.opportunityId,
        organizationId: input.organizationId,
        isDeleted: false,
      },
    });
    if (!opportunity) {
      throw new DealValidationError("opportunityId must reference a valid Opportunity");
    }

    const lender = await prisma.enterpriseLender.findFirst({
      where: {
        id: input.lenderId,
        organizationId: input.organizationId,
        isDeleted: false,
      },
    });
    if (!lender) {
      throw new DealValidationError("lenderId must reference a valid Lender");
    }

    if (input.lenderProgramId) {
      const program = await prisma.enterpriseLenderProgram.findFirst({
        where: {
          id: input.lenderProgramId,
          organizationId: input.organizationId,
          lenderId: input.lenderId,
          isDeleted: false,
        },
      });
      assertSelectedLenderProgram({
        programId: input.lenderProgramId,
        programLenderId: program?.lenderId ?? null,
        selectedLenderId: input.lenderId,
      });
    }

    const existingPair = await this.findByOpportunityAndLender(
      input.organizationId,
      input.opportunityId,
      input.lenderId,
    );
    if (existingPair) return existingPair;

    const now = new Date();
    const snapshot = buildWorkingSnapshot(input);
    const actor = input.actorUserId ?? null;

    // CO-QA-005 — Single interactive transaction: number allocate + create + snapshot + timeline.
    // Sequential allocateDealNumber() + $transaction doubled pool checkout pressure under
    // Supabase PgBouncer (6543) and default maxWait=2s → "Unable to start a transaction…".
    const created = await prisma.$transaction(async (tx) => {
      const dealNumber = await allocateDealNumberInTransaction(tx, input.organizationId);
      const deal = await tx.enterpriseDeal.create({
        data: {
          organizationId: input.organizationId,
          dealNumber,
          opportunityId: input.opportunityId,
          lenderId: input.lenderId,
          lenderProgramId: input.lenderProgramId ?? null,
          legacyLoanFileId: input.legacyLoanFileId ?? null,
          fileNumber: input.fileNumber ?? null,
          productFamily: input.productFamily,
          productId: input.productId ?? opportunity.productId ?? null,
          productCode: input.productCode ?? opportunity.productCode ?? null,
          productLabel: input.productLabel ?? opportunity.productLabel ?? null,
          transactionType: input.transactionType ?? opportunity.transactionType ?? null,
          lifecyclePhase: input.lifecyclePhase ?? null,
          grossStage: input.grossStage,
          subStage: input.subStage ?? null,
          lifecycleStatus: "active" satisfies DealLifecycleStatus,
          operationalStatus: "on_track" satisfies DealOperationalStatus,
          stageEnteredAt: now,
          primaryContactId:
            input.primaryContactId ?? opportunity.primaryContactId ?? null,
          primaryContactName:
            input.primaryContactName ?? opportunity.primaryContactName ?? null,
          primaryContactMobile:
            input.primaryContactMobile ?? opportunity.primaryContactMobile ?? null,
          primaryContactEmail:
            input.primaryContactEmail ?? opportunity.primaryContactEmail ?? null,
          companyId: input.companyId ?? opportunity.companyId ?? null,
          relationshipManagerUserId:
            input.relationshipManagerUserId ??
            opportunity.relationshipManagerUserId ??
            null,
          relationshipManagerName:
            input.relationshipManagerName ??
            opportunity.relationshipManagerName ??
            null,
          primaryOwnerUserId:
            input.primaryOwnerUserId ??
            opportunity.primaryOwnerUserId ??
            null,
          assignmentMode: input.assignmentMode ?? "inherited",
          priority: input.priority ?? "medium",
          requestedAmount: input.requestedAmount ?? opportunity.requestedAmount ?? null,
          currencyCode: input.currencyCode ?? opportunity.currencyCode ?? "INR",
          snapshot,
          lendingExtension: input.lendingExtension ?? undefined,
          commercialTerms: input.commercialTerms ?? undefined,
          primaryCounterpartyType: "lender",
          primaryCounterpartyId: input.lenderId,
          primaryCounterpartyName:
            input.primaryCounterpartyName ??
            lender.displayName ??
            lender.label ??
            lender.legalName,
          primaryCounterpartyProgramId: input.lenderProgramId ?? null,
          invoicePartyType: input.invoicePartyType ?? null,
          invoicePartySpecify: input.invoicePartySpecify ?? null,
          invoicePartyContactId: input.invoicePartyContactId ?? null,
          invoicePartyId: input.invoicePartyId ?? null,
          healthScore: null,
          healthBand: null,
          healthComputedAt: null,
          healthPayload: undefined,
          createdBy: actor,
          updatedBy: actor,
        },
      });

      await tx.enterpriseDealSnapshot.create({
        data: {
          organizationId: input.organizationId,
          dealId: deal.id,
          versionNumber: 1,
          reason: "deal_created",
          snapshot,
          createdBy: actor,
        },
      });

      const createdTimeline = await tx.enterpriseDealTimelineEvent.create({
        data: {
          organizationId: input.organizationId,
          dealId: deal.id,
          eventType: "deal_created",
          occurredAt: now,
          actorUserId: actor,
          summary: `Deal ${dealNumber} created for lender ${lender.code}`,
          payload: {
            dealNumber,
            productFamily: input.productFamily,
            grossStage: input.grossStage,
            opportunityId: input.opportunityId,
            lenderId: input.lenderId,
          },
        },
      });

      return { deal, createdTimeline };
    });

    await emitDealTimelineToEarBestEffort({
      timelineEventId: created.createdTimeline.id,
      dealId: created.deal.id,
      opportunityId: created.deal.opportunityId,
      eventType: created.createdTimeline.eventType,
      summary: created.createdTimeline.summary,
      actorUserId: created.createdTimeline.actorUserId,
      occurredAt: created.createdTimeline.occurredAt,
    });

    return created.deal;
  }

  /** ARB A2 — append-only timeline (no update/delete API). */
  async appendTimelineEvent(input: {
    organizationId: string;
    dealId: string;
    eventType: string;
    summary: string;
    actorUserId?: string | null;
    occurredAt?: Date;
    payload?: Prisma.InputJsonValue;
    opportunityId?: string | null;
  }) {
    const row = await prisma.enterpriseDealTimelineEvent.create({
      data: {
        organizationId: input.organizationId,
        dealId: input.dealId,
        eventType: input.eventType,
        occurredAt: input.occurredAt ?? new Date(),
        actorUserId: input.actorUserId ?? null,
        summary: input.summary,
        payload: input.payload ?? undefined,
      },
    });

    // CO-ORG-003 / CO-C1-EAR-COVERAGE-002 — dual-write Deal Timeline → EAR
    let opportunityId = input.opportunityId?.trim() || null;
    if (!opportunityId) {
      const parent = await prisma.enterpriseDeal.findFirst({
        where: { id: input.dealId, organizationId: input.organizationId },
        select: { opportunityId: true },
      });
      opportunityId = parent?.opportunityId ?? null;
    }
    await emitDealTimelineToEarBestEffort({
      timelineEventId: row.id,
      dealId: input.dealId,
      opportunityId,
      eventType: input.eventType,
      summary: input.summary,
      actorUserId: input.actorUserId ?? null,
      occurredAt: row.occurredAt,
      payload:
        input.payload && typeof input.payload === "object" && !Array.isArray(input.payload)
          ? (input.payload as Record<string, unknown>)
          : null,
    });

    // CO-NOTIFICATION-001 — stage / workflow toast fan-out
    try {
      const isStage =
        input.eventType.includes("stage") || input.eventType.includes("Stage");
      if (isStage) {
        const { enterpriseNotificationService } = await import(
          "@server/services/enterprise-notification/enterprise-notification.service"
        );
        const { eneEventTitle } = await import(
          "@/constants/enterprise-notification-engine"
        );
        const deal = await prisma.enterpriseDeal.findFirst({
          where: { id: input.dealId, organizationId: input.organizationId },
          select: {
            opportunityId: true,
            primaryContactName: true,
            productLabel: true,
          },
        });
        const opp = deal?.opportunityId
          ? await prisma.enterpriseOpportunity.findFirst({
              where: { id: deal.opportunityId },
              select: { sourceWealthPartnerId: true, primaryContactName: true },
            })
          : null;
        const payload =
          input.payload && typeof input.payload === "object" && !Array.isArray(input.payload)
            ? (input.payload as Record<string, unknown>)
            : {};
        const fromStage =
          typeof payload.fromStage === "string"
            ? payload.fromStage
            : typeof payload.previousStage === "string"
              ? payload.previousStage
              : typeof payload.fromGrossStage === "string"
                ? payload.fromGrossStage
                : null;
        const toStage =
          typeof payload.toStage === "string"
            ? payload.toStage
            : typeof payload.newStage === "string"
              ? payload.newStage
              : typeof payload.toGrossStage === "string"
                ? payload.toGrossStage
                : null;
        await enterpriseNotificationService.fanOutBestEffort({
          organizationId: input.organizationId,
          eventType: "DEAL_STAGE_CHANGED",
          sourceEventId: row.id,
          sourceSystem: "deal_timeline",
          title: eneEventTitle("DEAL_STAGE_CHANGED"),
          body: [
            opp?.primaryContactName || deal?.primaryContactName || "Customer",
            deal?.productLabel || "Deal",
          ]
            .filter(Boolean)
            .join(" · "),
          description: input.summary,
          actorUserId: input.actorUserId ?? null,
          opportunityId: deal?.opportunityId ?? null,
          dealId: input.dealId,
          customerName: opp?.primaryContactName || deal?.primaryContactName || null,
          previousValue: fromStage,
          newValue: toStage,
          href: `/deals/${encodeURIComponent(input.dealId)}${
            deal?.opportunityId
              ? `?opportunityId=${encodeURIComponent(deal.opportunityId)}`
              : ""
          }`,
          sourceWealthPartnerId: opp?.sourceWealthPartnerId ?? null,
        });
      }
    } catch {
      /* fail-open */
    }

    return row;
  }

  /** ARB A1 — append historical snapshot (never mutate prior versions). */
  async appendSnapshot(input: {
    organizationId: string;
    dealId: string;
    reason: string;
    snapshot: Prisma.InputJsonValue;
    actorUserId?: string | null;
  }) {
    const latest = await prisma.enterpriseDealSnapshot.findFirst({
      where: { dealId: input.dealId },
      orderBy: { versionNumber: "desc" },
      select: { versionNumber: true },
    });
    const versionNumber = (latest?.versionNumber ?? 0) + 1;

    const [row] = await prisma.$transaction([
      prisma.enterpriseDealSnapshot.create({
        data: {
          organizationId: input.organizationId,
          dealId: input.dealId,
          versionNumber,
          reason: input.reason,
          snapshot: input.snapshot,
          createdBy: input.actorUserId ?? null,
        },
      }),
      prisma.enterpriseDeal.update({
        where: { id: input.dealId },
        data: {
          snapshot: input.snapshot,
          updatedBy: input.actorUserId ?? null,
          versionNumber: { increment: 1 },
          rowVersion: { increment: 1 },
        },
      }),
    ]);

    return row;
  }

  async softDeleteDeal(input: {
    organizationId: string;
    dealId: string;
    actorUserId: string;
    actorName?: string | null;
    reason?: string | null;
  }) {
    const deal = await this.findById(input.organizationId, input.dealId);
    if (!deal) return null;
    if (deal.isDeleted) return deal;

    const now = new Date();
    const label = `${deal.dealNumber}${deal.primaryContactName ? ` · ${deal.primaryContactName}` : ""}`;

    const deleted = await prisma.$transaction(async (tx) => {
      const updated = await tx.enterpriseDeal.update({
        where: { id: deal.id },
        data: {
          isDeleted: true,
          deletedAt: now,
          deletedBy: input.actorUserId,
          deletionReason: input.reason ?? null,
          updatedBy: input.actorUserId,
          rowVersion: { increment: 1 },
        },
      });

      await tx.enterpriseSoftDeleteRecord.upsert({
        where: {
          organizationId_module_entityId: {
            organizationId: input.organizationId,
            module: ENTERPRISE_DEAL_SOFT_DELETE_MODULE,
            entityId: deal.id,
          },
        },
        create: {
          organizationId: input.organizationId,
          module: ENTERPRISE_DEAL_SOFT_DELETE_MODULE,
          entityId: deal.id,
          entityLabel: label,
          ownerName: deal.relationshipManagerName,
          deletedBy: input.actorUserId,
          deletedByName: input.actorName ?? null,
          deletedAt: now,
          deletionReason: input.reason ?? null,
          status: "deleted",
        },
        update: {
          entityLabel: label,
          deletedBy: input.actorUserId,
          deletedByName: input.actorName ?? null,
          deletedAt: now,
          deletionReason: input.reason ?? null,
          status: "deleted",
          restoredAt: null,
          restoredBy: null,
        },
      });

      await tx.enterpriseSoftDeleteAudit.create({
        data: {
          organizationId: input.organizationId,
          module: ENTERPRISE_DEAL_SOFT_DELETE_MODULE,
          entityId: deal.id,
          entityLabel: label,
          action: "soft_deleted",
          actorUserId: input.actorUserId,
          actorName: input.actorName ?? null,
          reason: input.reason ?? null,
          at: now,
        },
      });

      const createdTimeline = await tx.enterpriseDealTimelineEvent.create({
        data: {
          organizationId: input.organizationId,
          dealId: deal.id,
          eventType: "soft_deleted",
          occurredAt: now,
          actorUserId: input.actorUserId,
          summary: `Deal ${deal.dealNumber} soft-deleted`,
          payload: { reason: input.reason ?? null },
        },
      });

      return { updated, createdTimeline };
    });

    await emitDealTimelineToEarBestEffort({
      timelineEventId: deleted.createdTimeline.id,
      dealId: deal.id,
      opportunityId: deal.opportunityId,
      eventType: deleted.createdTimeline.eventType,
      summary: deleted.createdTimeline.summary,
      actorUserId: deleted.createdTimeline.actorUserId,
      occurredAt: deleted.createdTimeline.occurredAt,
    });

    return deleted.updated;
  }

  async listTimeline(organizationId: string, dealId: string, take = 50) {
    return prisma.enterpriseDealTimelineEvent.findMany({
      where: { organizationId, dealId },
      orderBy: { occurredAt: "desc" },
      take,
    });
  }

  /** CO-RADAR-003 — batch timeline load for Radar / DAL hydrate (newest first per deal). */
  async listTimelinesForDeals(
    organizationId: string,
    dealIds: string[],
    takePerDeal = 50,
  ) {
    const ids = [...new Set(dealIds.filter(Boolean))];
    if (ids.length === 0) return [] as Awaited<ReturnType<typeof prisma.enterpriseDealTimelineEvent.findMany>>;
    const rows = await prisma.enterpriseDealTimelineEvent.findMany({
      where: { organizationId, dealId: { in: ids } },
      orderBy: { occurredAt: "desc" },
    });
    // Cap per deal after fetch (keeps query simple; Radar books are small).
    const counts = new Map<string, number>();
    const capped = [];
    for (const row of rows) {
      const n = counts.get(row.dealId) ?? 0;
      if (n >= takePerDeal) continue;
      counts.set(row.dealId, n + 1);
      capped.push(row);
    }
    return capped;
  }

  async listSnapshots(organizationId: string, dealId: string, take = 50) {
    return prisma.enterpriseDealSnapshot.findMany({
      where: { organizationId, dealId },
      orderBy: { versionNumber: "desc" },
      take,
    });
  }

  async requireDeal(organizationId: string, dealId: string, opts?: { includeDeleted?: boolean }) {
    const deal = await this.findById(organizationId, dealId, opts);
    if (!deal) throw new DealNotFoundError();
    return deal;
  }

  async summarizeDealsByLender(organizationId: string) {
    const where: Prisma.EnterpriseDealWhereInput = {
      organizationId,
      isDeleted: false,
      archived: false,
      lenderId: { not: null },
    };
    const [groups, opportunityLinks] = await Promise.all([
      prisma.enterpriseDeal.groupBy({
        by: ["lenderId", "grossStage", "lifecycleStatus"],
        where,
        _count: { _all: true },
      }),
      prisma.enterpriseDeal.findMany({
        where: { ...where, opportunityId: { not: null } },
        select: { lenderId: true, opportunityId: true },
        distinct: ["lenderId", "opportunityId"],
      }),
    ]);
    const result: Record<string, {
      deals: number;
      activeDeals: number;
      opportunities: number;
      stages: Record<string, number>;
    }> = {};
    for (const group of groups) {
      if (!group.lenderId) continue;
      const row = result[group.lenderId] ?? {
        deals: 0,
        activeDeals: 0,
        opportunities: 0,
        stages: {},
      };
      row.deals += group._count._all;
      if (group.lifecycleStatus === "active") row.activeDeals += group._count._all;
      row.stages[group.grossStage] = (row.stages[group.grossStage] ?? 0) + group._count._all;
      result[group.lenderId] = row;
    }
    for (const link of opportunityLinks) {
      if (link.lenderId && result[link.lenderId]) result[link.lenderId].opportunities += 1;
    }
    return result;
  }

  async searchDeals(organizationId: string, query: EnterpriseDealSearchQuery) {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));
    const where: Prisma.EnterpriseDealWhereInput = {
      organizationId,
      isDeleted: query.includeDeleted ? undefined : false,
    };

    if (query.lenderId) where.lenderId = query.lenderId;

    if (query.archived !== undefined) where.archived = query.archived;
    if (query.legacyLoanFileId) where.legacyLoanFileId = query.legacyLoanFileId;
    if (query.productFamily) where.productFamily = query.productFamily;
    if (query.productId) where.productId = query.productId;
    if (query.grossStage) where.grossStage = query.grossStage;
    if (query.subStage) where.subStage = query.subStage;
    if (query.lifecycleStatus) where.lifecycleStatus = query.lifecycleStatus;
    if (query.operationalStatus) where.operationalStatus = query.operationalStatus;
    if (query.priority) where.priority = query.priority;
    if (query.assignedRmUserId) where.relationshipManagerUserId = query.assignedRmUserId;
    if (query.primaryContactId) where.primaryContactId = query.primaryContactId;
    if (query.dateCreatedFrom || query.dateCreatedTo) {
      where.createdAt = {
        ...(query.dateCreatedFrom ? { gte: new Date(query.dateCreatedFrom) } : {}),
        ...(query.dateCreatedTo ? { lte: new Date(query.dateCreatedTo) } : {}),
      };
    }
    if (query.updatedFrom || query.updatedTo) {
      where.updatedAt = {
        ...(query.updatedFrom ? { gte: new Date(query.updatedFrom) } : {}),
        ...(query.updatedTo ? { lte: new Date(query.updatedTo) } : {}),
      };
    }
    const andFilters: Prisma.EnterpriseDealWhereInput[] = [];
    if (query.q?.trim()) {
      const q = query.q.trim();
      andFilters.push({
        OR: [
          { dealNumber: { contains: q, mode: "insensitive" } },
          { fileNumber: { contains: q, mode: "insensitive" } },
          { primaryContactName: { contains: q, mode: "insensitive" } },
          { primaryContactMobile: { contains: q, mode: "insensitive" } },
          { productLabel: { contains: q, mode: "insensitive" } },
          { productCode: { contains: q, mode: "insensitive" } },
          { primaryCounterpartyName: { contains: q, mode: "insensitive" } },
          { relationshipManagerName: { contains: q, mode: "insensitive" } },
        ],
      });
    }
    if ((query.scope === "my" || query.scope === "team") && query.scopeUserId) {
      const visibilityOr = await buildDealVisibilityOrFilters(query.scopeUserId);
      if (visibilityOr.length > 0) {
        andFilters.push({ OR: visibilityOr });
      }
    }
    if (andFilters.length > 0) where.AND = andFilters
    if (query.counterpartyType || query.counterpartyId) {
      where.counterpartyAssignments = {
        some: {
          isDeleted: false,
          ...(query.counterpartyType ? { counterpartyType: query.counterpartyType } : {}),
          ...(query.counterpartyId
            ? { counterpartyRegistryId: query.counterpartyId }
            : {}),
        },
      };
    }

    let orderBy: Prisma.EnterpriseDealOrderByWithRelationInput = { updatedAt: "desc" };
    switch (query.sort) {
      case "updatedAt_asc":
        orderBy = { updatedAt: "asc" };
        break;
      case "createdAt_desc":
        orderBy = { createdAt: "desc" };
        break;
      case "dealNumber_asc":
        orderBy = { dealNumber: "asc" };
        break;
      default:
        orderBy = { updatedAt: "desc" };
    }

    const [total, items] = await Promise.all([
      prisma.enterpriseDeal.count({ where }),
      prisma.enterpriseDeal.findMany({
        where,
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          opportunity: {
            select: {
              opportunityNumber: true,
              relationshipManagerUserId: true,
              relationshipManagerName: true,
              primaryOwnerUserId: true,
              lendingExtension: true,
            },
          },
        },
      }),
    ]);

    return { items, total, page, pageSize, totalPages: Math.ceil(total / pageSize) || 1 };
  }

  async updateDealOptimistic(
    organizationId: string,
    dealId: string,
    rowVersion: number,
    data: Prisma.EnterpriseDealUncheckedUpdateManyInput,
  ) {
    const result = await prisma.enterpriseDeal.updateMany({
      where: { id: dealId, organizationId, rowVersion, isDeleted: false },
      data: {
        ...data,
        rowVersion: { increment: 1 },
      },
    });
    if (result.count === 0) {
      const exists = await this.findById(organizationId, dealId);
      if (!exists) throw new DealNotFoundError();
      throw new DealConflictError();
    }
    return this.requireDeal(organizationId, dealId);
  }

  async archiveDeal(input: {
    organizationId: string;
    dealId: string;
    actorUserId: string;
    reason?: string | null;
  }) {
    const deal = await this.requireDeal(input.organizationId, input.dealId);
    const now = new Date();
    const updated = await this.updateDealOptimistic(
      input.organizationId,
      input.dealId,
      deal.rowVersion,
      {
        archived: true,
        archivedAt: now,
        archivedBy: input.actorUserId,
        lifecycleStatus: "archived",
        updatedBy: input.actorUserId,
      },
    );
    await this.appendTimelineEvent({
      organizationId: input.organizationId,
      dealId: input.dealId,
      eventType: "archived",
      summary: `Deal ${deal.dealNumber} archived`,
      actorUserId: input.actorUserId,
      opportunityId: deal.opportunityId,
      payload: { reason: input.reason ?? null },
    });
    return updated;
  }

  async restoreDeal(input: {
    organizationId: string;
    dealId: string;
    actorUserId: string;
    actorName?: string | null;
    reason?: string | null;
  }) {
    const deal = await this.requireDeal(input.organizationId, input.dealId, {
      includeDeleted: true,
    });
    const now = new Date();
    const wasDeleted = deal.isDeleted;
    const wasArchived = deal.archived;

    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.enterpriseDeal.update({
        where: { id: deal.id },
        data: {
          isDeleted: false,
          deletedAt: null,
          deletedBy: null,
          deletionReason: null,
          archived: false,
          archivedAt: null,
          archivedBy: null,
          lifecycleStatus: deal.lifecycleStatus === "archived" ? "active" : deal.lifecycleStatus,
          updatedBy: input.actorUserId,
          rowVersion: { increment: 1 },
        },
      });

      if (wasDeleted) {
        await tx.enterpriseSoftDeleteRecord.updateMany({
          where: {
            organizationId: input.organizationId,
            module: ENTERPRISE_DEAL_SOFT_DELETE_MODULE,
            entityId: deal.id,
            status: "deleted",
          },
          data: {
            status: "restored",
            restoredAt: now,
            restoredBy: input.actorUserId,
          },
        });
        await tx.enterpriseSoftDeleteAudit.create({
          data: {
            organizationId: input.organizationId,
            module: ENTERPRISE_DEAL_SOFT_DELETE_MODULE,
            entityId: deal.id,
            entityLabel: `${deal.dealNumber}`,
            action: "restored",
            actorUserId: input.actorUserId,
            actorName: input.actorName ?? null,
            reason: input.reason ?? null,
            at: now,
          },
        });
      }

      const createdTimeline = await tx.enterpriseDealTimelineEvent.create({
        data: {
          organizationId: input.organizationId,
          dealId: deal.id,
          eventType: "restored",
          occurredAt: now,
          actorUserId: input.actorUserId,
          summary: `Deal ${deal.dealNumber} restored`,
          payload: {
            reason: input.reason ?? null,
            wasDeleted,
            wasArchived,
          },
        },
      });

      return { row, createdTimeline };
    });

    await emitDealTimelineToEarBestEffort({
      timelineEventId: updated.createdTimeline.id,
      dealId: deal.id,
      opportunityId: deal.opportunityId,
      eventType: updated.createdTimeline.eventType,
      summary: updated.createdTimeline.summary,
      actorUserId: updated.createdTimeline.actorUserId,
      occurredAt: updated.createdTimeline.occurredAt,
    });

    return updated.row;
  }

  async transitionDeal(input: {
    organizationId: string;
    dealId: string;
    rowVersion: number;
    actorUserId: string;
    toGrossStage: string;
    toSubStage?: string | null;
    toLifecycleStatus?: DealLifecycleStatus;
    toOperationalStatus?: DealOperationalStatus;
    reason?: string | null;
  }) {
    const deal = await this.requireDeal(input.organizationId, input.dealId);
    if (deal.rowVersion !== input.rowVersion) throw new DealConflictError();

    const now = new Date();
    const stageChanged = deal.grossStage !== input.toGrossStage;
    const enteringDisbursed =
      stageChanged && input.toGrossStage === "disbursed";
    const updated = await prisma.$transaction(async (tx) => {
      if (input.toLifecycleStatus === "cancelled") {
        await lockDealForAccountingBoundary(tx, {
          organizationId: input.organizationId,
          dealId: input.dealId,
          intent: "cancel",
        });
      }
      const result = await tx.enterpriseDeal.updateMany({
        where: {
          id: input.dealId,
          organizationId: input.organizationId,
          rowVersion: input.rowVersion,
          isDeleted: false,
        },
        data: {
          grossStage: input.toGrossStage,
          subStage: input.toSubStage === undefined ? deal.subStage : input.toSubStage,
          ...(input.toLifecycleStatus ? { lifecycleStatus: input.toLifecycleStatus } : {}),
          ...(input.toOperationalStatus
            ? { operationalStatus: input.toOperationalStatus }
            : {}),
          ...(stageChanged ? { stageEnteredAt: now, daysInStage: 0 } : {}),
          ...(enteringDisbursed && !deal.disbursedAt ? { disbursedAt: now } : {}),
          updatedBy: input.actorUserId,
          rowVersion: { increment: 1 },
        },
      });
      if (result.count === 0) throw new DealConflictError();

      if (enteringDisbursed) {
        const dueAt = new Date(
          now.getTime() +
            POST_DISBURSEMENT_CONFIRMATION_DELAY_HOURS * 60 * 60 * 1000,
        );
        await ensurePendingPostDisbursementSchedule(tx, {
          organizationId: input.organizationId,
          dealId: input.dealId,
          dueAt,
        });
      }

      return tx.enterpriseDeal.findUniqueOrThrow({ where: { id: input.dealId } });
    });

    // CO-ARCH-003 — Tier 2 timeline/snapshot after Tier 1 stage commit (do not block response).
    const { scheduleTier2Work } = await import("@server/lib/schedule-tier2");
    scheduleTier2Work(`deal.transition.timeline:${input.dealId}`, async () => {
      await this.appendTimelineEvent({
        organizationId: input.organizationId,
        dealId: input.dealId,
        eventType: "stage_transition",
        summary: `Stage ${deal.grossStage} → ${input.toGrossStage}`,
        actorUserId: input.actorUserId,
        opportunityId: deal.opportunityId,
        payload: {
          dealId: input.dealId,
          dealNumber: deal.dealNumber,
          opportunityId: deal.opportunityId,
          fromGrossStage: deal.grossStage,
          toGrossStage: input.toGrossStage,
          // Aliases for notification / Activity consumers
          previousStage: deal.grossStage,
          newStage: input.toGrossStage,
          fromStage: deal.grossStage,
          toStage: input.toGrossStage,
          fromSubStage: deal.subStage,
          toSubStage: input.toSubStage ?? null,
          fromLifecycleStatus: deal.lifecycleStatus,
          toLifecycleStatus: input.toLifecycleStatus ?? null,
          reason: input.reason ?? null,
          actorUserId: input.actorUserId,
          occurredAt: now.toISOString(),
        },
      });
      if (stageChanged) {
        await this.appendSnapshot({
          organizationId: input.organizationId,
          dealId: input.dealId,
          reason: "stage_transition",
          snapshot: (updated.snapshot as Prisma.InputJsonValue) ?? {},
          actorUserId: input.actorUserId,
        });
      }
    });

    return updated;
  }

  // --- Counterparties ---

  async listCounterparties(organizationId: string, dealId: string) {
    return prisma.enterpriseDealCounterpartyAssignment.findMany({
      where: { organizationId, dealId, isDeleted: false },
      orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
    });
  }

  async createCounterparty(input: {
    organizationId: string;
    dealId: string;
    counterpartyType: DealCounterpartyType;
    counterpartyRegistryId: string;
    programId?: string | null;
    isPrimary?: boolean;
    pipelineStage?: string | null;
    pipelineSubStage?: string | null;
    applicationRef?: string | null;
    extension?: Prisma.InputJsonValue;
    actorUserId: string;
  }) {
    await this.requireDeal(input.organizationId, input.dealId);

    return prisma.$transaction(async (tx) => {
      if (input.isPrimary) {
        await tx.enterpriseDealCounterpartyAssignment.updateMany({
          where: { dealId: input.dealId, isDeleted: false, isPrimary: true },
          data: { isPrimary: false, updatedBy: input.actorUserId },
        });
      }

      const row = await tx.enterpriseDealCounterpartyAssignment.create({
        data: {
          organizationId: input.organizationId,
          dealId: input.dealId,
          counterpartyType: input.counterpartyType,
          counterpartyRegistryId: input.counterpartyRegistryId,
          programId: input.programId ?? null,
          isPrimary: input.isPrimary ?? false,
          pipelineStage: input.pipelineStage ?? null,
          pipelineSubStage: input.pipelineSubStage ?? null,
          applicationRef: input.applicationRef ?? null,
          extension: input.extension ?? undefined,
          createdBy: input.actorUserId,
          updatedBy: input.actorUserId,
        },
      });

      if (input.isPrimary) {
        await tx.enterpriseDeal.update({
          where: { id: input.dealId },
          data: {
            primaryCounterpartyType: input.counterpartyType,
            primaryCounterpartyId: input.counterpartyRegistryId,
            primaryCounterpartyProgramId: input.programId ?? null,
            updatedBy: input.actorUserId,
            rowVersion: { increment: 1 },
          },
        });
      }

      await tx.enterpriseDealTimelineEvent.create({
        data: {
          organizationId: input.organizationId,
          dealId: input.dealId,
          eventType: "counterparty_assigned",
          occurredAt: new Date(),
          actorUserId: input.actorUserId,
          summary: `Counterparty assigned (${input.counterpartyType})`,
          payload: {
            assignmentId: row.id,
            counterpartyType: input.counterpartyType,
            counterpartyRegistryId: input.counterpartyRegistryId,
            isPrimary: input.isPrimary ?? false,
          },
        },
      });

      return row;
    });
  }

  async updateCounterparty(input: {
    organizationId: string;
    dealId: string;
    assignmentId: string;
    programId?: string | null;
    isPrimary?: boolean;
    pipelineStage?: string | null;
    pipelineSubStage?: string | null;
    applicationRef?: string | null;
    decision?: string | null;
    decisionAt?: Date | null;
    extension?: Prisma.InputJsonValue;
    actorUserId: string;
  }) {
    await this.requireDeal(input.organizationId, input.dealId);
    const existing = await prisma.enterpriseDealCounterpartyAssignment.findFirst({
      where: {
        id: input.assignmentId,
        dealId: input.dealId,
        organizationId: input.organizationId,
        isDeleted: false,
      },
    });
    if (!existing) throw new DealNotFoundError("Counterparty assignment not found");

    return prisma.$transaction(async (tx) => {
      if (input.isPrimary) {
        await tx.enterpriseDealCounterpartyAssignment.updateMany({
          where: {
            dealId: input.dealId,
            isDeleted: false,
            isPrimary: true,
            NOT: { id: input.assignmentId },
          },
          data: { isPrimary: false, updatedBy: input.actorUserId },
        });
      }

      const row = await tx.enterpriseDealCounterpartyAssignment.update({
        where: { id: input.assignmentId },
        data: {
          ...(input.programId !== undefined ? { programId: input.programId } : {}),
          ...(input.isPrimary !== undefined ? { isPrimary: input.isPrimary } : {}),
          ...(input.pipelineStage !== undefined ? { pipelineStage: input.pipelineStage } : {}),
          ...(input.pipelineSubStage !== undefined
            ? { pipelineSubStage: input.pipelineSubStage }
            : {}),
          ...(input.applicationRef !== undefined ? { applicationRef: input.applicationRef } : {}),
          ...(input.decision !== undefined ? { decision: input.decision } : {}),
          ...(input.decisionAt !== undefined ? { decisionAt: input.decisionAt } : {}),
          ...(input.extension !== undefined ? { extension: input.extension } : {}),
          updatedBy: input.actorUserId,
        },
      });

      if (input.isPrimary) {
        await tx.enterpriseDeal.update({
          where: { id: input.dealId },
          data: {
            primaryCounterpartyType: row.counterpartyType,
            primaryCounterpartyId: row.counterpartyRegistryId,
            primaryCounterpartyProgramId: row.programId,
            updatedBy: input.actorUserId,
            rowVersion: { increment: 1 },
          },
        });
      }

      await tx.enterpriseDealTimelineEvent.create({
        data: {
          organizationId: input.organizationId,
          dealId: input.dealId,
          eventType: "counterparty_updated",
          occurredAt: new Date(),
          actorUserId: input.actorUserId,
          summary: `Counterparty assignment updated`,
          payload: { assignmentId: row.id },
        },
      });

      return row;
    });
  }

  async softDeleteCounterparty(input: {
    organizationId: string;
    dealId: string;
    assignmentId: string;
    actorUserId: string;
    reason?: string | null;
  }) {
    await this.requireDeal(input.organizationId, input.dealId);
    const existing = await prisma.enterpriseDealCounterpartyAssignment.findFirst({
      where: {
        id: input.assignmentId,
        dealId: input.dealId,
        organizationId: input.organizationId,
        isDeleted: false,
      },
    });
    if (!existing) throw new DealNotFoundError("Counterparty assignment not found");

    const now = new Date();
    const row = await prisma.enterpriseDealCounterpartyAssignment.update({
      where: { id: input.assignmentId },
      data: {
        isDeleted: true,
        deletedAt: now,
        deletedBy: input.actorUserId,
        deletionReason: input.reason ?? null,
        isPrimary: false,
        updatedBy: input.actorUserId,
      },
    });

    await this.appendTimelineEvent({
      organizationId: input.organizationId,
      dealId: input.dealId,
      eventType: "counterparty_removed",
      summary: `Counterparty assignment removed`,
      actorUserId: input.actorUserId,
      payload: { assignmentId: row.id, reason: input.reason ?? null },
    });

    return row;
  }

  async updateCounterpartyPipeline(input: {
    organizationId: string;
    dealId: string;
    assignmentId: string;
    pipelineStage: string;
    pipelineSubStage?: string | null;
    applicationRef?: string | null;
    decision?: string | null;
    decisionAt?: Date | null;
    actorUserId: string;
  }) {
    return this.updateCounterparty({
      organizationId: input.organizationId,
      dealId: input.dealId,
      assignmentId: input.assignmentId,
      pipelineStage: input.pipelineStage,
      pipelineSubStage: input.pipelineSubStage,
      applicationRef: input.applicationRef,
      decision: input.decision,
      decisionAt: input.decisionAt,
      actorUserId: input.actorUserId,
    });
  }

  // --- Documents ---

  async listDocuments(organizationId: string, dealId: string) {
    return prisma.enterpriseDealDocumentLink.findMany({
      where: { organizationId, dealId, isDeleted: false },
      orderBy: { createdAt: "desc" },
    });
  }

  async createDocumentLink(input: {
    organizationId: string;
    dealId: string;
    documentDefinitionId?: string | null;
    documentTypeId?: string | null;
    participantId?: string | null;
    status?: DealDocumentLinkStatus;
    storageKey?: string | null;
    extension?: Prisma.InputJsonValue;
    actorUserId: string;
  }) {
    await this.requireDeal(input.organizationId, input.dealId);
    const { withOwnedStorageKey } = await import(
      "@server/services/enterprise-transaction-documents/storage-key-lock"
    );
    const row = await withOwnedStorageKey(input.storageKey, (tx) => tx.enterpriseDealDocumentLink.create({
      data: {
        organizationId: input.organizationId,
        dealId: input.dealId,
        documentDefinitionId: input.documentDefinitionId ?? null,
        documentTypeId: input.documentTypeId ?? null,
        participantId: input.participantId ?? null,
        status: input.status ?? "required",
        storageKey: input.storageKey ?? null,
        extension: input.extension ?? undefined,
        createdBy: input.actorUserId,
        updatedBy: input.actorUserId,
      },
    }));
    await this.appendTimelineEvent({
      organizationId: input.organizationId,
      dealId: input.dealId,
      eventType: "document_attached",
      summary: `Document link created (${row.status})`,
      actorUserId: input.actorUserId,
      payload: { documentLinkId: row.id, status: row.status },
    });
    return row;
  }

  async updateDocumentLink(input: {
    organizationId: string;
    dealId: string;
    linkId: string;
    status?: DealDocumentLinkStatus;
    storageKey?: string | null;
    uploadedAt?: Date | null;
    verifiedAt?: Date | null;
    extension?: Prisma.InputJsonValue;
    actorUserId: string;
  }) {
    await this.requireDeal(input.organizationId, input.dealId);
    const existing = await prisma.enterpriseDealDocumentLink.findFirst({
      where: {
        id: input.linkId,
        dealId: input.dealId,
        organizationId: input.organizationId,
        isDeleted: false,
      },
    });
    if (!existing) throw new DealNotFoundError("Document link not found");

    const { withOwnedStorageKey } = await import(
      "@server/services/enterprise-transaction-documents/storage-key-lock"
    );
    const row = await withOwnedStorageKey(input.storageKey, (tx) => tx.enterpriseDealDocumentLink.update({
      where: { id: input.linkId },
      data: {
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.storageKey !== undefined ? { storageKey: input.storageKey } : {}),
        ...(input.uploadedAt !== undefined ? { uploadedAt: input.uploadedAt } : {}),
        ...(input.verifiedAt !== undefined ? { verifiedAt: input.verifiedAt } : {}),
        ...(input.extension !== undefined ? { extension: input.extension } : {}),
        updatedBy: input.actorUserId,
      },
    }));

    await this.appendTimelineEvent({
      organizationId: input.organizationId,
      dealId: input.dealId,
      eventType: "document_status_changed",
      summary: `Document link ${row.id} → ${row.status}`,
      actorUserId: input.actorUserId,
      payload: {
        documentLinkId: row.id,
        fromStatus: existing.status,
        toStatus: row.status,
      },
    });

    return row;
  }

  // --- Tasks ---

  async listTasks(organizationId: string, dealId: string) {
    return prisma.enterpriseDealTask.findMany({
      where: { organizationId, dealId, isDeleted: false },
      orderBy: [{ dueAt: "asc" }, { createdAt: "desc" }],
    });
  }

  async createTask(input: {
    organizationId: string;
    dealId: string;
    title: string;
    status?: string;
    priority?: string | null;
    dueAt?: Date | null;
    assigneeUserId?: string | null;
    slaPolicyId?: string | null;
    payload?: Prisma.InputJsonValue;
    actorUserId: string;
  }) {
    await this.requireDeal(input.organizationId, input.dealId);
    const row = await prisma.enterpriseDealTask.create({
      data: {
        organizationId: input.organizationId,
        dealId: input.dealId,
        title: input.title,
        status: input.status ?? "open",
        priority: input.priority ?? null,
        dueAt: input.dueAt ?? null,
        assigneeUserId: input.assigneeUserId ?? null,
        slaPolicyId: input.slaPolicyId ?? null,
        payload: input.payload ?? undefined,
        createdBy: input.actorUserId,
        updatedBy: input.actorUserId,
      },
    });
    await this.appendTimelineEvent({
      organizationId: input.organizationId,
      dealId: input.dealId,
      eventType: "task_created",
      summary: `Task created: ${row.title}`,
      actorUserId: input.actorUserId,
      payload: { taskId: row.id },
    });
    return row;
  }

  async updateTask(input: {
    organizationId: string;
    dealId: string;
    taskId: string;
    title?: string;
    status?: string;
    priority?: string | null;
    dueAt?: Date | null;
    assigneeUserId?: string | null;
    slaPolicyId?: string | null;
    completedAt?: Date | null;
    payload?: Prisma.InputJsonValue;
    actorUserId: string;
  }) {
    await this.requireDeal(input.organizationId, input.dealId);
    const existing = await prisma.enterpriseDealTask.findFirst({
      where: {
        id: input.taskId,
        dealId: input.dealId,
        organizationId: input.organizationId,
        isDeleted: false,
      },
    });
    if (!existing) throw new DealNotFoundError("Task not found");

    const row = await prisma.enterpriseDealTask.update({
      where: { id: input.taskId },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
        ...(input.dueAt !== undefined ? { dueAt: input.dueAt } : {}),
        ...(input.assigneeUserId !== undefined ? { assigneeUserId: input.assigneeUserId } : {}),
        ...(input.slaPolicyId !== undefined ? { slaPolicyId: input.slaPolicyId } : {}),
        ...(input.completedAt !== undefined ? { completedAt: input.completedAt } : {}),
        ...(input.payload !== undefined ? { payload: input.payload } : {}),
        updatedBy: input.actorUserId,
      },
    });

    await this.appendTimelineEvent({
      organizationId: input.organizationId,
      dealId: input.dealId,
      eventType: "task_updated",
      summary: `Task updated: ${row.title}`,
      actorUserId: input.actorUserId,
      payload: { taskId: row.id, status: row.status },
    });

    return row;
  }

  // --- Activities ---

  async listActivities(organizationId: string, dealId: string) {
    return prisma.enterpriseDealActivity.findMany({
      where: { organizationId, dealId, isDeleted: false },
      orderBy: [{ dueAt: "asc" }, { createdAt: "desc" }],
    });
  }

  async createActivity(input: {
    organizationId: string;
    dealId: string;
    title: string;
    status?: string;
    activityType?: string | null;
    dueAt?: Date | null;
    assigneeUserId?: string | null;
    payload?: Prisma.InputJsonValue;
    actorUserId: string;
  }) {
    await this.requireDeal(input.organizationId, input.dealId);
    const row = await prisma.enterpriseDealActivity.create({
      data: {
        organizationId: input.organizationId,
        dealId: input.dealId,
        title: input.title,
        status: input.status ?? "open",
        activityType: input.activityType ?? null,
        dueAt: input.dueAt ?? null,
        assigneeUserId: input.assigneeUserId ?? null,
        payload: input.payload ?? undefined,
        createdBy: input.actorUserId,
        updatedBy: input.actorUserId,
      },
    });
    await this.appendTimelineEvent({
      organizationId: input.organizationId,
      dealId: input.dealId,
      eventType: "activity_recorded",
      summary: `Activity recorded: ${row.title}`,
      actorUserId: input.actorUserId,
      payload: { activityId: row.id },
    });
    return row;
  }

  async updateActivity(input: {
    organizationId: string;
    dealId: string;
    activityId: string;
    title?: string;
    status?: string;
    activityType?: string | null;
    dueAt?: Date | null;
    assigneeUserId?: string | null;
    completedAt?: Date | null;
    payload?: Prisma.InputJsonValue;
    actorUserId: string;
  }) {
    await this.requireDeal(input.organizationId, input.dealId);
    const existing = await prisma.enterpriseDealActivity.findFirst({
      where: {
        id: input.activityId,
        dealId: input.dealId,
        organizationId: input.organizationId,
        isDeleted: false,
      },
    });
    if (!existing) throw new DealNotFoundError("Activity not found");

    const row = await prisma.enterpriseDealActivity.update({
      where: { id: input.activityId },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.activityType !== undefined ? { activityType: input.activityType } : {}),
        ...(input.dueAt !== undefined ? { dueAt: input.dueAt } : {}),
        ...(input.assigneeUserId !== undefined ? { assigneeUserId: input.assigneeUserId } : {}),
        ...(input.completedAt !== undefined ? { completedAt: input.completedAt } : {}),
        ...(input.payload !== undefined ? { payload: input.payload } : {}),
        updatedBy: input.actorUserId,
      },
    });

    await this.appendTimelineEvent({
      organizationId: input.organizationId,
      dealId: input.dealId,
      eventType: "activity_updated",
      summary: `Activity updated: ${row.title}`,
      actorUserId: input.actorUserId,
      payload: { activityId: row.id, status: row.status },
    });

    return row;
  }
}

export const enterpriseDealRepository = new EnterpriseDealRepository();
