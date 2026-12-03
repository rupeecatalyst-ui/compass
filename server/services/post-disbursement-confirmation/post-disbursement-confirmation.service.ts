import "server-only";

import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@server/lib/prisma";
import { resolvePilotOrganizationId } from "@server/repositories/ecm/organization.repository";
import { lockDealForAccountingBoundary } from "@server/repositories/enterprise-deal/enterprise-deal.repository";
import {
  PDC_LENDER_CONFIRMATION_TASK,
  POST_DISBURSEMENT_CONFIRMATION_STAGE,
  POST_DISBURSEMENT_CONFIRMATION_SUB_STAGES,
  POST_DISBURSEMENT_EVENT_SOURCE,
  postDisbursementAccountingCreatedEventId,
  postDisbursementReceivedEventId,
  postDisbursementSettlementHandoffEventId,
  SETTLEMENT_HANDOFF_SOURCE,
  postDisbursementTaskCreatedEventId,
  postDisbursementTaskIdempotencyKey,
} from "@/constants/post-disbursement-confirmation";
import type { ConfirmPostDisbursementInput } from "@/types/enterprise-accounting-case";
import { decideAccountingAdvantageHandoff, serializeAdvantageCommittedApi } from "@/lib/advantage-committed";
import {
  actorMayInitiateSettlement,
  assessSettlementHandoff,
  decideSettlementCronAction,
} from "@/lib/post-disbursement-confirmation/settlement-handoff";

function money(value: number | null | undefined, field: string) {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (!Number.isFinite(value)) {
    throw Object.assign(new Error(`${field} must be a finite number`), {
      statusCode: 400,
      code: "INVALID_CONFIRMATION_VALUE",
    });
  }
  return new Prisma.Decimal(value);
}

function optionalDate(value: string | null | undefined, field: string) {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw Object.assign(new Error(`${field} must be a valid date`), {
      statusCode: 400,
      code: "INVALID_CONFIRMATION_VALUE",
    });
  }
  return parsed;
}

function json(value: unknown) {
  return value === null ? Prisma.DbNull : (value as Prisma.InputJsonValue);
}

function sameDayDueAt(from: Date): Date {
  const due = new Date(from);
  due.setHours(17, 0, 0, 0);
  return due;
}

function resolveDealOwnerUserId(deal: {
  primaryOwnerUserId: string | null;
  relationshipManagerUserId: string | null;
  createdBy: string | null;
}): string | null {
  return (
    deal.primaryOwnerUserId?.trim() ||
    deal.relationshipManagerUserId?.trim() ||
    deal.createdBy?.trim() ||
    null
  );
}

function accountingCasePayload(
  input: ConfirmPostDisbursementInput,
  deal: {
    snapshot: Prisma.JsonValue | null;
    commercialTerms: Prisma.JsonValue | null;
    lendingExtension: Prisma.JsonValue | null;
    approvedAmount: Prisma.Decimal | null;
    fulfilledAmount: Prisma.Decimal | null;
    disbursedAt: Date | null;
  },
  advantageSnapshot?: ReturnType<typeof serializeAdvantageCommittedApi>,
) {
  const inherited = advantageSnapshot
    ? {
        originatingOpportunityId: advantageSnapshot.advantageCommitmentId
          ? undefined
          : null,
        advantageCommitted: {
          ...advantageSnapshot,
          originatingOpportunityId: (advantageSnapshot as { opportunityId?: string }).opportunityId,
          originalCommitmentId: advantageSnapshot.advantageCommitmentId,
          commitmentVersion: advantageSnapshot.advantageCommitmentVersion,
          capturedAt: new Date().toISOString(),
        },
      }
    : {};
  const upstreamSnapshot =
    input.upstreamSnapshot !== undefined
      ? json({
          ...(typeof input.upstreamSnapshot === "object" && input.upstreamSnapshot
            ? input.upstreamSnapshot
            : {}),
          ...inherited,
        })
      : deal.snapshot || deal.commercialTerms || deal.lendingExtension || advantageSnapshot
        ? ({
            dealSnapshot: deal.snapshot,
            commercialTerms: deal.commercialTerms,
            lendingExtension: deal.lendingExtension,
            ...inherited,
          } as Prisma.InputJsonValue)
        : undefined;
  return {
    upstreamSnapshot,
    finalAmount:
      input.finalAmount !== undefined
        ? money(input.finalAmount, "finalAmount")
        : deal.approvedAmount,
    disbursedAmount:
      input.disbursedAmount !== undefined
        ? money(input.disbursedAmount, "disbursedAmount")
        : deal.fulfilledAmount,
    disbursedDate:
      input.disbursedDate !== undefined
        ? optionalDate(input.disbursedDate, "disbursedDate")
        : deal.disbursedAt,
    roiPercent: money(input.roiPercent, "roiPercent"),
    feesJson: input.fees === undefined ? undefined : json(input.fees),
    commissionPercent: money(input.commissionPercent, "commissionPercent"),
    expectedCommission: money(input.expectedCommission, "expectedCommission"),
    confirmedInvoiceAmount: money(
      input.confirmedInvoiceAmount,
      "confirmedInvoiceAmount",
    ),
    payoutAmount: money(input.payoutAmount, "payoutAmount"),
    tdsAmount: money(input.tdsAmount, "tdsAmount"),
    shortPaymentAmount: money(input.shortPaymentAmount, "shortPaymentAmount"),
    reconciliationJson:
      input.reconciliation === undefined ? undefined : json(input.reconciliation),
  };
}

type Tx = Prisma.TransactionClient;

async function findExistingConfirmationTask(tx: Tx, organizationId: string, dealId: string) {
  const key = postDisbursementTaskIdempotencyKey(dealId);
  const rows = await tx.enterpriseDealTask.findMany({
    where: {
      organizationId,
      dealId,
      isDeleted: false,
    },
    orderBy: { createdAt: "asc" },
  });
  return (
    rows.find((row) => {
      const payload = row.payload as { idempotencyKey?: string; autoRuleId?: string } | null;
      return (
        payload?.idempotencyKey === key ||
        payload?.autoRuleId === PDC_LENDER_CONFIRMATION_TASK.autoRuleId
      );
    }) ?? null
  );
}

async function ensureOwnerConfirmationTask(
  tx: Tx,
  input: {
    organizationId: string;
    deal: {
      id: string;
      dealNumber: string;
      opportunityId: string | null;
      lenderId: string | null;
      legacyLoanFileId: string | null;
      primaryContactId: string | null;
      primaryContactName: string | null;
      primaryOwnerUserId: string | null;
      relationshipManagerUserId: string | null;
      createdBy: string | null;
      fulfilledAmount: Prisma.Decimal | null;
      approvedAmount: Prisma.Decimal | null;
      requestedAmount: Prisma.Decimal | null;
      disbursedAt: Date | null;
      productLabel: string | null;
    };
    lenderName?: string | null;
    scheduleId: string;
    now: Date;
  },
) {
  const existing = await findExistingConfirmationTask(
    tx,
    input.organizationId,
    input.deal.id,
  );
  if (existing) return { task: existing, created: false };

  const ownerUserId = resolveDealOwnerUserId(input.deal);
  const amount =
    input.deal.fulfilledAmount ??
    input.deal.approvedAmount ??
    input.deal.requestedAmount;
  const href = `/deals/${encodeURIComponent(input.deal.id)}`;
  const task = await tx.enterpriseDealTask.create({
    data: {
      organizationId: input.organizationId,
      dealId: input.deal.id,
      title: PDC_LENDER_CONFIRMATION_TASK.title,
      status: "open",
      priority: PDC_LENDER_CONFIRMATION_TASK.priority,
      dueAt: sameDayDueAt(input.now),
      assigneeUserId: ownerUserId,
      payload: {
        idempotencyKey: postDisbursementTaskIdempotencyKey(input.deal.id),
        autoRuleId: PDC_LENDER_CONFIRMATION_TASK.autoRuleId,
        event: "post_disbursement_confirmation_pending",
        requiredAction: PDC_LENDER_CONFIRMATION_TASK.requiredAction,
        customerName: input.deal.primaryContactName,
        contactId: input.deal.primaryContactId,
        opportunityId: input.deal.opportunityId,
        dealId: input.deal.id,
        dealNumber: input.deal.dealNumber,
        legacyLoanFileId: input.deal.legacyLoanFileId,
        lenderId: input.deal.lenderId,
        lenderName: input.lenderName ?? null,
        disbursedAt: input.deal.disbursedAt?.toISOString() ?? null,
        confirmationPendingAt: input.now.toISOString(),
        loanAmount: amount != null ? Number(amount) : null,
        productLabel: input.deal.productLabel,
        ownerUserId,
        workspaceHref: href,
        scheduleId: input.scheduleId,
      },
      createdBy: "system:post-disbursement-cron",
      updatedBy: "system:post-disbursement-cron",
    },
  });

  await tx.enterpriseActivityEvent.upsert({
    where: {
      organizationId_sourceSystem_sourceEventId: {
        organizationId: input.organizationId,
        sourceSystem: POST_DISBURSEMENT_EVENT_SOURCE,
        sourceEventId: postDisbursementTaskCreatedEventId(input.deal.id),
      },
    },
    create: {
      organizationId: input.organizationId,
      eventKind: "task",
      sourceSystem: POST_DISBURSEMENT_EVENT_SOURCE,
      sourceEventId: postDisbursementTaskCreatedEventId(input.deal.id),
      title: "Automatic Task Created — Obtain Lender Disbursement Confirmation",
      summary: `High-priority task assigned to transaction owner for Deal ${input.deal.dealNumber}`,
      payload: {
        taskId: task.id,
        assigneeUserId: ownerUserId,
        autoRuleId: PDC_LENDER_CONFIRMATION_TASK.autoRuleId,
      },
      opportunityId: input.deal.opportunityId,
      dealId: input.deal.id,
      contactId: input.deal.primaryContactId,
      occurredAt: input.now,
    },
    update: {},
  });

  return { task, created: true };
}

async function completeOwnerConfirmationTasks(
  tx: Tx,
  organizationId: string,
  dealId: string,
  actorUserId: string,
  now: Date,
) {
  const existing = await findExistingConfirmationTask(tx, organizationId, dealId);
  if (!existing || existing.status === "completed") return existing;
  return tx.enterpriseDealTask.update({
    where: { id: existing.id },
    data: {
      status: "completed",
      completedAt: now,
      updatedBy: actorUserId,
    },
  });
}

export class PostDisbursementConfirmationService {
  async processDueSchedules(limit = 50) {
    const now = new Date();
    const due = await prisma.enterprisePostDisbursementSchedule.findMany({
      where: { status: "pending", dueAt: { lte: now } },
      orderBy: { dueAt: "asc" },
      take: Math.min(Math.max(limit, 1), 100),
      select: { id: true, organizationId: true, dealId: true },
    });

    const results: Array<{ scheduleId: string; dealId: string; status: string }> = [];
    for (const schedule of due) {
      const claimToken = randomUUID();
      try {
        const result = await prisma.$transaction(async (tx) => {
          const claimed = await tx.enterprisePostDisbursementSchedule.updateMany({
            where: { id: schedule.id, status: "pending", dueAt: { lte: now } },
            data: {
              status: "processing",
              claimToken,
              claimedAt: now,
              attempts: { increment: 1 },
              lastError: null,
            },
          });
          if (claimed.count === 0) return "not_claimed";

          const deal = await tx.enterpriseDeal.findFirst({
            where: {
              id: schedule.dealId,
              organizationId: schedule.organizationId,
              isDeleted: false,
            },
            include: {
              lender: { select: { displayName: true, legalName: true } },
            },
          });
          if (!deal) {
            await tx.enterprisePostDisbursementSchedule.update({
              where: { id: schedule.id },
              data: {
                status: "failed",
                processedAt: now,
                lastError: "Deal not found",
              },
            });
            return "failed";
          }

          const existingCase = await tx.enterpriseAccountingCase.findUnique({
            where: { dealId: deal.id },
            select: { id: true },
          });
          const cronAction = decideSettlementCronAction({
            grossStage: deal.grossStage,
            subStage: deal.subStage,
            lifecycleStatus: deal.lifecycleStatus,
            fulfilledAmount:
              deal.fulfilledAmount != null ? Number(deal.fulfilledAmount) : null,
            approvedAmount:
              deal.approvedAmount != null ? Number(deal.approvedAmount) : null,
            hasAccountingCase: Boolean(existingCase),
          });

          // Confirmation follow-up stays inside Accounting. The timer does not
          // create a case, move a Deal, or reverse WON.
          if (cronAction === "already_in_confirmation") {
            await ensureOwnerConfirmationTask(tx, {
              organizationId: schedule.organizationId,
              deal,
              lenderName: deal.lender?.displayName || deal.lender?.legalName,
              scheduleId: schedule.id,
              now,
            });
          }

          const cronNote =
            cronAction === "skip_partial"
              ? "Partial disbursement — timer left the Deal unchanged"
              : cronAction === "skip_handed_off"
                ? "Settlement already handed off — timer left the Deal unchanged"
                : cronAction === "await_user_handoff"
                  ? "Awaiting Initiate Settlement — three-day delay is not a handoff gate"
                  : cronAction === "already_in_confirmation"
                    ? `Already in ${deal.subStage ?? "post_disbursement_confirmation"}`
                    : `No transition: Deal stage is ${deal.grossStage}`;
          await tx.enterprisePostDisbursementSchedule.update({
            where: { id: schedule.id },
            data: {
              status: "completed",
              processedAt: now,
              lastError: cronNote,
            },
          });
          return "skipped";
        });
        results.push({ scheduleId: schedule.id, dealId: schedule.dealId, status: result });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unknown processing failure";
        await prisma.enterprisePostDisbursementSchedule.updateMany({
          where: { id: schedule.id, claimToken },
          data: { status: "pending", lastError: message, claimToken: null, claimedAt: null },
        });
        results.push({ scheduleId: schedule.id, dealId: schedule.dealId, status: "failed" });
      }
    }
    return {
      claimed: results.filter((item) => item.status !== "not_claimed").length,
      transitioned: results.filter((item) => item.status === "transitioned").length,
      results,
    };
  }

  async initiateSettlement(
    dealId: string,
    input: { rowVersion: number },
    actorUserId: string,
  ) {
    if (!Number.isInteger(input.rowVersion) || input.rowVersion < 1) {
      throw Object.assign(new Error("rowVersion must be a positive integer"), {
        statusCode: 400,
        code: "INVALID_ROW_VERSION",
      });
    }
    const organizationId = await resolvePilotOrganizationId();
    const now = new Date();

    return prisma.$transaction(async (tx) => {
      const deal = await tx.enterpriseDeal.findFirst({
        where: { id: dealId, organizationId, isDeleted: false },
      });
      if (!deal) {
        throw Object.assign(new Error("Deal not found"), {
          statusCode: 404,
          code: "DEAL_NOT_FOUND",
        });
      }
      await lockDealForAccountingBoundary(tx, {
        organizationId,
        dealId: deal.id,
        intent: "accounting",
      });
      if (!actorMayInitiateSettlement(actorUserId)) {
        throw Object.assign(new Error("You are not authorised to initiate settlement for this Deal"), {
          statusCode: 403,
          code: "FORBIDDEN",
        });
      }

      const existingCase = await tx.enterpriseAccountingCase.findUnique({
        where: { dealId: deal.id },
      });
      const facts = {
        grossStage: deal.grossStage,
        subStage: deal.subStage,
        lifecycleStatus: deal.lifecycleStatus,
        fulfilledAmount: deal.fulfilledAmount != null ? Number(deal.fulfilledAmount) : null,
        approvedAmount: deal.approvedAmount != null ? Number(deal.approvedAmount) : null,
        hasAccountingCase: Boolean(existingCase),
      };
      const eligibility = assessSettlementHandoff(facts);
      if (eligibility.alreadyHandedOff && existingCase) {
        return {
          dealId: deal.id,
          grossStage: deal.grossStage,
          subStage: deal.subStage,
          lifecycleStatus: deal.lifecycleStatus,
          rowVersion: deal.rowVersion,
          accountingCaseId: existingCase.id,
          handedOffAt: existingCase.confirmedAt.toISOString(),
          idempotentReplay: true,
        };
      }
      if (!eligibility.eligible) {
        throw Object.assign(new Error(eligibility.message), {
          statusCode: 409,
          code: eligibility.code,
        });
      }

      const stageChanged = deal.grossStage !== POST_DISBURSEMENT_CONFIRMATION_STAGE;
      const accountingCase = await tx.enterpriseAccountingCase.upsert({
        where: { dealId: deal.id },
        create: {
          organizationId,
          dealId: deal.id,
          status: "open",
          upstreamSnapshot: {
            dealSnapshot: deal.snapshot,
            commercialTerms: deal.commercialTerms,
            lendingExtension: deal.lendingExtension,
            settlementHandoff: true,
            lenderConfirmationAssumed: false,
          } as Prisma.InputJsonValue,
          finalAmount: deal.approvedAmount,
          disbursedAmount: deal.fulfilledAmount,
          disbursedDate: deal.disbursedAt,
          commercialMode: "commercial",
          confirmationSource: SETTLEMENT_HANDOFF_SOURCE,
          confirmedBy: actorUserId,
          confirmedAt: now,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        },
        update: {},
      });

      const won = await tx.enterpriseDeal.updateMany({
        where: {
          id: deal.id,
          organizationId,
          rowVersion: input.rowVersion,
          isDeleted: false,
          lifecycleStatus: { not: "won" },
        },
        data: {
          lifecycleStatus: "won",
          grossStage: POST_DISBURSEMENT_CONFIRMATION_STAGE,
          subStage: POST_DISBURSEMENT_CONFIRMATION_SUB_STAGES.pending,
          ...(stageChanged ? { stageEnteredAt: now, daysInStage: 0 } : {}),
          updatedBy: actorUserId,
          rowVersion: { increment: 1 },
        },
      });
      if (won.count === 0) {
        const latest = await tx.enterpriseDeal.findFirst({
          where: { id: deal.id, organizationId, isDeleted: false },
        });
        const latestCase = await tx.enterpriseAccountingCase.findUnique({
          where: { dealId: deal.id },
        });
        if (latest?.lifecycleStatus === "won" && latestCase) {
          return {
            dealId: deal.id,
            grossStage: latest.grossStage,
            subStage: latest.subStage,
            lifecycleStatus: latest.lifecycleStatus,
            rowVersion: latest.rowVersion,
            accountingCaseId: latestCase.id,
            handedOffAt: latestCase.confirmedAt.toISOString(),
            idempotentReplay: true,
          };
        }
        throw Object.assign(new Error("Deal changed; reload and retry"), {
          statusCode: 409,
          code: "DEAL_CONFLICT",
        });
      }

      await tx.enterprisePostDisbursementSchedule.updateMany({
        where: { dealId: deal.id, status: "pending" },
        data: {
          status: "completed",
          processedAt: now,
          lastError: "Initiate Settlement completed before the timer",
        },
      });

      await ensureOwnerConfirmationTask(tx, {
        organizationId,
        deal,
        lenderName: null,
        scheduleId: deal.id,
        now,
      });

      await tx.enterpriseDealTimelineEvent.create({
        data: {
          organizationId,
          dealId: deal.id,
          eventType: "settlement_handoff",
          occurredAt: now,
          actorUserId,
          summary: `Initiate Settlement handed Deal ${deal.dealNumber} to Accounting`,
          payload: {
            accountingCaseId: accountingCase.id,
            lifecycleStatus: "won",
            confirmationSource: SETTLEMENT_HANDOFF_SOURCE,
            lenderConfirmationAssumed: false,
            invoiceGenerated: false,
          },
        },
      });
      await tx.enterpriseActivityEvent.upsert({
        where: {
          organizationId_sourceSystem_sourceEventId: {
            organizationId,
            sourceSystem: POST_DISBURSEMENT_EVENT_SOURCE,
            sourceEventId: postDisbursementSettlementHandoffEventId(deal.id),
          },
        },
        create: {
          organizationId,
          eventKind: "accounting",
          sourceSystem: POST_DISBURSEMENT_EVENT_SOURCE,
          sourceEventId: postDisbursementSettlementHandoffEventId(deal.id),
          title: "Initiate Settlement",
          summary: `Accounting Case ${accountingCase.id} linked for Deal ${deal.dealNumber}. Lender confirmation and invoicing remain outstanding.`,
          payload: {
            accountingCaseId: accountingCase.id,
            actorUserId,
            lifecycleStatus: "won",
          },
          opportunityId: deal.opportunityId,
          dealId: deal.id,
          contactId: deal.primaryContactId,
          actorUserId,
          occurredAt: now,
        },
        update: {},
      });

      return {
        dealId: deal.id,
        grossStage: POST_DISBURSEMENT_CONFIRMATION_STAGE,
        subStage: POST_DISBURSEMENT_CONFIRMATION_SUB_STAGES.pending,
        lifecycleStatus: "won" as const,
        rowVersion: input.rowVersion + 1,
        accountingCaseId: accountingCase.id,
        handedOffAt: accountingCase.confirmedAt.toISOString(),
        idempotentReplay: false,
      };
    });
  }

  async receiveConfirmation(
    dealId: string,
    input: ConfirmPostDisbursementInput,
    actorUserId: string,
  ) {
    if (!Number.isInteger(input.rowVersion) || input.rowVersion < 1) {
      throw Object.assign(new Error("rowVersion must be a positive integer"), {
        statusCode: 400,
        code: "INVALID_ROW_VERSION",
      });
    }
    const organizationId = await resolvePilotOrganizationId();
    const now = new Date();

    return prisma.$transaction(async (tx) => {
      const deal = await tx.enterpriseDeal.findFirst({
        where: { id: dealId, organizationId, isDeleted: false },
      });
      if (!deal) {
        throw Object.assign(new Error("Deal not found"), {
          statusCode: 404,
          code: "DEAL_NOT_FOUND",
        });
      }
      await lockDealForAccountingBoundary(tx, {
        organizationId,
        dealId: deal.id,
        intent: "accounting",
      });

      const opportunity = deal.opportunityId
        ? await tx.enterpriseOpportunity.findFirst({
            where: { id: deal.opportunityId, organizationId, isDeleted: false },
          })
        : null;
      const incomingCommitted =
        input.upstreamSnapshot && typeof input.upstreamSnapshot === "object"
          ? (input.upstreamSnapshot as Record<string, unknown>).advantageCommittedAmount
          : (input as Record<string, unknown>).advantageCommittedAmount;
      const handoff = decideAccountingAdvantageHandoff({
        opportunityProductCode: opportunity?.productCode,
        opportunityProductLabel: opportunity?.productLabel,
        opportunityCommittedAmount: (opportunity as { advantageCommittedAmount?: unknown } | null)
          ?.advantageCommittedAmount,
        incomingAccountingAmount: incomingCommitted,
      });
      if (!handoff.ok) {
        throw Object.assign(new Error(handoff.message), {
          statusCode: 409,
          code: handoff.code,
        });
      }
      const advantageSnapshot = serializeAdvantageCommittedApi(opportunity);

      // Idempotent replay: already received → return existing Accounting Case.
      if (
        deal.grossStage === POST_DISBURSEMENT_CONFIRMATION_STAGE &&
        deal.subStage === POST_DISBURSEMENT_CONFIRMATION_SUB_STAGES.received
      ) {
        const existingCase = await tx.enterpriseAccountingCase.findUnique({
          where: { dealId: deal.id },
        });
        await completeOwnerConfirmationTasks(
          tx,
          organizationId,
          deal.id,
          actorUserId,
          now,
        );
        if (!existingCase) {
          throw Object.assign(
            new Error("Confirmation received but Accounting Case is missing"),
            { statusCode: 409, code: "ACCOUNTING_CASE_MISSING" },
          );
        }
        if (
          existingCase.commercialMode === "commercial" &&
          existingCase.disbursementSnapshotAmount == null
        ) {
          await tx.enterpriseAccountingCase.update({
            where: { id: existingCase.id },
            data: {
              disbursementSnapshotAmount: deal.fulfilledAmount,
              disbursementSnapshotAt: now,
              disbursedAmount: deal.fulfilledAmount,
              updatedBy: actorUserId,
              rowVersion: { increment: 1 },
            },
          });
        }
        return {
          dealId: deal.id,
          grossStage: POST_DISBURSEMENT_CONFIRMATION_STAGE,
          subStage: POST_DISBURSEMENT_CONFIRMATION_SUB_STAGES.received,
          rowVersion: deal.rowVersion,
          accountingCaseId: existingCase.id,
          confirmedAt: existingCase.confirmedAt.toISOString(),
          idempotentReplay: true,
        };
      }

      if (
        deal.grossStage !== POST_DISBURSEMENT_CONFIRMATION_STAGE ||
        deal.subStage !== POST_DISBURSEMENT_CONFIRMATION_SUB_STAGES.pending
      ) {
        throw Object.assign(
          new Error("Deal must be in post-disbursement confirmation pending"),
          { statusCode: 409, code: "CONFIRMATION_NOT_PENDING" },
        );
      }

      const dealUpdate = await tx.enterpriseDeal.updateMany({
        where: {
          id: deal.id,
          organizationId,
          rowVersion: input.rowVersion,
          grossStage: POST_DISBURSEMENT_CONFIRMATION_STAGE,
          subStage: POST_DISBURSEMENT_CONFIRMATION_SUB_STAGES.pending,
        },
        data: {
          subStage: POST_DISBURSEMENT_CONFIRMATION_SUB_STAGES.received,
          updatedBy: actorUserId,
          rowVersion: { increment: 1 },
        },
      });
      if (dealUpdate.count === 0) {
        throw Object.assign(new Error("Deal changed; reload and retry"), {
          statusCode: 409,
          code: "DEAL_CONFLICT",
        });
      }

      const existingCase = await tx.enterpriseAccountingCase.findUnique({
        where: { dealId: deal.id },
      });
      const commercial = !existingCase || existingCase.commercialMode === "commercial";
      const confirmed = accountingCasePayload(input, deal, advantageSnapshot);
      const commercialPayload = { ...confirmed };
      delete commercialPayload.expectedCommission;
      delete commercialPayload.confirmedInvoiceAmount;
      delete commercialPayload.payoutAmount;
      delete commercialPayload.tdsAmount;
      delete commercialPayload.shortPaymentAmount;
      delete commercialPayload.commissionPercent;
      delete commercialPayload.disbursedAmount;
      const snapshotMissing = existingCase?.disbursementSnapshotAmount == null;
      const commercialWrite = {
        ...commercialPayload,
        commercialMode: "commercial" as const,
        finalAmount: deal.approvedAmount,
        disbursedAmount: snapshotMissing ? deal.fulfilledAmount : existingCase?.disbursedAmount,
        ...(snapshotMissing
          ? {
              disbursementSnapshotAmount: deal.fulfilledAmount,
              disbursementSnapshotAt: now,
            }
          : {}),
      };
      const accountingCase = await tx.enterpriseAccountingCase.upsert({
        where: { dealId: deal.id },
        create: {
          organizationId,
          dealId: deal.id,
          status: "commercial_capture",
          ...commercialWrite,
          confirmationSource: "human",
          confirmedBy: actorUserId,
          confirmedAt: now,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        },
        update: commercial
          ? {
              ...commercialWrite,
              status: "commercial_capture",
              confirmationSource: "human",
              confirmedBy: actorUserId,
              confirmedAt: now,
              updatedBy: actorUserId,
              rowVersion: { increment: 1 },
            }
          : {
              ...confirmed,
              status: "commercial_capture",
              confirmationSource: "human",
              confirmedBy: actorUserId,
              confirmedAt: now,
              updatedBy: actorUserId,
              rowVersion: { increment: 1 },
            },
      });

      await completeOwnerConfirmationTasks(
        tx,
        organizationId,
        deal.id,
        actorUserId,
        now,
      );

      const timeline = await tx.enterpriseDealTimelineEvent.create({
        data: {
          organizationId,
          dealId: deal.id,
          eventType: "post_disbursement_confirmation_received",
          occurredAt: now,
          actorUserId,
          summary: `Post-disbursement confirmation received for ${deal.dealNumber}`,
          payload: {
            fromSubStage: POST_DISBURSEMENT_CONFIRMATION_SUB_STAGES.pending,
            toSubStage: POST_DISBURSEMENT_CONFIRMATION_SUB_STAGES.received,
            accountingCaseId: accountingCase.id,
          },
        },
      });
      await tx.enterpriseActivityEvent.upsert({
        where: {
          organizationId_sourceSystem_sourceEventId: {
            organizationId,
            sourceSystem: POST_DISBURSEMENT_EVENT_SOURCE,
            sourceEventId: postDisbursementReceivedEventId(deal.id),
          },
        },
        create: {
          organizationId,
          eventKind: "stage_change",
          sourceSystem: POST_DISBURSEMENT_EVENT_SOURCE,
          sourceEventId: postDisbursementReceivedEventId(deal.id),
          title: "Post-Disbursement Confirmation Received",
          summary: `Lender confirmation recorded for Deal ${deal.dealNumber}`,
          payload: { timelineEventId: timeline.id, accountingCaseId: accountingCase.id },
          opportunityId: deal.opportunityId,
          dealId: deal.id,
          contactId: deal.primaryContactId,
          actorUserId,
          occurredAt: now,
        },
        update: {},
      });
      await tx.enterpriseActivityEvent.upsert({
        where: {
          organizationId_sourceSystem_sourceEventId: {
            organizationId,
            sourceSystem: POST_DISBURSEMENT_EVENT_SOURCE,
            sourceEventId: postDisbursementAccountingCreatedEventId(deal.id),
          },
        },
        create: {
          organizationId,
          eventKind: "accounting",
          sourceSystem: POST_DISBURSEMENT_EVENT_SOURCE,
          sourceEventId: postDisbursementAccountingCreatedEventId(deal.id),
          title: "Accounting Record Created",
          summary: `Accounting Case ${accountingCase.id} activated for Deal ${deal.dealNumber}`,
          payload: { accountingCaseId: accountingCase.id },
          opportunityId: deal.opportunityId,
          dealId: deal.id,
          contactId: deal.primaryContactId,
          actorUserId,
          occurredAt: now,
        },
        update: {},
      });
      return {
        dealId: deal.id,
        grossStage: POST_DISBURSEMENT_CONFIRMATION_STAGE,
        subStage: POST_DISBURSEMENT_CONFIRMATION_SUB_STAGES.received,
        rowVersion: input.rowVersion + 1,
        accountingCaseId: accountingCase.id,
        confirmedAt: now.toISOString(),
        idempotentReplay: false,
      };
    });
  }

  /** Owner Tasks module hydrate — durable Deal tasks for confirmation pending. */
  async listOpenOwnerConfirmationTasks(assigneeUserId: string) {
    const organizationId = await resolvePilotOrganizationId();
    const rows = await prisma.enterpriseDealTask.findMany({
      where: {
        organizationId,
        isDeleted: false,
        status: "open",
        assigneeUserId,
      },
      include: {
        deal: {
          select: {
            id: true,
            dealNumber: true,
            opportunityId: true,
            primaryContactName: true,
            productLabel: true,
            legacyLoanFileId: true,
            lenderId: true,
            lender: { select: { displayName: true, legalName: true } },
          },
        },
      },
      orderBy: { dueAt: "asc" },
      take: 100,
    });
    return rows.filter((row) => {
      const payload = row.payload as { autoRuleId?: string } | null;
      return payload?.autoRuleId === PDC_LENDER_CONFIRMATION_TASK.autoRuleId;
    });
  }
}

export const postDisbursementConfirmationService =
  new PostDisbursementConfirmationService();
