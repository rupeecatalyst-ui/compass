import "server-only";

import { Prisma } from "@prisma/client";
import { prisma } from "@server/lib/prisma";
import { resolvePilotOrganizationId } from "@server/repositories/ecm/organization.repository";
import {
  POST_DISBURSEMENT_CONFIRMATION_STAGE,
  POST_DISBURSEMENT_CONFIRMATION_SUB_STAGES,
} from "@/constants/post-disbursement-confirmation";
import {
  calendarDateToUtcNoon,
  parseIsoDateOnly,
  zonedCalendarDate,
} from "@/lib/enterprise-accounting-invoice/financial-year";
import {
  COMMERCIAL_MODE,
  COMMERCIAL_RECEIVABLE_STATUS,
  COMMERCIAL_SETTLEMENT_STATUS,
  assessCommercialConversion,
  assessRevenueAdjustment,
  assertCanPostSettlement,
  assertSettlementAmount,
  boundsForFinancialYearKey,
  calculateGrossCommercialRevenue,
  calculatePartnerPayoutCommitment,
  commercialSettlementPayloadHash,
  deriveCommercialManagementMetrics,
  deriveCommercialReceivableStatus,
  isCommercialSettlementApprover,
  outstandingAfterPosted,
  resolveIdempotentReplay,
  toPaise,
  type CommercialCaseFact,
  type CommercialManagementMetrics,
  type PostedSettlementFact,
} from "@/lib/enterprise-commercial-accounting";
import { commercialReadAudience, decideCommercialSubmission } from "@/lib/enterprise-commercial-accounting/submission-access";
import { userAdminService } from "@server/services/user-admin.service";

export type CommercialActor = { userId: string; role: string };
export type CommercialMetricsReader = CommercialActor | { scope: "organisation-snapshot" };

type SettlementKind = "revenue" | "partner" | "advantage";

function fail(message: string, code: string, statusCode = 400): never {
  throw Object.assign(new Error(message), { statusCode, code });
}

function assertSettlementWithinOutstanding(outstanding: number, amount: number) {
  try {
    assertCanPostSettlement(outstanding, amount);
  } catch (error) {
    if (error && typeof error === "object" && (error as { code?: string }).code === "OVER_SETTLEMENT") {
      fail(
        error instanceof Error ? error.message : "Settlement exceeds outstanding commercial revenue",
        "OVER_SETTLEMENT",
        409,
      );
    }
    throw error;
  }
}

function asNumber(value: Prisma.Decimal | number | null | undefined): number | null {
  if (value == null) return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

function isoDay(value: Date | null | undefined, timeZone: string): string | null {
  if (!value) return null;
  const calendar = zonedCalendarDate(value, timeZone);
  return `${calendar.year}-${String(calendar.month).padStart(2, "0")}-${String(calendar.day).padStart(2, "0")}`;
}

function settlementDate(value: string): Date {
  const calendar = parseIsoDateOnly(value);
  return calendarDateToUtcNoon(calendar.year, calendar.month, calendar.day);
}

function requireApprover(role: string) {
  if (!isCommercialSettlementApprover(role)) {
    fail("Only Admin or Super Admin can verify, post, reject, or reverse a settlement", "FORBIDDEN", 403);
  }
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

async function reportingCalendar(organizationId: string) {
  const settings = await prisma.organizationWorkspaceSettings.findUnique({
    where: { organizationId },
  });
  return {
    timeZone: settings?.timeZone?.trim() || "Asia/Kolkata",
    financialYearStartMonth: settings?.financialYearStartMonth ?? 4,
  };
}

async function lockCase(tx: Prisma.TransactionClient, organizationId: string, caseId: string) {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "enterprise_accounting_cases"
    WHERE "id" = ${caseId} AND "organization_id" = ${organizationId}
    FOR UPDATE
  `;
  if (!rows.length) fail("Accounting Case not found", "ACCOUNTING_CASE_NOT_FOUND", 404);
}

async function lockOpportunity(
  tx: Prisma.TransactionClient,
  organizationId: string,
  opportunityId: string,
) {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "enterprise_opportunities"
    WHERE "id" = ${opportunityId} AND "organization_id" = ${organizationId}
    FOR UPDATE
  `;
  if (!rows.length) fail("Opportunity not found", "OPPORTUNITY_NOT_FOUND", 404);
}

async function assertDocument(
  tx: Prisma.TransactionClient,
  organizationId: string,
  documentId: string | null | undefined,
  context: { opportunityId?: string | null; dealId?: string | null },
) {
  if (!documentId?.trim()) return null;
  const document = await tx.enterpriseTransactionDocument.findFirst({
    where: { id: documentId.trim(), organizationId, deletedAt: null },
  });
  if (!document) fail("Supporting document was not found in this organisation", "DOCUMENT_NOT_FOUND", 404);
  const sameDeal = context.dealId && document.dealId === context.dealId;
  const sameOpportunity = context.opportunityId && document.opportunityId === context.opportunityId;
  if (!sameDeal && !sameOpportunity) {
    fail("Supporting document belongs to a different transaction", "DOCUMENT_CONTEXT_MISMATCH", 409);
  }
  return document.id;
}

type CaseRow = Prisma.EnterpriseAccountingCaseGetPayload<{
  include: {
    deal: {
      include: { invoiceParty: { select: { id: true; displayName: true } } };
    };
  };
}>;

async function loadCase(
  tx: Prisma.TransactionClient,
  organizationId: string,
  caseId: string,
): Promise<CaseRow> {
  const row = await tx.enterpriseAccountingCase.findFirst({
    where: { id: caseId, organizationId },
    include: { deal: { include: { invoiceParty: { select: { id: true, displayName: true } } } } },
  });
  if (!row || row.deal.isDeleted) fail("Accounting Case not found", "ACCOUNTING_CASE_NOT_FOUND", 404);
  return row;
}

function confirmationReceived(deal: { grossStage: string; subStage: string | null }) {
  return (
    deal.grossStage === POST_DISBURSEMENT_CONFIRMATION_STAGE &&
    deal.subStage === POST_DISBURSEMENT_CONFIRMATION_SUB_STAGES.received
  );
}

function postedAmounts(rows: Array<{ status: string; amount: Prisma.Decimal }>) {
  return rows.filter((row) => row.status === COMMERCIAL_SETTLEMENT_STATUS.posted).map((row) => Number(row.amount));
}

function caseStatus(row: CaseRow, posted: number[]) {
  const gross = row.revenueConfirmedAt && row.commissionPercent != null ? asNumber(row.expectedCommission) : null;
  return deriveCommercialReceivableStatus({
    confirmationReceived: confirmationReceived(row.deal),
    revenueConfirmed: Boolean(row.revenueConfirmedAt) && row.commissionPercent != null && gross != null,
    billingPartyPresent: Boolean(row.deal.invoicePartyId),
    billingCompleted: Boolean(row.billingCompletedAt),
    confirmedGross: gross,
    postedSettlementAmounts: posted,
  });
}

async function siblingGross(
  tx: Prisma.TransactionClient,
  organizationId: string,
  opportunityId: string,
  replace?: { caseId: string; gross: number | null },
) {
  const rows = await tx.enterpriseAccountingCase.findMany({
    where: {
      organizationId,
      commercialMode: COMMERCIAL_MODE,
      revenueConfirmedAt: { not: null },
      deal: { opportunityId, isDeleted: false },
    },
  });
  return rows
    .map((row) => {
      if (replace && row.id === replace.caseId) return replace.gross;
      return row.commissionPercent == null ? null : asNumber(row.expectedCommission);
    })
    .filter((amount): amount is number => amount != null);
}

async function partnerOutstanding(
  tx: Prisma.TransactionClient,
  organizationId: string,
  opportunityId: string,
  replace?: { caseId: string; gross: number | null },
) {
  const opportunity = await tx.enterpriseOpportunity.findFirst({
    where: { id: opportunityId, organizationId, isDeleted: false },
  });
  if (!opportunity) fail("Opportunity not found", "OPPORTUNITY_NOT_FOUND", 404);
  const commitment = calculatePartnerPayoutCommitment(
    await siblingGross(tx, organizationId, opportunityId, replace),
    opportunity.commercialRevenueSharePercent,
  );
  const posted = await tx.enterprisePartnerPayoutSettlement.findMany({
    where: { organizationId, opportunityId, status: COMMERCIAL_SETTLEMENT_STATUS.posted },
  });
  const postedTotal = posted.map((row) => Number(row.amount));
  return {
    opportunity,
    commitment,
    posted: postedTotal,
    outstanding: commitment == null ? null : outstandingAfterPosted(commitment, postedTotal),
  };
}

type SettlementStore = Pick<
  Prisma.TransactionClient,
  | "enterpriseCommercialRevenueSettlement"
  | "enterprisePartnerPayoutSettlement"
  | "enterpriseAdvantageSettlement"
>;

function findObligation(
  db: SettlementStore,
  kind: "partner" | "advantage",
  id: string,
  organizationId: string,
) {
  if (kind === "partner") {
    return db.enterprisePartnerPayoutSettlement.findFirst({ where: { id, organizationId } });
  }
  return db.enterpriseAdvantageSettlement.findFirst({ where: { id, organizationId } });
}

function findByIdempotency(
  db: SettlementStore,
  kind: SettlementKind,
  organizationId: string,
  idempotencyKey: string,
) {
  const where = { organizationId_idempotencyKey: { organizationId, idempotencyKey } };
  if (kind === "revenue") return db.enterpriseCommercialRevenueSettlement.findUnique({ where });
  if (kind === "partner") return db.enterprisePartnerPayoutSettlement.findUnique({ where });
  return db.enterpriseAdvantageSettlement.findUnique({ where });
}

async function participantUserIds(
  tx: Prisma.TransactionClient,
  organizationId: string,
  scope: { dealId?: string; opportunityId?: string },
) {
  const dealIds = new Set<string>();
  const ids: string[] = [];
  if (scope.dealId) dealIds.add(scope.dealId);
  if (scope.opportunityId) {
    const opportunity = await tx.enterpriseOpportunity.findFirst({
      where: { id: scope.opportunityId, organizationId, isDeleted: false },
      select: { primaryOwnerUserId: true, relationshipManagerUserId: true },
    });
    ids.push(opportunity?.primaryOwnerUserId ?? "", opportunity?.relationshipManagerUserId ?? "");
    const deals = await tx.enterpriseDeal.findMany({
      where: { organizationId, opportunityId: scope.opportunityId, isDeleted: false },
      select: { id: true, primaryOwnerUserId: true, relationshipManagerUserId: true },
    });
    for (const deal of deals) {
      dealIds.add(deal.id);
      ids.push(deal.primaryOwnerUserId ?? "", deal.relationshipManagerUserId ?? "");
    }
  }
  if (scope.dealId) {
    const deal = await tx.enterpriseDeal.findFirst({
      where: { id: scope.dealId, organizationId, isDeleted: false },
      select: { opportunityId: true, primaryOwnerUserId: true, relationshipManagerUserId: true },
    });
    ids.push(deal?.primaryOwnerUserId ?? "", deal?.relationshipManagerUserId ?? "");
    if (deal?.opportunityId) {
      const opportunity = await tx.enterpriseOpportunity.findFirst({
        where: { id: deal.opportunityId, organizationId, isDeleted: false },
        select: { primaryOwnerUserId: true, relationshipManagerUserId: true },
      });
      ids.push(opportunity?.primaryOwnerUserId ?? "", opportunity?.relationshipManagerUserId ?? "");
    }
  }
  if (dealIds.size) {
    const assignments = await tx.enterpriseDealAssignment.findMany({
      where: {
        organizationId,
        dealId: { in: [...dealIds] },
        isDeleted: false,
        OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: new Date() } }],
      },
      select: { userId: true },
    });
    ids.push(...assignments.map((row) => row.userId));
  }
  return ids;
}

async function supervisesParticipant(actorUserId: string, participantUserIds: string[]) {
  const actor = actorUserId.trim();
  let frontier = [...new Set(participantUserIds.map((id) => id.trim()).filter(Boolean))];
  for (let depth = 0; depth < 8 && frontier.length; depth += 1) {
    const rows = await prisma.user.findMany({
      where: { id: { in: frontier }, isActive: true },
      select: { reportingManagerId: true },
    });
    const managers = rows.map((row) => row.reportingManagerId ?? "").filter(Boolean);
    if (managers.includes(actor)) return true;
    frontier = [...new Set(managers)];
  }
  return false;
}

async function assertCommitmentCoversPosted(
  tx: Prisma.TransactionClient,
  organizationId: string,
  kind: "partner" | "advantage",
  opportunityId: string,
  nextPartnerPercent: number | null,
  nextAdvantageAmount: number | null,
) {
  if (kind === "partner") {
    const position = await partnerOutstanding(tx, organizationId, opportunityId);
    const posted = position.posted.reduce((sum, amount) => sum + toPaise(amount), 0);
    if (posted <= 0) return;
    const gross = await siblingGross(tx, organizationId, opportunityId);
    const commitment = calculatePartnerPayoutCommitment(gross, nextPartnerPercent);
    if (commitment == null || toPaise(commitment) < posted) {
      fail("The partner share would fall below partner settlements already posted", "PARTNER_COMMITMENT_BELOW_POSTED", 409);
    }
    return;
  }
  const postedRows = await tx.enterpriseAdvantageSettlement.findMany({
    where: { organizationId, opportunityId, status: COMMERCIAL_SETTLEMENT_STATUS.posted },
  });
  const posted = postedRows.reduce((sum, row) => sum + toPaise(Number(row.amount)), 0);
  if (posted <= 0) return;
  if (nextAdvantageAmount == null || toPaise(nextAdvantageAmount) < posted) {
    fail("The Advantage commitment would fall below Advantage settlements already posted", "ADVANTAGE_COMMITMENT_BELOW_POSTED", 409);
  }
}

export class EnterpriseCommercialAccountingService {
  private async organizationId() {
    return resolvePilotOrganizationId();
  }

  private async allowedUserIds(reader: CommercialMetricsReader): Promise<Set<string> | "organisation"> {
    if ("scope" in reader) return "organisation";
    const audience = commercialReadAudience(reader.role);
    if (audience === "denied") {
      fail("Commercial metrics are restricted for this role", "COMMERCIAL_METRICS_RESTRICTED", 403);
    }
    if (audience === "organisation") return "organisation";
    if (audience === "own") return new Set([reader.userId]);
    const downline = await userAdminService.resolveDownlineUserIds(reader.userId);
    return new Set(downline.length ? downline : [reader.userId]);
  }

  private async narrowOwners(requested: string[], allowed: Set<string> | "organisation") {
    const unique = [...new Set(requested.map((id) => id.trim()).filter(Boolean))];
    if (!unique.length) return null;
    for (const id of unique) {
      const organisation = await prisma.organization.findUnique({ where: { id }, select: { id: true } });
      if (organisation) fail("An organisation id cannot select an employee", "CROSS_ORGANIZATION", 403);
      const user = await prisma.user.findUnique({ where: { id }, select: { id: true } });
      if (!user) fail("That employee was not found", "OWNER_NOT_FOUND", 404);
      if (allowed !== "organisation" && !allowed.has(id)) {
        fail("That employee is outside your reporting scope", "OWNER_SCOPE_DENIED", 403);
      }
    }
    return new Set(unique);
  }

  private async participantMap(organizationId: string) {
    const cases = await prisma.enterpriseAccountingCase.findMany({
      where: { organizationId, deal: { isDeleted: false } },
      select: {
        id: true,
        deal: {
          select: {
            id: true,
            primaryOwnerUserId: true,
            relationshipManagerUserId: true,
            opportunity: { select: { primaryOwnerUserId: true, relationshipManagerUserId: true } },
          },
        },
      },
    });
    const dealIds = cases.map((row) => row.deal.id);
    const assignments = dealIds.length
      ? await prisma.enterpriseDealAssignment.findMany({
          where: {
            organizationId,
            dealId: { in: dealIds },
            isDeleted: false,
            OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: new Date() } }],
          },
          select: { dealId: true, userId: true },
        })
      : [];
    const assigned = new Map<string, string[]>();
    for (const row of assignments) {
      const list = assigned.get(row.dealId) ?? [];
      list.push(row.userId);
      assigned.set(row.dealId, list);
    }
    const map = new Map<string, string[]>();
    for (const row of cases) {
      map.set(
        row.id,
        [
          row.deal.primaryOwnerUserId,
          row.deal.relationshipManagerUserId,
          row.deal.opportunity?.primaryOwnerUserId,
          row.deal.opportunity?.relationshipManagerUserId,
          ...(assigned.get(row.deal.id) ?? []),
        ].filter((id): id is string => Boolean(id)),
      );
    }
    return map;
  }

  private visibleCase(
    caseId: string,
    participants: Map<string, string[]>,
    allowed: Set<string> | "organisation",
  ) {
    if (allowed === "organisation") return true;
    return (participants.get(caseId) ?? []).some((id) => allowed.has(id));
  }

  async metrics(
    query: { financialYear?: string | null; ownerUserIds?: string[] | null; product?: string | null; lender?: string | null },
    reader: CommercialMetricsReader,
  ) {
    const organizationId = await this.organizationId();
    const calendar = await reportingCalendar(organizationId);
    const period = query.financialYear
      ? boundsForFinancialYearKey(query.financialYear, calendar.financialYearStartMonth)
      : null;
    const asOf = isoDay(new Date(), calendar.timeZone) ?? "";
    const allowed = await this.allowedUserIds(reader);
    const owners = await this.narrowOwners(query.ownerUserIds ?? [], allowed);
    const participants = allowed === "organisation" && !owners ? null : await this.participantMap(organizationId);
    const assembled = await this.assemble(organizationId, calendar.timeZone);
    const caseFilter = (row: CommercialCaseFact) => {
      if (participants && !this.visibleCase(row.id, participants, allowed)) return false;
      if (owners && !owners.has(row.ownerUserId ?? "")) return false;
      if (query.product && row.productLabel !== query.product) return false;
      if (query.lender && row.lenderName !== query.lender) return false;
      return true;
    };
    const derive = (from: string | null, to: string | null): CommercialManagementMetrics =>
      deriveCommercialManagementMetrics({
        ...assembled,
        periodFrom: from,
        periodTo: to,
        asOf,
        caseFilter,
      });
    return {
      timeZone: calendar.timeZone,
      financialYearStartMonth: calendar.financialYearStartMonth,
      asOf,
      period: derive(period?.from ?? null, period?.to ?? null),
      organisation: derive(null, null),
      revenueOwnerIsDealOwner: true,
    };
  }

  async obligations(reader: CommercialMetricsReader) {
    const organizationId = await this.organizationId();
    const calendar = await reportingCalendar(organizationId);
    const allowed = await this.allowedUserIds(reader);
    const participants = await this.participantMap(organizationId);
    const assembled = await this.assemble(organizationId, calendar.timeZone);
    const asOf = isoDay(new Date(), calendar.timeZone) ?? "";
    const [partnerSubmitted, advantageSubmitted] = await Promise.all([
      prisma.enterprisePartnerPayoutSettlement.findMany({
        where: { organizationId, status: COMMERCIAL_SETTLEMENT_STATUS.submitted },
        select: { id: true, opportunityId: true, amount: true, status: true },
      }),
      prisma.enterpriseAdvantageSettlement.findMany({
        where: { organizationId, status: COMMERCIAL_SETTLEMENT_STATUS.submitted },
        select: { id: true, opportunityId: true, amount: true, status: true },
      }),
    ]);
    const visibleIds = new Set(
      assembled.cases.filter((row) => this.visibleCase(row.id, participants, allowed)).map((row) => row.id),
    );
    const ids = [
      ...new Set(
        assembled.cases
          .filter((row) => visibleIds.has(row.id))
          .map((row) => row.opportunityId)
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    return {
      items: ids.map((opportunityId) => {
        const metrics = deriveCommercialManagementMetrics({
          ...assembled,
          periodFrom: null,
          periodTo: null,
          asOf,
          caseFilter: (row) => row.opportunityId === opportunityId && visibleIds.has(row.id),
        });
        return {
          opportunityId,
          ...metrics,
          submittedPartnerSettlements: partnerSubmitted.filter((row) => row.opportunityId === opportunityId),
          submittedAdvantageSettlements: advantageSubmitted.filter((row) => row.opportunityId === opportunityId),
        };
      }),
    };
  }

  async registry(
    query: { q?: string | null; financialYear?: string | null; ownerUserIds?: string[] | null; product?: string | null; lender?: string | null; status?: string | null; closure?: string | null },
    reader: CommercialMetricsReader,
  ) {
    const organizationId = await this.organizationId();
    const allowed = await this.allowedUserIds(reader);
    const owners = await this.narrowOwners(query.ownerUserIds ?? [], allowed);
    const participants = await this.participantMap(organizationId);
    const calendar = await reportingCalendar(organizationId);
    const period = query.financialYear
      ? boundsForFinancialYearKey(query.financialYear, calendar.financialYearStartMonth)
      : null;
    const rows = await this.revenueRows(organizationId, calendar.timeZone);
    const q = query.q?.trim().toLowerCase() ?? "";
    const filtered = rows.filter((row) => {
      if (q) {
        const haystack = [row.customerName, row.dealNumber, row.product, row.lender, row.ownerName]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      if (!this.visibleCase(row.id, participants, allowed)) return false;
      if (owners && !owners.has(row.ownerUserId ?? "")) return false;
      if (query.product && row.product !== query.product) return false;
      if (query.lender && row.lender !== query.lender) return false;
      if (query.status && row.status !== query.status) return false;
      if (query.closure === "outstanding" && row.status === "Closed") return false;
      if (query.closure === "closed" && row.status !== "Closed") return false;
      if (period && row.disbursementDate) {
        if (row.disbursementDate < period.from || row.disbursementDate > period.to) return false;
      }
      return true;
    });
    return { items: filtered, total: filtered.length };
  }

  async caseDetail(caseId: string, reader: CommercialMetricsReader) {
    const organizationId = await this.organizationId();
    const calendar = await reportingCalendar(organizationId);
    const allowed = await this.allowedUserIds(reader);
    const participants = await this.participantMap(organizationId);
    if (!this.visibleCase(caseId, participants, allowed)) {
      fail("Accounting case was not found", "CASE_NOT_FOUND", 404);
    }
    return prisma.$transaction(async (tx) => {
      await lockCase(tx, organizationId, caseId);
      return this.presentCase(tx, organizationId, caseId, calendar.timeZone);
    });
  }

  async confirmRevenue(
    caseId: string,
    input: { commissionPercent: number; invoicePartyId?: string | null; echoedGross?: number | null },
    actor: CommercialActor,
  ) {
    if (input.echoedGross != null) {
      fail("Gross commercial revenue is calculated. Do not enter it.", "REVENUE_IS_CALCULATED", 400);
    }
    const organizationId = await this.organizationId();
    return prisma.$transaction(async (tx) => {
      await lockCase(tx, organizationId, caseId);
      const row = await loadCase(tx, organizationId, caseId);
      await this.assertCanSubmit(tx, organizationId, actor, { dealId: row.dealId });
      if (row.commercialMode !== COMMERCIAL_MODE) {
        fail("Invoice-mode cases keep the historical revenue writer", "INVOICE_MODE_CASE", 409);
      }
      if (!confirmationReceived(row.deal)) {
        fail("Lender confirmation has not been received", "CONFIRMATION_PENDING", 409);
      }
      const snapshot = asNumber(row.disbursementSnapshotAmount);
      if (snapshot == null) fail("Disbursement snapshot has not been frozen", "SNAPSHOT_REQUIRED", 409);
      const gross = calculateGrossCommercialRevenue(snapshot, input.commissionPercent);
      const posted = await tx.enterpriseCommercialRevenueSettlement.findMany({
        where: { organizationId, accountingCaseId: caseId, status: COMMERCIAL_SETTLEMENT_STATUS.posted },
      });
      if (row.revenueConfirmedAt && posted.length && !isCommercialSettlementApprover(actor.role)) {
        fail("Only Admin or Super Admin can change confirmed revenue after a settlement is posted", "FORBIDDEN", 403);
      }
      if (row.deal.opportunityId) {
        await lockOpportunity(tx, organizationId, row.deal.opportunityId);
        const before = await partnerOutstanding(tx, organizationId, row.deal.opportunityId);
        const after = await partnerOutstanding(tx, organizationId, row.deal.opportunityId, {
          caseId,
          gross,
        });
        const decision = assessRevenueAdjustment({
          previousGross: asNumber(row.expectedCommission) ?? gross,
          revisedGross: gross,
          postedRevenue: posted.reduce((sum, item) => sum + Number(item.amount), 0),
          previousPartnerCommitment: before.commitment,
          revisedPartnerCommitment: after.commitment,
          postedPartner: after.posted.reduce((sum, amount) => sum + amount, 0),
        });
        if (!decision.allowed) fail("Confirmed revenue cannot fall below posted settlements", decision.code, 409);
      } else if (posted.reduce((sum, item) => sum + Number(item.amount), 0) > gross) {
        fail("Confirmed revenue cannot fall below posted settlements", "ADJUSTMENT_BELOW_POSTED_REVENUE", 409);
      }
      if (input.invoicePartyId) {
        const party = await tx.enterpriseInvoiceParty.findFirst({
          where: { id: input.invoicePartyId, organizationId, isDeleted: false, enabled: true },
        });
        if (!party) fail("Billing party was not found", "BILLING_PARTY_NOT_FOUND", 404);
        await tx.enterpriseDeal.updateMany({
          where: { id: row.dealId, organizationId },
          data: { invoicePartyId: party.id, updatedBy: actor.userId, rowVersion: { increment: 1 } },
        });
      }
      await tx.enterpriseAccountingCase.update({
        where: { id: row.id },
        data: {
          commissionPercent: new Prisma.Decimal(input.commissionPercent),
          expectedCommission: new Prisma.Decimal(gross.toFixed(2)),
          revenueConfirmedAt: new Date(),
          revenueConfirmedBy: actor.userId,
          updatedBy: actor.userId,
          rowVersion: { increment: 1 },
        },
      });
      return this.presentCase(tx, organizationId, caseId, "Asia/Kolkata");
    });
  }

  async completeBilling(
    caseId: string,
    input: { externalBillingReference?: string | null },
    actor: CommercialActor,
  ) {
    const organizationId = await this.organizationId();
    return prisma.$transaction(async (tx) => {
      await lockCase(tx, organizationId, caseId);
      const row = await loadCase(tx, organizationId, caseId);
      await this.assertCanSubmit(tx, organizationId, actor, { dealId: row.dealId });
      if (row.commercialMode !== COMMERCIAL_MODE) fail("Invoice-mode cases are not billed on this path", "INVOICE_MODE_CASE", 409);
      if (!row.revenueConfirmedAt || row.commissionPercent == null) {
        fail("Confirm the commission percentage before marking billing complete", "REVENUE_UNCONFIRMED", 409);
      }
      if (!row.deal.invoicePartyId) fail("Select a billing party before marking billing complete", "BILLING_PARTY_REQUIRED", 409);
      await tx.enterpriseAccountingCase.update({
        where: { id: row.id },
        data: {
          billingCompletedAt: new Date(),
          billingCompletedBy: actor.userId,
          externalBillingReference: input.externalBillingReference?.trim() || null,
          updatedBy: actor.userId,
          rowVersion: { increment: 1 },
        },
      });
      return this.presentCase(tx, organizationId, caseId, "Asia/Kolkata");
    });
  }

  async submitRevenueSettlement(
    caseId: string,
    input: { amount: number; settlementDate: string; idempotencyKey: string; externalReference?: string | null; remarks?: string | null; supportingDocumentId?: string | null },
    actor: CommercialActor,
  ) {
    const organizationId = await this.organizationId();
    const amount = assertSettlementAmount(input.amount);
    const hash = commercialSettlementPayloadHash([
      caseId,
      amount.toFixed(2),
      input.settlementDate,
      input.externalReference ?? "",
      input.remarks ?? "",
    ]);
    return prisma.$transaction(async (tx) => {
      await lockCase(tx, organizationId, caseId);
      const row = await loadCase(tx, organizationId, caseId);
      await this.assertCanSubmit(tx, organizationId, actor, { dealId: row.dealId });
      await this.assertRevenueSettlementReady(tx, organizationId, row, amount);
      const documentId = await assertDocument(tx, organizationId, input.supportingDocumentId, {
        dealId: row.dealId,
        opportunityId: row.deal.opportunityId,
      });
      const saved = await this.insertSettlement(tx, "revenue", {
        organizationId,
        parentId: caseId,
        amount,
        settlementDate: settlementDate(input.settlementDate),
        externalReference: input.externalReference?.trim() || null,
        remarks: input.remarks?.trim() || null,
        supportingDocumentId: documentId,
        idempotencyKey: input.idempotencyKey.trim(),
        payloadHash: hash,
        actorUserId: actor.userId,
      });
      return { settlement: saved.row, replay: saved.replay };
    });
  }

  async postRevenueSettlement(settlementId: string, actor: CommercialActor) {
    requireApprover(actor.role);
    const organizationId = await this.organizationId();
    return prisma.$transaction(async (tx) => {
      const existing = await tx.enterpriseCommercialRevenueSettlement.findFirst({
        where: { id: settlementId, organizationId },
      });
      if (!existing) fail("Settlement not found", "SETTLEMENT_NOT_FOUND", 404);
      await lockCase(tx, organizationId, existing.accountingCaseId);
      const row = await loadCase(tx, organizationId, existing.accountingCaseId);
      if (existing.status === COMMERCIAL_SETTLEMENT_STATUS.posted) return { settlement: existing, replay: true };
      if (existing.status !== COMMERCIAL_SETTLEMENT_STATUS.submitted) {
        fail("Only a submitted settlement can be posted", "SETTLEMENT_NOT_SUBMITTED", 409);
      }
      await this.assertRevenueSettlementReady(tx, organizationId, row, Number(existing.amount));
      const updated = await tx.enterpriseCommercialRevenueSettlement.update({
        where: { id: existing.id },
        data: {
          status: COMMERCIAL_SETTLEMENT_STATUS.posted,
          postedBy: actor.userId,
          postedAt: new Date(),
          updatedBy: actor.userId,
          rowVersion: { increment: 1 },
        },
      });
      return { settlement: updated, replay: false };
    });
  }

  async rejectRevenueSettlement(settlementId: string, reason: string, actor: CommercialActor) {
    return this.decideRevenue(settlementId, "rejected", reason, actor);
  }

  async voidRevenueSettlement(settlementId: string, reason: string, actor: CommercialActor) {
    return this.decideRevenue(settlementId, "voided", reason, actor);
  }

  async submitPartnerSettlement(
    opportunityId: string,
    input: { amount: number; settlementDate: string; idempotencyKey: string; externalReference?: string | null; remarks?: string | null; supportingDocumentId?: string | null },
    actor: CommercialActor,
  ) {
    return this.submitObligation("partner", opportunityId, input, actor);
  }

  async postPartnerSettlement(settlementId: string, actor: CommercialActor) {
    return this.postObligation("partner", settlementId, actor);
  }

  async rejectPartnerSettlement(settlementId: string, reason: string, actor: CommercialActor) {
    return this.decideObligation("partner", settlementId, "rejected", reason, actor);
  }

  async voidPartnerSettlement(settlementId: string, reason: string, actor: CommercialActor) {
    return this.decideObligation("partner", settlementId, "voided", reason, actor);
  }

  async submitAdvantageSettlement(
    opportunityId: string,
    input: { amount: number; settlementDate: string; idempotencyKey: string; externalReference?: string | null; remarks?: string | null; supportingDocumentId?: string | null },
    actor: CommercialActor,
  ) {
    return this.submitObligation("advantage", opportunityId, input, actor);
  }

  async postAdvantageSettlement(settlementId: string, actor: CommercialActor) {
    return this.postObligation("advantage", settlementId, actor);
  }

  async rejectAdvantageSettlement(settlementId: string, reason: string, actor: CommercialActor) {
    return this.decideObligation("advantage", settlementId, "rejected", reason, actor);
  }

  async voidAdvantageSettlement(settlementId: string, reason: string, actor: CommercialActor) {
    return this.decideObligation("advantage", settlementId, "voided", reason, actor);
  }

  async adjustRevenue(
    caseId: string,
    input: { revisedDisbursementAmount?: number | null; revisedCommissionPercent?: number | null; reason: string },
    actor: CommercialActor,
  ) {
    if (!input.reason?.trim()) fail("An adjustment reason is required", "ADJUSTMENT_REASON_REQUIRED", 400);
    if (input.revisedDisbursementAmount == null && input.revisedCommissionPercent == null) {
      fail("Provide a revised disbursement snapshot or commission percentage", "ADJUSTMENT_EMPTY", 400);
    }
    const organizationId = await this.organizationId();
    return prisma.$transaction(async (tx) => {
      await lockCase(tx, organizationId, caseId);
      const row = await loadCase(tx, organizationId, caseId);
      if (row.commercialMode !== COMMERCIAL_MODE) fail("Invoice-mode revenue is not adjusted on this path", "INVOICE_MODE_CASE", 409);
      const snapshot = asNumber(row.disbursementSnapshotAmount);
      if (snapshot == null || !row.revenueConfirmedAt || row.commissionPercent == null) {
        fail("Confirm revenue before adjusting it", "REVENUE_UNCONFIRMED", 409);
      }
      const posted = await tx.enterpriseCommercialRevenueSettlement.findMany({
        where: { organizationId, accountingCaseId: caseId, status: COMMERCIAL_SETTLEMENT_STATUS.posted },
      });
      if (posted.length && !isCommercialSettlementApprover(actor.role)) {
        fail("Only Admin or Super Admin can adjust revenue after a settlement is posted", "FORBIDDEN", 403);
      }
      const nextSnapshot = input.revisedDisbursementAmount == null ? snapshot : input.revisedDisbursementAmount;
      const nextPercent = input.revisedCommissionPercent == null ? Number(row.commissionPercent) : input.revisedCommissionPercent;
      if (nextSnapshot < 0 || nextPercent < 0) fail("Revised values cannot be negative", "ADJUSTMENT_INVALID", 400);
      const previousGross = asNumber(row.expectedCommission) ?? 0;
      const revisedGross = calculateGrossCommercialRevenue(nextSnapshot, nextPercent);
      const opportunityId = row.deal.opportunityId;
      let previousPartner: number | null = null;
      let revisedPartner: number | null = null;
      let postedPartner = 0;
      if (opportunityId) {
        await lockOpportunity(tx, organizationId, opportunityId);
        const before = await partnerOutstanding(tx, organizationId, opportunityId);
        const after = await partnerOutstanding(tx, organizationId, opportunityId, { caseId, gross: revisedGross });
        previousPartner = before.commitment;
        revisedPartner = after.commitment;
        postedPartner = after.posted.reduce((sum, amount) => sum + amount, 0);
      }
      const decision = assessRevenueAdjustment({
        previousGross,
        revisedGross,
        postedRevenue: posted.reduce((sum, item) => sum + Number(item.amount), 0),
        previousPartnerCommitment: previousPartner,
        revisedPartnerCommitment: revisedPartner,
        postedPartner,
      });
      if (!decision.allowed) {
        fail("The adjustment would drop an obligation below settlements already posted", decision.code, 409);
      }
      await tx.enterpriseCommercialRevenueAdjustment.create({
        data: {
          organizationId,
          accountingCaseId: caseId,
          previousDisbursementSnapshot: row.disbursementSnapshotAmount,
          revisedDisbursementSnapshot: new Prisma.Decimal(nextSnapshot.toFixed(2)),
          previousCommissionPercent: row.commissionPercent,
          revisedCommissionPercent: new Prisma.Decimal(nextPercent),
          previousConfirmedRevenue: row.expectedCommission,
          revisedConfirmedRevenue: new Prisma.Decimal(revisedGross.toFixed(2)),
          reason: input.reason.trim(),
          authorisedBy: actor.userId,
        },
      });
      await tx.enterpriseAccountingCase.update({
        where: { id: caseId },
        data: {
          disbursementSnapshotAmount: new Prisma.Decimal(nextSnapshot.toFixed(2)),
          commissionPercent: new Prisma.Decimal(nextPercent),
          expectedCommission: new Prisma.Decimal(revisedGross.toFixed(2)),
          updatedBy: actor.userId,
          rowVersion: { increment: 1 },
        },
      });
      return this.presentCase(tx, organizationId, caseId, "Asia/Kolkata");
    });
  }

  async previewConversion(caseId: string) {
    const organizationId = await this.organizationId();
    return prisma.$transaction(async (tx) => {
      await lockCase(tx, organizationId, caseId);
      return this.conversionPreview(tx, organizationId, caseId);
    });
  }

  async approveConversion(caseId: string, idempotencyKey: string, actor: CommercialActor) {
    requireApprover(actor.role);
    if (!idempotencyKey.trim()) fail("An idempotency key is required", "IDEMPOTENCY_KEY_REQUIRED", 400);
    const organizationId = await this.organizationId();
    return prisma.$transaction(async (tx) => {
      await lockCase(tx, organizationId, caseId);
      const existing = await tx.enterpriseAccountingModeConversion.findUnique({
        where: { organizationId_idempotencyKey: { organizationId, idempotencyKey: idempotencyKey.trim() } },
      });
      if (existing) return { conversion: existing, replay: true };
      const row = await loadCase(tx, organizationId, caseId);
      if (row.commercialMode === COMMERCIAL_MODE) {
        return { conversion: null, replay: true, alreadyCommercial: true };
      }
      const preview = await this.conversionPreview(tx, organizationId, caseId);
      if (!preview.eligible) {
        fail(`Conversion is not safe: ${preview.reasons.join(", ")}`, "CONVERSION_INELIGIBLE", 409);
      }
      const conversion = await tx.enterpriseAccountingModeConversion.create({
        data: {
          organizationId,
          accountingCaseId: caseId,
          idempotencyKey: idempotencyKey.trim(),
          fromMode: row.commercialMode,
          toMode: COMMERCIAL_MODE,
          previewJson: preview,
          approvedBy: actor.userId,
        },
      });
      await tx.enterpriseAccountingCase.update({
        where: { id: caseId },
        data: { commercialMode: COMMERCIAL_MODE, updatedBy: actor.userId, rowVersion: { increment: 1 } },
      });
      return { conversion, replay: false, alreadyCommercial: false };
    });
  }

  async protectPartnerShareChange(organizationId: string, opportunityId: string, nextPercent: number | null) {
    await prisma.$transaction(async (tx) => {
      await lockOpportunity(tx, organizationId, opportunityId);
      await assertCommitmentCoversPosted(tx, organizationId, "partner", opportunityId, nextPercent, null);
    });
  }

  async protectAdvantageCommitment(organizationId: string, opportunityId: string, nextAmount: number | null) {
    await prisma.$transaction(async (tx) => {
      await lockOpportunity(tx, organizationId, opportunityId);
      await assertCommitmentCoversPosted(tx, organizationId, "advantage", opportunityId, null, nextAmount);
    });
  }

  private async assertCanSubmit(
    tx: Prisma.TransactionClient,
    organizationId: string,
    actor: CommercialActor,
    scope: { dealId?: string; opportunityId?: string },
  ) {
    const participants = await participantUserIds(tx, organizationId, scope);
    const decision = decideCommercialSubmission({
      role: actor.role,
      actorUserId: actor.userId,
      participantUserIds: participants,
      supervisesParticipant: await supervisesParticipant(actor.userId, participants),
    });
    if (!decision.allowed) {
      fail(
        decision.code === "SUBMISSION_ROLE_DENIED"
          ? "This role cannot submit commercial revenue, partner payout, or Advantage settlements"
          : "You can submit a settlement only for a transaction you own, are assigned to, or supervise",
        decision.code,
        403,
      );
    }
  }

  private async assertRevenueSettlementReady(
    tx: Prisma.TransactionClient,
    organizationId: string,
    row: CaseRow,
    amount: number,
  ) {
    if (row.commercialMode !== COMMERCIAL_MODE) {
      fail("Convert this case before recording a commercial settlement", "INVOICE_MODE_CASE", 409);
    }
    const settlements = await tx.enterpriseCommercialRevenueSettlement.findMany({
      where: { organizationId, accountingCaseId: row.id },
    });
    const status = caseStatus(row, postedAmounts(settlements));
    if (
      status === COMMERCIAL_RECEIVABLE_STATUS.confirmationPending ||
      status === COMMERCIAL_RECEIVABLE_STATUS.revenuePending ||
      status === COMMERCIAL_RECEIVABLE_STATUS.billingPending
    ) {
      fail("Settlement is available after billing is complete and while revenue remains outstanding", "SETTLEMENT_NOT_READY", 409);
    }
    const gross = asNumber(row.expectedCommission) ?? 0;
    assertSettlementWithinOutstanding(outstandingAfterPosted(gross, postedAmounts(settlements)), amount);
  }

  private async decideRevenue(
    settlementId: string,
    outcome: "rejected" | "voided",
    reason: string,
    actor: CommercialActor,
  ) {
    requireApprover(actor.role);
    if (!reason?.trim()) fail("A reason is required", "REASON_REQUIRED", 400);
    const organizationId = await this.organizationId();
    return prisma.$transaction(async (tx) => {
      const existing = await tx.enterpriseCommercialRevenueSettlement.findFirst({
        where: { id: settlementId, organizationId },
      });
      if (!existing) fail("Settlement not found", "SETTLEMENT_NOT_FOUND", 404);
      await lockCase(tx, organizationId, existing.accountingCaseId);
      if (outcome === "rejected" && existing.status !== COMMERCIAL_SETTLEMENT_STATUS.submitted) {
        fail("Only a submitted settlement can be rejected", "SETTLEMENT_NOT_SUBMITTED", 409);
      }
      if (outcome === "voided" && existing.status !== COMMERCIAL_SETTLEMENT_STATUS.posted) {
        fail("Only a posted settlement can be reversed", "SETTLEMENT_NOT_POSTED", 409);
      }
      const updated = await tx.enterpriseCommercialRevenueSettlement.update({
        where: { id: existing.id },
        data:
          outcome === "rejected"
            ? {
                status: COMMERCIAL_SETTLEMENT_STATUS.rejected,
                rejectedBy: actor.userId,
                rejectedAt: new Date(),
                rejectionReason: reason.trim(),
                updatedBy: actor.userId,
                rowVersion: { increment: 1 },
              }
            : {
                status: COMMERCIAL_SETTLEMENT_STATUS.voided,
                voidedBy: actor.userId,
                voidedAt: new Date(),
                voidReason: reason.trim(),
                updatedBy: actor.userId,
                rowVersion: { increment: 1 },
              },
      });
      return { settlement: updated };
    });
  }

  private async submitObligation(
    kind: "partner" | "advantage",
    opportunityId: string,
    input: { amount: number; settlementDate: string; idempotencyKey: string; externalReference?: string | null; remarks?: string | null; supportingDocumentId?: string | null },
    actor: CommercialActor,
  ) {
    const organizationId = await this.organizationId();
    const amount = assertSettlementAmount(input.amount);
    const hash = commercialSettlementPayloadHash([
      kind,
      opportunityId,
      amount.toFixed(2),
      input.settlementDate,
      input.externalReference ?? "",
    ]);
    return prisma.$transaction(async (tx) => {
      await lockOpportunity(tx, organizationId, opportunityId);
      await this.assertCanSubmit(tx, organizationId, actor, { opportunityId });
      await this.assertObligationRoom(tx, organizationId, kind, opportunityId, amount);
      const documentId = await assertDocument(tx, organizationId, input.supportingDocumentId, { opportunityId });
      const saved = await this.insertSettlement(tx, kind, {
        organizationId,
        parentId: opportunityId,
        amount,
        settlementDate: settlementDate(input.settlementDate),
        externalReference: input.externalReference?.trim() || null,
        remarks: input.remarks?.trim() || null,
        supportingDocumentId: documentId,
        idempotencyKey: input.idempotencyKey.trim(),
        payloadHash: hash,
        actorUserId: actor.userId,
      });
      return { settlement: saved.row, replay: saved.replay };
    });
  }

  private async postObligation(kind: "partner" | "advantage", settlementId: string, actor: CommercialActor) {
    requireApprover(actor.role);
    const organizationId = await this.organizationId();
    const existing = await findObligation(prisma, kind, settlementId, organizationId);
    if (!existing) fail("Settlement not found", "SETTLEMENT_NOT_FOUND", 404);
    return prisma.$transaction(async (tx) => {
      const parentId = existing.opportunityId;
      await lockOpportunity(tx, organizationId, parentId);
      const current = await findObligation(tx, kind, settlementId, organizationId);
      if (!current) fail("Settlement not found", "SETTLEMENT_NOT_FOUND", 404);
      if (current.status === COMMERCIAL_SETTLEMENT_STATUS.posted) return { settlement: current, replay: true };
      if (current.status !== COMMERCIAL_SETTLEMENT_STATUS.submitted) {
        fail("Only a submitted settlement can be posted", "SETTLEMENT_NOT_SUBMITTED", 409);
      }
      await this.assertObligationRoom(tx, organizationId, kind, parentId, Number(current.amount));
      const postedData = {
        status: COMMERCIAL_SETTLEMENT_STATUS.posted,
        postedBy: actor.userId,
        postedAt: new Date(),
        updatedBy: actor.userId,
        rowVersion: { increment: 1 },
      };
      const updated =
        kind === "partner"
          ? await tx.enterprisePartnerPayoutSettlement.update({ where: { id: current.id }, data: postedData })
          : await tx.enterpriseAdvantageSettlement.update({ where: { id: current.id }, data: postedData });
      return { settlement: updated, replay: false };
    });
  }

  private async decideObligation(
    kind: "partner" | "advantage",
    settlementId: string,
    outcome: "rejected" | "voided",
    reason: string,
    actor: CommercialActor,
  ) {
    requireApprover(actor.role);
    if (!reason?.trim()) fail("A reason is required", "REASON_REQUIRED", 400);
    const organizationId = await this.organizationId();
    const existing = await findObligation(prisma, kind, settlementId, organizationId);
    if (!existing) fail("Settlement not found", "SETTLEMENT_NOT_FOUND", 404);
    return prisma.$transaction(async (tx) => {
      await lockOpportunity(tx, organizationId, existing.opportunityId);
      const current = await findObligation(tx, kind, settlementId, organizationId);
      if (!current) fail("Settlement not found", "SETTLEMENT_NOT_FOUND", 404);
      if (outcome === "rejected" && current.status !== COMMERCIAL_SETTLEMENT_STATUS.submitted) {
        fail("Only a submitted settlement can be rejected", "SETTLEMENT_NOT_SUBMITTED", 409);
      }
      if (outcome === "voided" && current.status !== COMMERCIAL_SETTLEMENT_STATUS.posted) {
        fail("Only a posted settlement can be reversed", "SETTLEMENT_NOT_POSTED", 409);
      }
      const decisionData =
        outcome === "rejected"
          ? {
              status: COMMERCIAL_SETTLEMENT_STATUS.rejected,
              rejectedBy: actor.userId,
              rejectedAt: new Date(),
              rejectionReason: reason.trim(),
              updatedBy: actor.userId,
              rowVersion: { increment: 1 },
            }
          : {
              status: COMMERCIAL_SETTLEMENT_STATUS.voided,
              voidedBy: actor.userId,
              voidedAt: new Date(),
              voidReason: reason.trim(),
              updatedBy: actor.userId,
              rowVersion: { increment: 1 },
            };
      const updated =
        kind === "partner"
          ? await tx.enterprisePartnerPayoutSettlement.update({ where: { id: current.id }, data: decisionData })
          : await tx.enterpriseAdvantageSettlement.update({ where: { id: current.id }, data: decisionData });
      return { settlement: updated };
    });
  }

  private async assertObligationRoom(
    tx: Prisma.TransactionClient,
    organizationId: string,
    kind: "partner" | "advantage",
    opportunityId: string,
    amount: number,
  ) {
    if (kind === "partner") {
      const position = await partnerOutstanding(tx, organizationId, opportunityId);
      if (position.commitment == null || position.outstanding == null) {
        fail("Partner share has not been approved for this Opportunity", "PARTNER_SHARE_ABSENT", 409);
      }
      assertSettlementWithinOutstanding(position.outstanding, amount);
      return;
    }
    const opportunity = await tx.enterpriseOpportunity.findFirst({
      where: { id: opportunityId, organizationId, isDeleted: false },
    });
    if (!opportunity) fail("Opportunity not found", "OPPORTUNITY_NOT_FOUND", 404);
    const commitment = asNumber(opportunity.advantageCommittedAmount);
    if (commitment == null) fail("Advantage has not been committed for this Opportunity", "ADVANTAGE_NOT_COMMITTED", 409);
    const posted = await tx.enterpriseAdvantageSettlement.findMany({
      where: { organizationId, opportunityId, status: COMMERCIAL_SETTLEMENT_STATUS.posted },
    });
    assertSettlementWithinOutstanding(
      outstandingAfterPosted(commitment, posted.map((row) => Number(row.amount))),
      amount,
    );
  }

  private async insertSettlement(
    tx: Prisma.TransactionClient,
    kind: SettlementKind,
    input: {
      organizationId: string;
      parentId: string;
      amount: number;
      settlementDate: Date;
      externalReference: string | null;
      remarks: string | null;
      supportingDocumentId: string | null;
      idempotencyKey: string;
      payloadHash: string;
      actorUserId: string;
    },
  ) {
    const existing = await findByIdempotency(tx, kind, input.organizationId, input.idempotencyKey);
    const replay = resolveIdempotentReplay(existing?.payloadHash ?? null, input.payloadHash);
    if (replay === "conflict") fail("This idempotency key was already used with different settlement details", "IDEMPOTENCY_CONFLICT", 409);
    if (replay === "replay" && existing) return { row: existing, replay: true };
    const common = {
      organizationId: input.organizationId,
      amount: new Prisma.Decimal(input.amount.toFixed(2)),
      settlementDate: input.settlementDate,
      externalReference: input.externalReference,
      remarks: input.remarks,
      supportingDocumentId: input.supportingDocumentId,
      status: COMMERCIAL_SETTLEMENT_STATUS.submitted,
      idempotencyKey: input.idempotencyKey,
      payloadHash: input.payloadHash,
      submittedBy: input.actorUserId,
      submittedAt: new Date(),
      createdBy: input.actorUserId,
      updatedBy: input.actorUserId,
    };
    try {
      const row =
        kind === "revenue"
          ? await tx.enterpriseCommercialRevenueSettlement.create({
              data: { ...common, accountingCaseId: input.parentId },
            })
          : kind === "partner"
            ? await tx.enterprisePartnerPayoutSettlement.create({
                data: { ...common, opportunityId: input.parentId },
              })
            : await tx.enterpriseAdvantageSettlement.create({
                data: { ...common, opportunityId: input.parentId },
              });
      return { row, replay: false };
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const raced = await findByIdempotency(tx, kind, input.organizationId, input.idempotencyKey);
      if (!raced || raced.payloadHash !== input.payloadHash) {
        fail("This idempotency key was already used with different settlement details", "IDEMPOTENCY_CONFLICT", 409);
      }
      return { row: raced, replay: true };
    }
  }

  private async conversionPreview(tx: Prisma.TransactionClient, organizationId: string, caseId: string) {
    const row = await loadCase(tx, organizationId, caseId);
    const invoices = await tx.enterpriseAccountingInvoice.findMany({
      where: { organizationId, accountingCaseId: caseId },
    });
    const payments = await tx.enterpriseAccountingPayment.findMany({
      where: { organizationId, accountingCaseId: caseId },
    });
    const creditNotes = invoices.length
      ? await tx.enterpriseAccountingCreditNote.count({
          where: { organizationId, invoiceId: { in: invoices.map((invoice) => invoice.id) } },
        })
      : 0;
    const historicalTax = invoices.some(
      (invoice) => Number(invoice.gstAmount) > 0 || Number(invoice.tdsAmount) > 0,
    );
    const assessment = assessCommercialConversion({
      commercialMode: row.commercialMode,
      activeInvoiceCount: invoices.filter((invoice) => invoice.documentStatus !== "cancelled").length,
      postedPaymentCount: payments.filter((payment) => payment.status === "posted").length,
      creditNoteCount: creditNotes,
      tdsRecorded: asNumber(row.tdsAmount) != null && asNumber(row.tdsAmount) !== 0,
      voidedPaymentCount: payments.filter((payment) => payment.status === "voided").length,
      historicalTaxRecorded: historicalTax,
    });
    return {
      caseId,
      commercialMode: row.commercialMode,
      disbursementSnapshot: asNumber(row.disbursementSnapshotAmount),
      commissionPercent: asNumber(row.commissionPercent),
      expectedCommission: asNumber(row.expectedCommission),
      historicalPayoutAmount: asNumber(row.payoutAmount),
      historicalConfirmedInvoiceAmount: asNumber(row.confirmedInvoiceAmount),
      activeInvoices: invoices.filter((invoice) => invoice.documentStatus !== "cancelled").length,
      postedPayments: payments.filter((payment) => payment.status === "posted").length,
      creditNotes,
      proposedMode: COMMERCIAL_MODE,
      settlementsCreated: 0,
      eligible: assessment.eligible,
      reasons: assessment.eligible ? [] : assessment.reasons,
    };
  }

  private async presentCase(
    tx: Prisma.TransactionClient,
    organizationId: string,
    caseId: string,
    timeZone: string,
  ) {
    const row = await loadCase(tx, organizationId, caseId);
    const settlements = await tx.enterpriseCommercialRevenueSettlement.findMany({
      where: { organizationId, accountingCaseId: caseId },
      orderBy: { createdAt: "asc" },
    });
    const posted = postedAmounts(settlements);
    const gross = row.revenueConfirmedAt && row.commissionPercent != null ? asNumber(row.expectedCommission) : null;
    const opportunityId = row.deal.opportunityId;
    let partner = null;
    let advantage = null;
    let opportunityNet = null;
    if (opportunityId) {
      const position = await partnerOutstanding(tx, organizationId, opportunityId);
      const partnerRows = await tx.enterprisePartnerPayoutSettlement.findMany({
        where: { organizationId, opportunityId },
        orderBy: { createdAt: "asc" },
      });
      partner = {
        opportunityId,
        partnerId: position.opportunity.sourceWealthPartnerId,
        sharePercent: position.opportunity.commercialRevenueSharePercent,
        commitment: position.commitment,
        settled: position.posted.reduce((sum, amount) => sum + amount, 0),
        outstanding: position.outstanding,
        settlements: partnerRows,
      };
      const advantageAmount = asNumber(position.opportunity.advantageCommittedAmount);
      const advantageRows = await tx.enterpriseAdvantageSettlement.findMany({
        where: { organizationId, opportunityId },
        orderBy: { createdAt: "asc" },
      });
      const advantagePosted = postedAmounts(advantageRows);
      advantage = {
        opportunityId,
        commitment: advantageAmount,
        explicitZero: advantageAmount === 0,
        missing: advantageAmount == null,
        settled: advantagePosted.reduce((sum, amount) => sum + amount, 0),
        outstanding: advantageAmount == null ? null : outstandingAfterPosted(advantageAmount, advantagePosted),
        settlements: advantageRows,
      };
      const siblingGrossAmounts = await siblingGross(tx, organizationId, opportunityId);
      const combined = siblingGrossAmounts.reduce((sum, amount) => sum + amount, 0);
      opportunityNet = {
        combinedConfirmedGross: combined,
        partnerCommitment: position.commitment,
        advantageCommitment: advantageAmount,
        net:
          position.commitment == null || advantageAmount == null
            ? null
            : combined - position.commitment - advantageAmount,
        siblingCaseCount: siblingGrossAmounts.length,
      };
    }
    return {
      id: row.id,
      commercialMode: row.commercialMode,
      customerName: row.deal.primaryContactName,
      dealNumber: row.deal.dealNumber,
      dealId: row.dealId,
      product: row.deal.productLabel,
      lender: row.deal.primaryCounterpartyName,
      ownerUserId: row.deal.primaryOwnerUserId ?? row.deal.relationshipManagerUserId,
      ownerName: row.deal.relationshipManagerName,
      disbursementDate: isoDay(row.disbursementSnapshotAt ?? row.disbursedDate, timeZone),
      actualDisbursed: asNumber(row.disbursementSnapshotAmount) ?? asNumber(row.disbursedAmount),
      sanctionedAmount: asNumber(row.finalAmount),
      commissionPercent: row.revenueConfirmedAt ? asNumber(row.commissionPercent) : null,
      grossCommercialRevenue: gross,
      billingParty: row.deal.invoiceParty?.displayName ?? null,
      billingPartyId: row.deal.invoicePartyId,
      externalBillingReference: row.externalBillingReference,
      billingCompleted: Boolean(row.billingCompletedAt),
      revenueSettled: posted.reduce((sum, amount) => sum + amount, 0),
      revenueOutstanding: gross == null ? null : outstandingAfterPosted(gross, posted),
      status: caseStatus(row, posted),
      settlements,
      partner,
      advantage,
      opportunityNet,
      adjustments: await tx.enterpriseCommercialRevenueAdjustment.findMany({
        where: { organizationId, accountingCaseId: caseId },
        orderBy: { createdAt: "asc" },
      }),
    };
  }

  private async revenueRows(organizationId: string, timeZone: string) {
    const cases = await prisma.enterpriseAccountingCase.findMany({
      where: { organizationId, deal: { isDeleted: false } },
      include: {
        deal: { include: { invoiceParty: { select: { displayName: true } } } },
        commercialRevenueSettlements: true,
      },
      orderBy: { updatedAt: "desc" },
      take: 500,
    });
    return cases.map((row) => {
      const posted = postedAmounts(row.commercialRevenueSettlements);
      const confirmed = Boolean(row.revenueConfirmedAt) && row.commissionPercent != null;
      const gross = confirmed ? asNumber(row.expectedCommission) : null;
      return {
        id: row.id,
        commercialMode: row.commercialMode,
        customerName: row.deal.primaryContactName,
        dealNumber: row.deal.dealNumber,
        product: row.deal.productLabel,
        lender: row.deal.primaryCounterpartyName,
        ownerUserId: row.deal.primaryOwnerUserId ?? row.deal.relationshipManagerUserId,
        ownerName: row.deal.relationshipManagerName,
        disbursementDate: isoDay(row.disbursementSnapshotAt ?? row.deal.disbursedAt ?? row.disbursedDate, timeZone),
        actualDisbursed: asNumber(row.disbursementSnapshotAmount) ?? asNumber(row.disbursedAmount),
        commissionPercent: confirmed ? asNumber(row.commissionPercent) : null,
        grossCommercialRevenue: gross,
        billingParty: row.deal.invoiceParty?.displayName ?? null,
        revenueSettled: posted.reduce((sum, amount) => sum + amount, 0),
        revenueOutstanding: gross == null ? null : outstandingAfterPosted(gross, posted),
        status: row.commercialMode === COMMERCIAL_MODE ? caseStatus(row as CaseRow, posted) : "Historical invoice",
      };
    });
  }

  private async assemble(organizationId: string, timeZone: string) {
    const cases = await prisma.enterpriseAccountingCase.findMany({
      where: { organizationId, deal: { isDeleted: false } },
      include: { deal: true, commercialRevenueSettlements: true },
    });
    const opportunityIds = [...new Set(cases.map((row) => row.deal.opportunityId).filter((id): id is string => Boolean(id)))];
    const opportunities = opportunityIds.length
      ? await prisma.enterpriseOpportunity.findMany({
          where: { organizationId, id: { in: opportunityIds }, isDeleted: false },
        })
      : [];
    const partnerSettlements = opportunityIds.length
      ? await prisma.enterprisePartnerPayoutSettlement.findMany({
          where: { organizationId, opportunityId: { in: opportunityIds }, status: COMMERCIAL_SETTLEMENT_STATUS.posted },
        })
      : [];
    const advantageSettlements = opportunityIds.length
      ? await prisma.enterpriseAdvantageSettlement.findMany({
          where: { organizationId, opportunityId: { in: opportunityIds }, status: COMMERCIAL_SETTLEMENT_STATUS.posted },
        })
      : [];
    const facts: CommercialCaseFact[] = cases.map((row) => {
      const confirmed = row.commercialMode === COMMERCIAL_MODE && Boolean(row.revenueConfirmedAt) && row.commissionPercent != null;
      return {
        id: row.id,
        opportunityId: row.deal.opportunityId,
        commercialMode: row.commercialMode,
        ownerUserId: row.deal.primaryOwnerUserId ?? row.deal.relationshipManagerUserId,
        productLabel: row.deal.productLabel,
        lenderName: row.deal.primaryCounterpartyName,
        disbursementDate: isoDay(row.disbursementSnapshotAt ?? row.deal.disbursedAt ?? row.disbursedDate, timeZone),
        actualDisbursed: asNumber(row.disbursementSnapshotAmount) ?? asNumber(row.disbursedAmount),
        revenueConfirmed: confirmed,
        confirmedGross: confirmed
          ? asNumber(row.expectedCommission)
          : row.commercialMode === COMMERCIAL_MODE
            ? null
            : asNumber(row.confirmedInvoiceAmount),
        confirmationReceived: confirmationReceived(row.deal),
      };
    });
    const toFact = (parentId: string, amount: Prisma.Decimal, settlementDate: Date, postedBy: string | null): PostedSettlementFact => ({
      parentId,
      amount: Number(amount),
      settlementDate: isoDay(settlementDate, timeZone) ?? "",
      postedBy,
    });
    return {
      cases: facts,
      revenueSettlements: cases.flatMap((row) =>
        row.commercialRevenueSettlements
          .filter((item) => item.status === COMMERCIAL_SETTLEMENT_STATUS.posted)
          .map((item) => toFact(row.id, item.amount, item.settlementDate, item.postedBy)),
      ),
      partnerSettlements: partnerSettlements.map((item) =>
        toFact(item.opportunityId, item.amount, item.settlementDate, item.postedBy),
      ),
      advantageSettlements: advantageSettlements.map((item) =>
        toFact(item.opportunityId, item.amount, item.settlementDate, item.postedBy),
      ),
      opportunities: opportunities.map((row) => ({
        opportunityId: row.id,
        partnerSharePercent: row.commercialRevenueSharePercent,
        advantageAmount: asNumber(row.advantageCommittedAmount),
      })),
    };
  }
}

export const enterpriseCommercialAccountingService = new EnterpriseCommercialAccountingService();
