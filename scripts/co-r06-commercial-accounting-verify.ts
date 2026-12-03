/**
 * R06 commercial accounting verification.
 * Domain checks always run. Database checks run only when R06_TEST_DATABASE_URL
 * points at a disposable loopback database on a port other than 5432.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  assessCommercialConversion,
  assessRevenueAdjustment,
  assertCanPostSettlement,
  calculateGrossCommercialRevenue,
  calculatePartnerPayoutCommitment,
  deriveCommercialManagementMetrics,
  deriveCommercialReceivableStatus,
  isCommercialSettlementApprover,
  resolveIdempotentReplay,
} from "../src/lib/enterprise-commercial-accounting/derive.ts";

function expectThrow(fn: () => unknown, code: string) {
  assert.throws(fn, (error: unknown) => (error as { code?: string }).code === code);
}

const grossA = calculateGrossCommercialRevenue(10_000_000, 10);
const grossB = calculateGrossCommercialRevenue(5_000_000, 10);
assert.equal(grossA, 1_000_000);
assert.equal(grossB, 500_000);
assert.equal(calculateGrossCommercialRevenue(100.1, 10), 10.01);
assert.equal(calculateGrossCommercialRevenue(1_000_000, 0), 0);
expectThrow(() => calculateGrossCommercialRevenue(1000, null as unknown as number), "COMMISSION_PERCENT_REQUIRED");

const partner = calculatePartnerPayoutCommitment([grossA, grossB], 20);
assert.equal(partner, 300_000);
assert.equal(calculatePartnerPayoutCommitment([grossA], null), null);
assert.equal(calculatePartnerPayoutCommitment([grossA, grossB], 0), 0);

assert.equal(
  deriveCommercialReceivableStatus({
    confirmationReceived: false,
    revenueConfirmed: false,
    billingPartyPresent: false,
    billingCompleted: false,
    confirmedGross: null,
    postedSettlementAmounts: [],
  }),
  "Confirmation Pending",
);
assert.equal(
  deriveCommercialReceivableStatus({
    confirmationReceived: true,
    revenueConfirmed: false,
    billingPartyPresent: true,
    billingCompleted: false,
    confirmedGross: null,
    postedSettlementAmounts: [],
  }),
  "Revenue Pending",
);
assert.equal(
  deriveCommercialReceivableStatus({
    confirmationReceived: true,
    revenueConfirmed: true,
    billingPartyPresent: true,
    billingCompleted: true,
    confirmedGross: 0,
    postedSettlementAmounts: [],
  }),
  "Closed",
);
assert.notEqual(
  deriveCommercialReceivableStatus({
    confirmationReceived: true,
    revenueConfirmed: false,
    billingPartyPresent: false,
    billingCompleted: false,
    confirmedGross: null,
    postedSettlementAmounts: [],
  }),
  "Closed",
);
assert.equal(
  deriveCommercialReceivableStatus({
    confirmationReceived: true,
    revenueConfirmed: true,
    billingPartyPresent: true,
    billingCompleted: true,
    confirmedGross: 1000,
    postedSettlementAmounts: [400],
  }),
  "Partially Paid",
);
assert.equal(
  deriveCommercialReceivableStatus({
    confirmationReceived: true,
    revenueConfirmed: true,
    billingPartyPresent: true,
    billingCompleted: true,
    confirmedGross: 1000,
    postedSettlementAmounts: [],
  }),
  "Payment Pending",
);
assert.equal(
  deriveCommercialReceivableStatus({
    confirmationReceived: true,
    revenueConfirmed: true,
    billingPartyPresent: true,
    billingCompleted: true,
    confirmedGross: 1000,
    postedSettlementAmounts: [1000],
  }),
  "Closed",
);

expectThrow(() => assertCanPostSettlement(100, 101), "OVER_SETTLEMENT");
expectThrow(() => assertCanPostSettlement(100, 0), "SETTLEMENT_AMOUNT_INVALID");
assert.doesNotThrow(() => assertCanPostSettlement(100, 40));
assert.equal(resolveIdempotentReplay(null, "a"), "create");
assert.equal(resolveIdempotentReplay("a", "a"), "replay");
assert.equal(resolveIdempotentReplay("a", "b"), "conflict");
assert.equal(isCommercialSettlementApprover("ADMIN"), true);
assert.equal(isCommercialSettlementApprover("SUPER_ADMIN"), true);
assert.equal(isCommercialSettlementApprover("RM"), false);

assert.deepEqual(
  assessRevenueAdjustment({
    previousGross: 1000,
    revisedGross: 400,
    postedRevenue: 500,
    previousPartnerCommitment: 200,
    revisedPartnerCommitment: 80,
    postedPartner: 50,
  }).allowed,
  false,
);
assert.equal(
  assessRevenueAdjustment({
    previousGross: 1000,
    revisedGross: 800,
    postedRevenue: 500,
    previousPartnerCommitment: 200,
    revisedPartnerCommitment: 50,
    postedPartner: 80,
  }).code,
  "ADJUSTMENT_BELOW_POSTED_PARTNER",
);
assert.equal(
  assessRevenueAdjustment({
    previousGross: 1000,
    revisedGross: 900,
    postedRevenue: 500,
    previousPartnerCommitment: 200,
    revisedPartnerCommitment: 180,
    postedPartner: 80,
  }).allowed,
  true,
);

assert.equal(assessCommercialConversion({
  commercialMode: null,
  activeInvoiceCount: 0,
  postedPaymentCount: 0,
  creditNoteCount: 0,
  tdsRecorded: false,
}).eligible, true);
assert.equal(assessCommercialConversion({
  commercialMode: null,
  activeInvoiceCount: 1,
  postedPaymentCount: 0,
  creditNoteCount: 0,
  tdsRecorded: false,
}).eligible, false);
assert.equal(assessCommercialConversion({
  commercialMode: "commercial",
  activeInvoiceCount: 1,
  postedPaymentCount: 1,
  creditNoteCount: 1,
  tdsRecorded: true,
}).eligible, true);

const metrics = deriveCommercialManagementMetrics({
  cases: [
    {
      id: "a",
      opportunityId: "opp",
      commercialMode: "commercial",
      ownerUserId: "owner-1",
      productLabel: "Home Loan",
      lenderName: "Lender A",
      disbursementDate: "2026-04-02",
      actualDisbursed: 10_000_000,
      revenueConfirmed: true,
      confirmedGross: grossA,
      confirmationReceived: true,
    },
    {
      id: "b",
      opportunityId: "opp",
      commercialMode: "commercial",
      ownerUserId: "owner-1",
      productLabel: "Home Loan",
      lenderName: "Lender B",
      disbursementDate: "2026-04-03",
      actualDisbursed: 5_000_000,
      revenueConfirmed: true,
      confirmedGross: grossB,
      confirmationReceived: true,
    },
    {
      id: "c",
      opportunityId: "opp-2",
      commercialMode: "commercial",
      ownerUserId: "owner-2",
      productLabel: "LAP",
      lenderName: "Lender C",
      disbursementDate: "2026-04-04",
      actualDisbursed: 2_000_000,
      revenueConfirmed: false,
      confirmedGross: null,
      confirmationReceived: true,
    },
    {
      id: "historical",
      opportunityId: "opp-h",
      commercialMode: null,
      ownerUserId: "owner-1",
      productLabel: "Home Loan",
      lenderName: "Lender A",
      disbursementDate: "2026-04-01",
      actualDisbursed: 9_000_000,
      revenueConfirmed: false,
      confirmedGross: 90_000,
      confirmationReceived: true,
    },
  ],
  revenueSettlements: [{ parentId: "a", amount: 250_000, settlementDate: "2026-05-01", postedBy: "admin" }],
  partnerSettlements: [],
  advantageSettlements: [],
  opportunities: [
    { opportunityId: "opp", partnerSharePercent: 20, advantageAmount: 100_000 },
    { opportunityId: "opp-2", partnerSharePercent: null, advantageAmount: null },
  ],
  periodFrom: null,
  periodTo: null,
  asOf: "2026-05-02",
});

assert.equal(metrics.totalBusinessDisbursed, 17_000_000);
assert.equal(metrics.revenuePendingConfirmation, 2_000_000);
assert.equal(metrics.grossCommercialRevenue, 1_500_000);
assert.equal(metrics.partnerPayoutCommitments, 300_000);
assert.equal(metrics.advantageCommitments, 100_000);
assert.equal(metrics.netCommercialRevenue, 1_100_000);
assert.equal(metrics.revenueSettled, 250_000);
assert.equal(metrics.historical.invoiceReceiptsIncluded, false);
assert.equal(metrics.historical.taxableCommercialGross, 90_000);
assert.notEqual(metrics.grossCommercialRevenue, 1_500_000 + 90_000);

const spanned = deriveCommercialManagementMetrics({
  cases: [
    {
      id: "a",
      opportunityId: "opp",
      commercialMode: "commercial",
      ownerUserId: "owner-1",
      productLabel: "Home Loan",
      lenderName: "Lender A",
      disbursementDate: "2025-03-01",
      actualDisbursed: 10_000_000,
      revenueConfirmed: true,
      confirmedGross: grossA,
      confirmationReceived: true,
    },
    {
      id: "b",
      opportunityId: "opp",
      commercialMode: "commercial",
      ownerUserId: "owner-2",
      productLabel: "Home Loan",
      lenderName: "Lender B",
      disbursementDate: "2026-05-01",
      actualDisbursed: 5_000_000,
      revenueConfirmed: true,
      confirmedGross: grossB,
      confirmationReceived: true,
    },
  ],
  revenueSettlements: [],
  partnerSettlements: [],
  advantageSettlements: [],
  opportunities: [{ opportunityId: "opp", partnerSharePercent: 20, advantageAmount: 0 }],
  periodFrom: "2026-04-01",
  periodTo: "2027-03-31",
  asOf: "2026-05-02",
});
assert.equal(spanned.netCommercialRevenue, null);
assert.equal(spanned.netUnavailableReason, "OPPORTUNITY_SPANS_PERIOD");
assert.equal(spanned.partnerPayoutCommitments, null);

const handoff = readFileSync("src/lib/post-disbursement-confirmation/settlement-handoff.ts", "utf8");
assert.equal(handoff.includes("lenderProgramId"), false);
const initiate = readFileSync("server/services/post-disbursement-confirmation/post-disbursement-confirmation.service.ts", "utf8");
assert.equal(initiate.includes('commercialMode: "commercial"'), true);
assert.equal(initiate.includes("lifecycleStatus: \"won\""), true);
const commercialService = readFileSync(
  "server/services/enterprise-commercial-accounting/enterprise-commercial-accounting.service.ts",
  "utf8",
);
assert.equal(commercialService.includes("lifecycleStatus"), false);
assert.equal(commercialService.includes("fulfilledAmount:"), false);

console.log("R06_COMMERCIAL_DOMAIN_PASS");

async function verifyDisposableDatabase(databaseUrl: string) {
const target = new URL(databaseUrl);
if (target.hostname !== "127.0.0.1" && target.hostname !== "localhost") {
  throw new Error("Refusing a non-loopback database");
}
if (target.port === "5432" || target.port === "") {
  throw new Error("Refusing the default PostgreSQL port");
}
if (!target.pathname.toLowerCase().includes("r06")) {
  throw new Error("Refusing a database whose name does not identify the disposable R06 test");
}
process.env.DATABASE_URL = databaseUrl;
process.env.DIRECT_URL = databaseUrl;
if ((process.env.JWT_SECRET ?? "").trim().length < 32) {
  process.env.JWT_SECRET = "r06-disposable-test-jwt-secret-value-01";
}
if (
  (process.env.JWT_REFRESH_SECRET ?? "").trim().length < 32 ||
  process.env.JWT_REFRESH_SECRET === process.env.JWT_SECRET
) {
  process.env.JWT_REFRESH_SECRET = "r06-disposable-test-jwt-refresh-value-02";
}
if (!process.env.NODE_ENV) process.env.NODE_ENV = "test";

const { PrismaClient, Prisma } = await import("@prisma/client");
const { enterpriseCommercialAccountingService } = await import(
  "../server/services/enterprise-commercial-accounting/enterprise-commercial-accounting.service.ts"
);
const { clearPilotOrganizationCache } = await import("../server/repositories/ecm/organization.repository.ts");

const db = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
const identity = await db.$queryRaw<Array<{ name: string; port: number }>>`
  SELECT current_database() AS name, inet_server_port()::int AS port
`;
const connected = identity[0];
if (!connected || Number(connected.port) === 5432 || !String(connected.name).toLowerCase().includes("r06")) {
  await db.$disconnect();
  throw new Error(`Refusing connected database ${connected?.name ?? "unknown"} on port ${connected?.port ?? "unknown"}`);
}
console.log(`R06_DATABASE_TARGET ${connected.name} port ${connected.port}`);
const stamp = Date.now().toString();
const org =
  (await db.organization.findUnique({ where: { slug: "rupee-catalyst" } })) ??
  (await db.organization.create({
    data: { slug: "rupee-catalyst", name: "R06 disposable", isActive: true },
  }));
clearPilotOrganizationCache();
const beforeMetrics = await enterpriseCommercialAccountingService.metrics({}, { scope: "organisation-snapshot" });
const now = new Date("2026-04-02T12:00:00.000Z");
const opportunity = await db.enterpriseOpportunity.create({
  data: {
    organizationId: org.id,
    opportunityNumber: `R06-${stamp}`,
    productFamily: "lending",
    requirementStage: "captured",
    stageEnteredAt: now,
    commercialRevenueSharePercent: 20,
    advantageCommittedAmount: new Prisma.Decimal(100000),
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
  async function makeDeal(suffix: string, lender: string, fulfilled: number) {
  return db.enterpriseDeal.create({
    data: {
      organizationId: org.id,
      dealNumber: `R06-${stamp}-${suffix}`,
      opportunityId: opportunity.id,
      productFamily: "lending",
      productLabel: "Home Loan",
      grossStage: "post_disbursement_confirmation",
      subStage: "confirmation_received",
      lifecycleStatus: "won",
      stageEnteredAt: now,
      disbursedAt: now,
      fulfilledAmount: new Prisma.Decimal(fulfilled),
      approvedAmount: new Prisma.Decimal(fulfilled),
      primaryContactName: "Synthetic Customer",
      primaryCounterpartyName: lender,
      primaryOwnerUserId: "owner-1",
      relationshipManagerName: "Synthetic Owner",
      invoicePartyId: party.id,
    },
  });
}
const dealA = await makeDeal("A", "Lender A", 10_000_000);
const dealB = await makeDeal("B", "Lender B", 5_000_000);
async function makeCase(dealId: string, gross: number, disbursed: number) {
  return db.enterpriseAccountingCase.create({
    data: {
      organizationId: org.id,
      dealId,
      commercialMode: "commercial",
      status: "open",
      finalAmount: new Prisma.Decimal(disbursed),
      disbursedAmount: new Prisma.Decimal(disbursed),
      disbursementSnapshotAmount: new Prisma.Decimal(disbursed),
      disbursementSnapshotAt: now,
      disbursedDate: now,
      commissionPercent: new Prisma.Decimal(10),
      expectedCommission: new Prisma.Decimal(gross),
      revenueConfirmedAt: now,
      revenueConfirmedBy: "employee-1",
      billingCompletedAt: now,
      billingCompletedBy: "employee-1",
      confirmedBy: "employee-1",
      confirmedAt: now,
      createdBy: "employee-1",
      updatedBy: "employee-1",
    },
  });
}
const caseA = await makeCase(dealA.id, grossA, 10_000_000);
const caseB = await makeCase(dealB.id, grossB, 5_000_000);
const employee = { userId: "owner-1", role: "ANALYST" };
const admin = { userId: "admin-1", role: "ADMIN" };
const submitted = await enterpriseCommercialAccountingService.submitRevenueSettlement(
  caseA.id,
  { amount: 400_000, settlementDate: "2026-05-01", idempotencyKey: `r06-${stamp}-1`, externalReference: "EXT-1" },
  employee,
);
assert.equal(submitted.replay, false);
const detailBeforePost = await enterpriseCommercialAccountingService.caseDetail(caseA.id, { scope: "organisation-snapshot" });
assert.equal(detailBeforePost.revenueOutstanding, grossA);
const replay = await enterpriseCommercialAccountingService.submitRevenueSettlement(
  caseA.id,
  { amount: 400_000, settlementDate: "2026-05-01", idempotencyKey: `r06-${stamp}-1`, externalReference: "EXT-1" },
  employee,
);
assert.equal(replay.replay, true);
await assert.rejects(
  () => enterpriseCommercialAccountingService.submitRevenueSettlement(
    caseA.id,
    { amount: 1, settlementDate: "2026-05-01", idempotencyKey: `r06-${stamp}-1` },
    employee,
  ),
  (error: unknown) => (error as { code?: string }).code === "IDEMPOTENCY_CONFLICT",
);
await assert.rejects(
  () => enterpriseCommercialAccountingService.postRevenueSettlement(submitted.settlement.id, employee),
  (error: unknown) => (error as { code?: string }).code === "FORBIDDEN",
);
await enterpriseCommercialAccountingService.postRevenueSettlement(submitted.settlement.id, admin);
const partial = await enterpriseCommercialAccountingService.caseDetail(caseA.id, { scope: "organisation-snapshot" });
assert.equal(partial.revenueOutstanding, grossA - 400_000);
assert.equal(partial.status, "Partially Paid");
const second = await enterpriseCommercialAccountingService.submitRevenueSettlement(
  caseA.id,
  { amount: grossA - 400_000, settlementDate: "2026-05-02", idempotencyKey: `r06-${stamp}-2` },
  employee,
);
const third = await enterpriseCommercialAccountingService.submitRevenueSettlement(
  caseA.id,
  { amount: 1, settlementDate: "2026-05-02", idempotencyKey: `r06-${stamp}-3` },
  employee,
);
await enterpriseCommercialAccountingService.postRevenueSettlement(second.settlement.id, admin);
await assert.rejects(
  () => enterpriseCommercialAccountingService.postRevenueSettlement(third.settlement.id, admin),
  (error: unknown) => (error as { code?: string }).code === "OVER_SETTLEMENT",
);
const closed = await enterpriseCommercialAccountingService.caseDetail(caseA.id, { scope: "organisation-snapshot" });
assert.equal(closed.status, "Closed");
assert.equal(closed.partner?.commitment, 300_000);
assert.equal(closed.partner?.outstanding, 300_000);
assert.equal(closed.advantage?.commitment, 100_000);
assert.equal(closed.advantage?.outstanding, 100_000);
const sibling = await enterpriseCommercialAccountingService.caseDetail(caseB.id, { scope: "organisation-snapshot" });
assert.equal(sibling.partner?.commitment, 300_000);
assert.equal(sibling.advantage?.commitment, 100_000);
await enterpriseCommercialAccountingService.voidRevenueSettlement(second.settlement.id, "Synthetic reversal", admin);
const reopened = await enterpriseCommercialAccountingService.caseDetail(caseA.id, { scope: "organisation-snapshot" });
assert.equal(reopened.status, "Partially Paid");
const rejected = await enterpriseCommercialAccountingService.submitRevenueSettlement(
  caseA.id,
  { amount: 10, settlementDate: "2026-05-03", idempotencyKey: `r06-${stamp}-4` },
  employee,
);
await enterpriseCommercialAccountingService.rejectRevenueSettlement(rejected.settlement.id, "Not accepted", admin);
const afterReject = await enterpriseCommercialAccountingService.caseDetail(caseA.id, { scope: "organisation-snapshot" });
assert.equal(afterReject.revenueSettled, 400_000);
const partnerSubmitted = await enterpriseCommercialAccountingService.submitPartnerSettlement(
  opportunity.id,
  { amount: 100_000, settlementDate: "2026-05-04", idempotencyKey: `r06-${stamp}-partner` },
  employee,
);
await assert.rejects(
  () => enterpriseCommercialAccountingService.postPartnerSettlement(partnerSubmitted.settlement.id, employee),
  (error: unknown) => (error as { code?: string }).code === "FORBIDDEN",
);
await enterpriseCommercialAccountingService.postPartnerSettlement(partnerSubmitted.settlement.id, admin);
await assert.rejects(
  () => enterpriseCommercialAccountingService.submitPartnerSettlement(
    opportunity.id,
    { amount: 250_000, settlementDate: "2026-05-04", idempotencyKey: `r06-${stamp}-partner-over` },
    employee,
  ),
  (error: unknown) => (error as { code?: string }).code === "OVER_SETTLEMENT",
);
const advantageSubmitted = await enterpriseCommercialAccountingService.submitAdvantageSettlement(
  opportunity.id,
  { amount: 40_000, settlementDate: "2026-05-04", idempotencyKey: `r06-${stamp}-advantage` },
  employee,
);
await enterpriseCommercialAccountingService.postAdvantageSettlement(advantageSubmitted.settlement.id, admin);
const afterObligations = await enterpriseCommercialAccountingService.caseDetail(caseA.id, { scope: "organisation-snapshot" });
assert.equal(afterObligations.partner?.outstanding, 200_000);
assert.equal(afterObligations.advantage?.outstanding, 60_000);
assert.equal(afterObligations.status, "Partially Paid");
const left = await enterpriseCommercialAccountingService.submitRevenueSettlement(
  caseB.id,
  { amount: 400_000, settlementDate: "2026-05-05", idempotencyKey: `r06-${stamp}-race-left` },
  employee,
);
const right = await enterpriseCommercialAccountingService.submitRevenueSettlement(
  caseB.id,
  { amount: 400_000, settlementDate: "2026-05-05", idempotencyKey: `r06-${stamp}-race-right` },
  employee,
);
const raced = await Promise.allSettled([
  enterpriseCommercialAccountingService.postRevenueSettlement(left.settlement.id, admin),
  enterpriseCommercialAccountingService.postRevenueSettlement(right.settlement.id, admin),
]);
const postedRace = raced.filter((result) => result.status === "fulfilled");
const rejectedRace = raced.filter((result) => result.status === "rejected");
assert.equal(postedRace.length, 1);
assert.equal(rejectedRace.length, 1);
assert.equal((rejectedRace[0].reason as { code?: string }).code, "OVER_SETTLEMENT");
const afterRace = await enterpriseCommercialAccountingService.caseDetail(caseB.id, { scope: "organisation-snapshot" });
assert.equal(afterRace.revenueSettled, 400_000);
const dealAfter = await db.enterpriseDeal.findUnique({ where: { id: dealA.id } });
assert.equal(dealAfter?.lifecycleStatus, "won");
assert.equal(Number(dealAfter?.fulfilledAmount), 10_000_000);
await assert.rejects(
  () => enterpriseCommercialAccountingService.adjustRevenue(
    caseA.id,
    { revisedCommissionPercent: 1, reason: "Too low" },
    admin,
  ),
  (error: unknown) => (error as { code?: string }).code === "ADJUSTMENT_BELOW_POSTED_REVENUE" || (error as { code?: string }).code === "ADJUSTMENT_BELOW_POSTED_PARTNER",
);
const invoiceCase = await db.enterpriseAccountingCase.create({
  data: {
    organizationId: org.id,
    dealId: (await makeDeal("C", "Lender C", 1000)).id,
    status: "open",
    confirmedBy: "employee-1",
    confirmedAt: now,
    createdBy: "employee-1",
    updatedBy: "employee-1",
    confirmedInvoiceAmount: new Prisma.Decimal(100),
  },
});
await assert.rejects(
  () => enterpriseCommercialAccountingService.submitRevenueSettlement(
    invoiceCase.id,
    { amount: 10, settlementDate: "2026-05-01", idempotencyKey: `r06-${stamp}-invoice` },
    employee,
  ),
  (error: unknown) => (error as { code?: string }).code === "INVOICE_MODE_CASE",
);
const preview = await enterpriseCommercialAccountingService.previewConversion(invoiceCase.id);
assert.equal(preview.eligible, true);
assert.equal(preview.settlementsCreated, 0);
const converted = await enterpriseCommercialAccountingService.approveConversion(invoiceCase.id, `r06-${stamp}-convert`, admin);
assert.equal(converted.replay, false);
const convertedAgain = await enterpriseCommercialAccountingService.approveConversion(invoiceCase.id, `r06-${stamp}-convert`, admin);
assert.equal(convertedAgain.replay, true);
const blocked = await db.enterpriseAccountingCase.create({
  data: {
    organizationId: org.id,
    dealId: (await makeDeal("D", "Lender D", 1000)).id,
    status: "open",
    confirmedBy: "employee-1",
    confirmedAt: now,
    createdBy: "employee-1",
    updatedBy: "employee-1",
    tdsAmount: new Prisma.Decimal(10),
  },
});
const blockedPreview = await enterpriseCommercialAccountingService.previewConversion(blocked.id);
assert.equal(blockedPreview.eligible, false);
const metrics = await enterpriseCommercialAccountingService.metrics({}, { scope: "organisation-snapshot" });
assert.equal(metrics.organisation.historical.invoiceReceiptsIncluded, false);
assert.equal(
  metrics.organisation.grossCommercialRevenue - beforeMetrics.organisation.grossCommercialRevenue,
  grossA + grossB,
);
assert.equal(
  (metrics.organisation.partnerPayoutCommitments ?? 0) - (beforeMetrics.organisation.partnerPayoutCommitments ?? 0),
  300_000,
);
assert.equal(
  (metrics.organisation.advantageCommitments ?? 0) - (beforeMetrics.organisation.advantageCommitments ?? 0),
  100_000,
);
assert.equal(
  (metrics.organisation.netCommercialRevenue ?? 0) - (beforeMetrics.organisation.netCommercialRevenue ?? 0),
  grossA + grossB - 300_000 - 100_000,
);
assert.ok(
  metrics.organisation.totalBusinessDisbursed - beforeMetrics.organisation.totalBusinessDisbursed >= 15_000_000,
);
await db.$disconnect();
console.log("R06_COMMERCIAL_DATABASE_PASS");
}

const databaseUrl = process.env.R06_TEST_DATABASE_URL;
if (!databaseUrl) {
  console.log("R06_DATABASE_SKIPPED");
} else {
  verifyDisposableDatabase(databaseUrl).catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
