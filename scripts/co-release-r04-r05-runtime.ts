/**
 * Disposable R04/R05 runtime checks.
 * Refuses any database that is not r06_commercial_test on port 54329.
 */
import assert from "node:assert/strict";

const databaseUrl = process.env.R06_TEST_DATABASE_URL;
if (!databaseUrl) {
  console.log("R04_R05_DATABASE_SKIPPED");
  process.exit(0);
}

const target = new URL(databaseUrl);
if (
  !["127.0.0.1", "localhost"].includes(target.hostname) ||
  target.port === "5432" ||
  target.port === "" ||
  !target.pathname.toLowerCase().includes("r06_commercial_test")
) {
  throw new Error("Refusing a database that is not the disposable R06 target");
}

process.env.DATABASE_URL = databaseUrl;
process.env.DIRECT_URL = databaseUrl;
if (!process.env.NODE_ENV) process.env.NODE_ENV = "test";

async function main() {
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

  const { PrismaClient } = await import("@prisma/client");
  const { enterpriseDealService } = await import(
    "../server/services/enterprise-deal/enterprise-deal.service.ts"
  );
  const { lockDealForAccountingBoundary } = await import(
    "../server/repositories/enterprise-deal/enterprise-deal.repository.ts"
  );
  const db = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  const identity = await db.$queryRaw<Array<{ name: string; port: number }>>`
    SELECT current_database() AS name, inet_server_port()::int AS port
  `;
  const connected = identity[0];
  if (!connected || connected.name !== "r06_commercial_test" || Number(connected.port) !== 54329) {
    await db.$disconnect();
    throw new Error("Connected database is not the disposable R06 target");
  }
  console.log(`R04_R05_DATABASE_TARGET ${connected.name} port ${connected.port}`);

  const stamp = Date.now().toString();
  const org = await db.organization.findUniqueOrThrow({ where: { slug: "rupee-catalyst" } });
  const opportunity = await db.enterpriseOpportunity.findFirstOrThrow({
    where: { organizationId: org.id, isDeleted: false },
    select: { id: true },
  });
  const actor = await db.user.findFirstOrThrow({
    where: { role: "ADMIN" },
    select: { id: true },
  });
  const category = await db.enterpriseLenderCategory.create({
    data: {
      organizationId: org.id,
      code: `PRE-${stamp}`,
      label: "Preflight category",
      createdBy: actor.id,
      modifiedBy: actor.id,
      updatedAt: new Date(),
    },
  });

  async function makeLender(suffix: string) {
    return db.enterpriseLender.create({
      data: {
        organizationId: org.id,
        categoryId: category.id,
        code: `L${suffix}-${stamp}`,
        label: `Synthetic lender ${suffix}`,
        institutionCategory: "bank",
        createdBy: actor.id,
        modifiedBy: actor.id,
        updatedAt: new Date(),
      },
    });
  }

  const lenderA = await makeLender("A");
  const lenderB = await makeLender("B");
  const lenderC = await makeLender("C");
  const lenderD = await makeLender("D");

  const eligible = await enterpriseDealService.createDeal(
    {
      opportunityId: opportunity.id,
      lenderId: lenderA.id,
      productFamily: "lending",
      grossStage: "identified",
    },
    actor.id,
  );
  assert.equal(eligible.lenderProgramId ?? null, null);

  const duplicate = await enterpriseDealService.createDeal(
    {
      opportunityId: opportunity.id,
      lenderId: lenderA.id,
      productFamily: "lending",
      grossStage: "identified",
    },
    actor.id,
  );
  assert.equal(duplicate.id, eligible.id);

  await assert.rejects(
    () =>
      enterpriseDealService.createDeal(
        {
          opportunityId: opportunity.id,
          lenderId: lenderB.id,
          lenderProgramId: `missing-${stamp}`,
          productFamily: "lending",
          grossStage: "identified",
        },
        actor.id,
      ),
    /lenderProgramId must belong to the selected Lender/,
  );

  const sibling = await enterpriseDealService.createDeal(
    {
      opportunityId: opportunity.id,
      lenderId: lenderB.id,
      productFamily: "lending",
      grossStage: "identified",
    },
    actor.id,
  );
  const cancelled = await enterpriseDealService.transitionDeal(eligible.id, {
    rowVersion: eligible.rowVersion,
    actorUserId: actor.id,
    toGrossStage: eligible.grossStage,
    toLifecycleStatus: "cancelled",
    reason: "Synthetic eligible cancellation",
  });
  assert.equal(cancelled.lifecycleStatus, "cancelled");

  const now = new Date();
  await db.enterpriseAccountingCase.create({
    data: {
      organizationId: org.id,
      dealId: sibling.id,
      status: "open",
      confirmedBy: actor.id,
      confirmedAt: now,
      createdBy: actor.id,
      updatedBy: actor.id,
      updatedAt: now,
    },
  });
  const siblingBefore = await db.enterpriseDeal.findUniqueOrThrow({ where: { id: sibling.id } });
  await assert.rejects(
    () =>
      enterpriseDealService.transitionDeal(sibling.id, {
        rowVersion: siblingBefore.rowVersion,
        actorUserId: actor.id,
        toGrossStage: siblingBefore.grossStage,
        toLifecycleStatus: "cancelled",
        reason: "Must not cancel an Accounting-linked Deal",
      }),
    /Accounting Case cannot be cancelled/,
  );
  const siblingAfter = await db.enterpriseDeal.findUniqueOrThrow({ where: { id: sibling.id } });
  assert.equal(siblingAfter.lifecycleStatus, "active");
  assert.equal(siblingAfter.rowVersion, siblingBefore.rowVersion);
  const eligibleAfter = await db.enterpriseDeal.findUniqueOrThrow({ where: { id: eligible.id } });
  assert.equal(eligibleAfter.lifecycleStatus, "cancelled");

  const disbursed = await enterpriseDealService.createDeal(
    {
      opportunityId: opportunity.id,
      lenderId: lenderC.id,
      productFamily: "lending",
      grossStage: "identified",
    },
    actor.id,
  );
  const disbursedRow = await db.enterpriseDeal.update({
    where: { id: disbursed.id },
    data: { grossStage: "disbursed" },
  });
  await assert.rejects(
    () =>
      enterpriseDealService.transitionDeal(disbursed.id, {
        rowVersion: disbursedRow.rowVersion,
        actorUserId: actor.id,
        toGrossStage: "disbursed",
        toLifecycleStatus: "cancelled",
      }),
    /cannot be cancelled/,
  );

  const raceDeal = await enterpriseDealService.createDeal(
    {
      opportunityId: opportunity.id,
      lenderId: lenderD.id,
      productFamily: "lending",
      grossStage: "identified",
    },
    actor.id,
  );
  const raceResults = await Promise.allSettled([
    enterpriseDealService.transitionDeal(raceDeal.id, {
      rowVersion: raceDeal.rowVersion,
      actorUserId: actor.id,
      toGrossStage: raceDeal.grossStage,
      toLifecycleStatus: "cancelled",
      reason: "Race with Accounting",
    }),
    db.$transaction(async (tx) => {
      await lockDealForAccountingBoundary(tx, {
        organizationId: org.id,
        dealId: raceDeal.id,
        intent: "accounting",
      });
      return tx.enterpriseAccountingCase.create({
        data: {
          organizationId: org.id,
          dealId: raceDeal.id,
          status: "open",
          confirmedBy: actor.id,
          confirmedAt: now,
          createdBy: actor.id,
          updatedBy: actor.id,
          updatedAt: now,
        },
      });
    }),
  ]);
  const raceRow = await db.enterpriseDeal.findUniqueOrThrow({ where: { id: raceDeal.id } });
  const raceCase = await db.enterpriseAccountingCase.findFirst({ where: { dealId: raceDeal.id } });
  const cancelledAndLinked = raceRow.lifecycleStatus === "cancelled" && raceCase != null;
  assert.equal(cancelledAndLinked, false);
  assert.equal(raceResults.some((result) => result.status === "fulfilled"), true);

  console.log("R04_R05_RUNTIME_PASS");
  await db.$disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
