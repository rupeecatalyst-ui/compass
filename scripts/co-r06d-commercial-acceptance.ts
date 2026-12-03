/**
 * R06-D acceptance. Runs only when R06_TEST_DATABASE_URL is a disposable
 * loopback database whose name contains r06 and whose port is not 5432.
 */
import assert from "node:assert/strict";

import { decideCommercialSubmission } from "../src/lib/enterprise-commercial-accounting/submission-access.ts";
import { assessCommercialConversion } from "../src/lib/enterprise-commercial-accounting/derive.ts";

assert.equal(decideCommercialSubmission({ role: "VIEWER", actorUserId: "u", participantUserIds: ["u"], supervisesParticipant: false }).code, "SUBMISSION_ROLE_DENIED");
assert.equal(decideCommercialSubmission({ role: "ANALYST", actorUserId: "u", participantUserIds: ["other"], supervisesParticipant: false }).code, "SUBMISSION_ACCESS_DENIED");
assert.equal(decideCommercialSubmission({ role: "ANALYST", actorUserId: "u", participantUserIds: ["u"], supervisesParticipant: false }).code, "ALLOWED");
assert.equal(decideCommercialSubmission({ role: "MANAGER", actorUserId: "boss", participantUserIds: ["u"], supervisesParticipant: true }).code, "ALLOWED");
assert.equal(decideCommercialSubmission({ role: "ADMIN", actorUserId: "admin", participantUserIds: [], supervisesParticipant: false }).code, "ALLOWED");
assert.equal(
  assessCommercialConversion({
    commercialMode: null,
    activeInvoiceCount: 0,
    postedPaymentCount: 0,
    creditNoteCount: 0,
    tdsRecorded: false,
    voidedPaymentCount: 1,
    historicalTaxRecorded: true,
  }).eligible,
  false,
);

const databaseUrl = process.env.R06_TEST_DATABASE_URL;
if (!databaseUrl) {
  console.log("R06D_DATABASE_SKIPPED");
} else {
  verify(databaseUrl).catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

async function verify(databaseUrl: string) {
  const target = new URL(databaseUrl);
  if (!["127.0.0.1", "localhost"].includes(target.hostname) || target.port === "5432" || target.port === "" || !target.pathname.toLowerCase().includes("r06")) {
    throw new Error("Refusing a database that is not the disposable R06 target");
  }
  process.env.DATABASE_URL = databaseUrl;
  process.env.DIRECT_URL = databaseUrl;
  if ((process.env.JWT_SECRET ?? "").trim().length < 32) process.env.JWT_SECRET = "r06d-disposable-test-jwt-secret-value-01";
  if ((process.env.JWT_REFRESH_SECRET ?? "").trim().length < 32 || process.env.JWT_REFRESH_SECRET === process.env.JWT_SECRET) {
    process.env.JWT_REFRESH_SECRET = "r06d-disposable-test-jwt-refresh-value-02";
  }
  if (!process.env.NODE_ENV) process.env.NODE_ENV = "test";

  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  const serverOnly = require.resolve("server-only");
  require.cache[serverOnly] = {
    id: serverOnly,
    filename: serverOnly,
    loaded: true,
    exports: {},
    children: [],
    paths: [],
  } as NodeModule;

  const { PrismaClient, Prisma } = await import("@prisma/client");
  const { clearPilotOrganizationCache } = await import("../server/repositories/ecm/organization.repository.ts");
  const { postDisbursementConfirmationService } = await import("../server/services/post-disbursement-confirmation/post-disbursement-confirmation.service.ts");
  const { enterpriseCommercialAccountingService } = await import("../server/services/enterprise-commercial-accounting/enterprise-commercial-accounting.service.ts");
  const { signAccessToken } = await import("../server/services/token.service.ts");
  const { POST } = await import("../src/app/api/commercial-accounting/route.ts");

  const db = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  const identity = await db.$queryRaw<Array<{ name: string; port: number }>>`SELECT current_database() AS name, inet_server_port()::int AS port`;
  const connected = identity[0];
  if (!connected || Number(connected.port) === 5432 || !String(connected.name).toLowerCase().includes("r06")) {
    await db.$disconnect();
    throw new Error("Connected database is not the disposable R06 target");
  }
  console.log(`R06D_DATABASE_TARGET ${connected.name} port ${connected.port}`);

  const stamp = Date.now().toString();
  const org = (await db.organization.findUnique({ where: { slug: "rupee-catalyst" } }))
    ?? await db.organization.create({ data: { slug: "rupee-catalyst", name: "R06 disposable", isActive: true } });
  clearPilotOrganizationCache();
  const other = await db.organization.create({ data: { slug: `r06d-other-${stamp}`, name: "Other organisation", isActive: true } });

  async function makeUser(email: string, role: "SUPER_ADMIN" | "ADMIN" | "MANAGER" | "ANALYST" | "VIEWER", reportingManagerId?: string) {
    return db.user.create({
      data: {
        email,
        passwordHash: "r06d-disposable-hash-not-used-for-login",
        firstName: role,
        lastName: stamp,
        role,
        reportingManagerId: reportingManagerId ?? null,
      },
    });
  }
  const manager = await makeUser(`manager-${stamp}@r06.test`, "MANAGER");
  const owner = await makeUser(`owner-${stamp}@r06.test`, "ANALYST", manager.id);
  const assignee = await makeUser(`assignee-${stamp}@r06.test`, "ANALYST");
  const stranger = await makeUser(`stranger-${stamp}@r06.test`, "ANALYST");
  const viewer = await makeUser(`viewer-${stamp}@r06.test`, "VIEWER");
  const admin = await makeUser(`admin-${stamp}@r06.test`, "ADMIN");
  const superAdmin = await makeUser(`super-${stamp}@r06.test`, "SUPER_ADMIN");
  const ownerActor = { userId: owner.id, role: "ANALYST" };
  const adminActor = { userId: admin.id, role: "ADMIN" };

  const now = new Date("2026-04-02T12:00:00.000Z");
  const opportunity = await db.enterpriseOpportunity.create({
    data: {
      organizationId: org.id,
      opportunityNumber: `R06D-${stamp}`,
      productFamily: "lending",
      requirementStage: "captured",
      stageEnteredAt: now,
      commercialRevenueSharePercent: 20,
      advantageCommittedAmount: new Prisma.Decimal(1000),
      primaryOwnerUserId: owner.id,
      primaryContactName: "Synthetic Customer",
    },
  });
  const party = await db.enterpriseInvoiceParty.create({
    data: {
      organizationId: org.id,
      partyType: "customer",
      legalName: "Synthetic Billing Party",
      billingName: "Synthetic Billing Party",
      displayName: "Synthetic Billing Party",
    },
  });
  const deal = await db.enterpriseDeal.create({
    data: {
      organizationId: org.id,
      dealNumber: `R06D-${stamp}`,
      opportunityId: opportunity.id,
      productFamily: "lending",
      productLabel: "Home Loan",
      grossStage: "disbursed",
      subStage: "fully_disbursed",
      lifecycleStatus: "active",
      stageEnteredAt: now,
      disbursedAt: now,
      fulfilledAmount: new Prisma.Decimal(1_000_000),
      approvedAmount: new Prisma.Decimal(1_000_000),
      primaryContactName: "Synthetic Customer",
      primaryCounterpartyName: "Synthetic Lender",
      primaryOwnerUserId: owner.id,
      invoicePartyId: party.id,
    },
  });
  await db.enterpriseDealAssignment.create({
    data: {
      organizationId: org.id,
      dealId: deal.id,
      role: "operations",
      userId: assignee.id,
      effectiveFrom: now,
    },
  });

  const handed = await postDisbursementConfirmationService.initiateSettlement(deal.id, { rowVersion: 1 }, owner.id);
  assert.equal(handed.lifecycleStatus, "won");
  assert.equal(handed.subStage, "confirmation_pending");
  const created = await db.enterpriseAccountingCase.findUnique({ where: { id: handed.accountingCaseId } });
  assert.equal(created?.commercialMode, "commercial");
  assert.equal(created?.disbursementSnapshotAmount, null);
  assert.equal(created?.payoutAmount, null);
  assert.equal(created?.confirmedInvoiceAmount, null);

  const pendingDeal = await db.enterpriseDeal.findUnique({ where: { id: deal.id } });
  const confirmed = await postDisbursementConfirmationService.receiveConfirmation(
    deal.id,
    { rowVersion: pendingDeal?.rowVersion ?? 2, commissionPercent: 99, payoutAmount: 5, confirmedInvoiceAmount: 5, tdsAmount: 5 },
    owner.id,
  );
  const frozen = await db.enterpriseAccountingCase.findUnique({ where: { id: confirmed.accountingCaseId } });
  assert.equal(Number(frozen?.disbursementSnapshotAmount), 1_000_000);
  assert.equal(frozen?.payoutAmount, null);
  assert.equal(frozen?.confirmedInvoiceAmount, null);
  assert.equal(frozen?.tdsAmount, null);
  assert.equal(frozen?.commissionPercent, null);
  const replay = await postDisbursementConfirmationService.receiveConfirmation(deal.id, { rowVersion: 99 }, owner.id);
  assert.equal(replay.idempotentReplay, true);
  const frozenAgain = await db.enterpriseAccountingCase.findUnique({ where: { id: confirmed.accountingCaseId } });
  assert.equal(Number(frozenAgain?.disbursementSnapshotAmount), 1_000_000);
  await db.enterpriseDeal.update({ where: { id: deal.id }, data: { fulfilledAmount: new Prisma.Decimal(1) } });
  const afterDealChange = await db.enterpriseAccountingCase.findUnique({ where: { id: confirmed.accountingCaseId } });
  assert.equal(Number(afterDealChange?.disbursementSnapshotAmount), 1_000_000);

  const revenue = await enterpriseCommercialAccountingService.confirmRevenue(confirmed.accountingCaseId, { commissionPercent: 10, invoicePartyId: party.id }, ownerActor);
  assert.equal(revenue.grossCommercialRevenue, 100_000);
  assert.equal(revenue.commissionPercent, 10);
  await enterpriseCommercialAccountingService.completeBilling(confirmed.accountingCaseId, { externalBillingReference: null }, ownerActor);
  const partial = await enterpriseCommercialAccountingService.submitRevenueSettlement(
    confirmed.accountingCaseId,
    { amount: 40_000, settlementDate: "2026-05-01", idempotencyKey: `r06d-${stamp}-partial` },
    ownerActor,
  );
  assert.equal((await enterpriseCommercialAccountingService.caseDetail(confirmed.accountingCaseId, { scope: "organisation-snapshot" })).revenueOutstanding, 100_000);
  await enterpriseCommercialAccountingService.postRevenueSettlement(partial.settlement.id, adminActor);
  const rest = await enterpriseCommercialAccountingService.submitRevenueSettlement(
    confirmed.accountingCaseId,
    { amount: 60_000, settlementDate: "2026-05-02", idempotencyKey: `r06d-${stamp}-rest` },
    { userId: assignee.id, role: "ANALYST" },
  );
  await enterpriseCommercialAccountingService.postRevenueSettlement(rest.settlement.id, { userId: superAdmin.id, role: "SUPER_ADMIN" });
  assert.equal((await enterpriseCommercialAccountingService.caseDetail(confirmed.accountingCaseId, { scope: "organisation-snapshot" })).status, "Closed");
  await enterpriseCommercialAccountingService.voidRevenueSettlement(rest.settlement.id, "Synthetic reversal", adminActor);
  assert.equal((await enterpriseCommercialAccountingService.caseDetail(confirmed.accountingCaseId, { scope: "organisation-snapshot" })).status, "Partially Paid");
  const won = await db.enterpriseDeal.findUnique({ where: { id: deal.id } });
  assert.equal(won?.lifecycleStatus, "won");

  const zeroDeal = await db.enterpriseDeal.create({
    data: {
      organizationId: org.id,
      dealNumber: `R06D-${stamp}-zero`,
      opportunityId: opportunity.id,
      productFamily: "lending",
      productLabel: "Home Loan",
      grossStage: "disbursed",
      subStage: "fully_disbursed",
      lifecycleStatus: "active",
      stageEnteredAt: now,
      disbursedAt: now,
      fulfilledAmount: new Prisma.Decimal(5000),
      approvedAmount: new Prisma.Decimal(5000),
      primaryOwnerUserId: owner.id,
      invoicePartyId: party.id,
    },
  });
  const zeroHanded = await postDisbursementConfirmationService.initiateSettlement(zeroDeal.id, { rowVersion: 1 }, owner.id);
  const zeroPending = await db.enterpriseDeal.findUnique({ where: { id: zeroDeal.id } });
  const zeroConfirmed = await postDisbursementConfirmationService.receiveConfirmation(zeroDeal.id, { rowVersion: zeroPending?.rowVersion ?? 2 }, owner.id);
  const unconfirmed = await enterpriseCommercialAccountingService.caseDetail(zeroConfirmed.accountingCaseId, { scope: "organisation-snapshot" });
  assert.equal(unconfirmed.commissionPercent, null);
  assert.notEqual(unconfirmed.status, "Closed");
  const zeroRevenue = await enterpriseCommercialAccountingService.confirmRevenue(zeroConfirmed.accountingCaseId, { commissionPercent: 0 }, ownerActor);
  assert.equal(zeroRevenue.grossCommercialRevenue, 0);
  await enterpriseCommercialAccountingService.completeBilling(zeroConfirmed.accountingCaseId, {}, ownerActor);
  assert.equal((await enterpriseCommercialAccountingService.caseDetail(zeroConfirmed.accountingCaseId, { scope: "organisation-snapshot" })).status, "Closed");

  await assert.rejects(
    () => enterpriseCommercialAccountingService.submitRevenueSettlement(confirmed.accountingCaseId, { amount: 1, settlementDate: "2026-05-03", idempotencyKey: `r06d-${stamp}-stranger` }, { userId: stranger.id, role: "ANALYST" }),
    (error: unknown) => (error as { code?: string }).code === "SUBMISSION_ACCESS_DENIED",
  );
  await assert.rejects(
    () => enterpriseCommercialAccountingService.submitRevenueSettlement(confirmed.accountingCaseId, { amount: 1, settlementDate: "2026-05-03", idempotencyKey: `r06d-${stamp}-viewer` }, { userId: viewer.id, role: "VIEWER" }),
    (error: unknown) => (error as { code?: string }).code === "SUBMISSION_ROLE_DENIED",
  );
  const supervised = await enterpriseCommercialAccountingService.submitRevenueSettlement(
    confirmed.accountingCaseId,
    { amount: 1, settlementDate: "2026-05-03", idempotencyKey: `r06d-${stamp}-manager` },
    { userId: manager.id, role: "MANAGER" },
  );
  assert.equal(supervised.replay, false);

  const partner = await enterpriseCommercialAccountingService.submitPartnerSettlement(opportunity.id, { amount: 100, settlementDate: "2026-05-04", idempotencyKey: `r06d-${stamp}-partner` }, ownerActor);
  await enterpriseCommercialAccountingService.postPartnerSettlement(partner.settlement.id, adminActor);
  await assert.rejects(
    () => enterpriseCommercialAccountingService.protectPartnerShareChange(org.id, opportunity.id, 0),
    (error: unknown) => (error as { code?: string }).code === "PARTNER_COMMITMENT_BELOW_POSTED",
  );

  const otherOpportunity = await db.enterpriseOpportunity.create({
    data: {
      organizationId: other.id,
      opportunityNumber: `R06D-${stamp}-other`,
      productFamily: "lending",
      requirementStage: "captured",
      stageEnteredAt: now,
      primaryContactName: "Other Customer",
    },
  });
  const otherDeal = await db.enterpriseDeal.create({
    data: {
      organizationId: other.id,
      dealNumber: `R06D-${stamp}-other`,
      productFamily: "lending",
      productLabel: "Home Loan",
      grossStage: "disbursed",
      subStage: "fully_disbursed",
      lifecycleStatus: "won",
      stageEnteredAt: now,
      fulfilledAmount: new Prisma.Decimal(100),
      approvedAmount: new Prisma.Decimal(100),
      primaryOwnerUserId: owner.id,
    },
  });
  const otherCase = await db.enterpriseAccountingCase.create({
    data: {
      organizationId: other.id,
      dealId: otherDeal.id,
      commercialMode: "commercial",
      status: "open",
      confirmedBy: owner.id,
      confirmedAt: now,
      createdBy: owner.id,
      updatedBy: owner.id,
    },
  });
  await assert.rejects(
    () => enterpriseCommercialAccountingService.caseDetail(otherCase.id, { scope: "organisation-snapshot" }),
    (error: unknown) => (error as { code?: string }).code === "ACCOUNTING_CASE_NOT_FOUND",
  );
  const foreignDocument = await db.enterpriseTransactionDocument.create({
    data: {
      organizationId: other.id,
      opportunityId: otherOpportunity.id,
      typeRef: "proof",
      categoryLabel: "Proof",
      originalFilename: "proof.pdf",
      displayName: "Proof",
      mimeType: "application/pdf",
      fileSizeBytes: 10,
      uploadedBy: owner.id,
      dealId: otherDeal.id,
    },
  });
  await assert.rejects(
    () => enterpriseCommercialAccountingService.submitRevenueSettlement(
      confirmed.accountingCaseId,
      { amount: 1, settlementDate: "2026-05-05", idempotencyKey: `r06d-${stamp}-doc`, supportingDocumentId: foreignDocument.id },
      ownerActor,
    ),
    (error: unknown) => (error as { code?: string }).code === "DOCUMENT_NOT_FOUND",
  );

  function request(actor?: { userId: string; email: string; role: string }, body?: unknown) {
    const headers = new Headers({ "content-type": "application/json" });
    if (actor) headers.set("authorization", `Bearer ${signAccessToken(actor)}`);
    return new Request("http://127.0.0.1/api/commercial-accounting", { method: "POST", headers, body: body ? JSON.stringify(body) : "{}" });
  }
  const unauthenticated = await POST(request(undefined, { action: "submit-revenue-settlement" }));
  assert.equal(unauthenticated.status, 401);
  const strangerHttp = await POST(request(
    { userId: stranger.id, email: stranger.email, role: "ANALYST" },
    { action: "post-revenue-settlement", settlementId: partial.settlement.id },
  ));
  assert.equal(strangerHttp.status, 403);
  const ownerHttp = await POST(request(
    { userId: owner.id, email: owner.email, role: "ANALYST" },
    { action: "post-revenue-settlement", settlementId: supervised.settlement.id },
  ));
  assert.equal(ownerHttp.status, 403);
  const adminHttp = await POST(request(
    { userId: admin.id, email: admin.email, role: "ADMIN" },
    { action: "reject-revenue-settlement", settlementId: supervised.settlement.id, reason: "HTTP rejection" },
  ));
  assert.equal(adminHttp.status, 200);

  const sameKey = `r06d-${stamp}-partner`;
  const isolated = await db.enterprisePartnerPayoutSettlement.create({
    data: {
      organizationId: other.id,
      opportunityId: otherOpportunity.id,
      amount: new Prisma.Decimal(1),
      settlementDate: now,
      status: "submitted",
      idempotencyKey: sameKey,
      payloadHash: "other-org",
      createdBy: owner.id,
      updatedBy: owner.id,
    },
  });
  const pilotCopy = await db.enterprisePartnerPayoutSettlement.findFirst({
    where: { organizationId: org.id, idempotencyKey: sameKey },
  });
  assert.ok(pilotCopy && isolated.id !== pilotCopy.id);

  const [adjustment, largePost] = await Promise.allSettled([
    enterpriseCommercialAccountingService.adjustRevenue(
      confirmed.accountingCaseId,
      { revisedCommissionPercent: 0.01, reason: "Concurrent reduction" },
      adminActor,
    ),
    enterpriseCommercialAccountingService.submitPartnerSettlement(
      opportunity.id,
      { amount: 19_000, settlementDate: "2026-05-06", idempotencyKey: `r06d-${stamp}-race` },
      ownerActor,
    ).then((submitted) => enterpriseCommercialAccountingService.postPartnerSettlement(submitted.settlement.id, adminActor)),
  ]);
  const postedPartner = await db.enterprisePartnerPayoutSettlement.aggregate({
    where: { organizationId: org.id, opportunityId: opportunity.id, status: "posted" },
    _sum: { amount: true },
  });
  const refreshed = await db.enterpriseOpportunity.findUnique({ where: { id: opportunity.id } });
  const siblings = await db.enterpriseAccountingCase.findMany({
    where: { organizationId: org.id, deal: { opportunityId: opportunity.id }, revenueConfirmedAt: { not: null } },
    select: { expectedCommission: true },
  });
  const combined = siblings.reduce((sum, row) => sum + Number(row.expectedCommission ?? 0), 0);
  const commitment = Math.round((combined * Number(refreshed?.commercialRevenueSharePercent ?? 0))) / 100;
  const postedTotal = Number(postedPartner._sum.amount ?? 0);
  assert.ok(commitment + 0.05 >= postedTotal, `commitment ${commitment} below posted ${postedTotal}`);

  console.log("R06D_ACCEPTANCE_PASS");
  console.log(`R06D_PERMISSION_SOURCE users.role plus Deal owner, assignee, and reporting manager`);
  await db.$disconnect();
}
