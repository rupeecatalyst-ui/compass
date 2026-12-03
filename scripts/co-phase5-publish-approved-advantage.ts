/**
 * Publishes the existing approved initial COMPASS Advantage schedule
 * on the disposable database only. Does not invent rates.
 */
import { readFileSync } from "node:fs";

const databaseUrl = "postgresql://postgres@127.0.0.1:54329/r06_commercial_test";
process.env.DATABASE_URL = databaseUrl;
process.env.DIRECT_URL = databaseUrl;
process.env.ENTERPRISE_PERSISTENCE_MODE = "prisma";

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
  const { buildApprovedInitialSchedule } = await import("../src/constants/compass-advantage/approved-initial.ts");
  const { createDraftVersion, saveDraftSchedule, publishSchedule } = await import(
    "../server/services/compass-advantage/compass-advantage-commercial.service.ts"
  );
  const db = new PrismaClient();
  const identity = await db.$queryRaw<Array<{ name: string; port: number }>>`
    SELECT current_database() AS name, inet_server_port()::int AS port
  `;
  if (identity[0]?.name !== "r06_commercial_test" || Number(identity[0]?.port) !== 54329) {
    throw new Error("Connected database is not the disposable target");
  }
  const session = JSON.parse(readFileSync("C:/Users/abhir/AppData/Local/c1-phase3-session.json", "utf8")) as {
    email: string;
  };
  const actorUser = await db.user.findUnique({ where: { email: session.email }, select: { id: true, role: true } });
  if (!actorUser || actorUser.role !== "SUPER_ADMIN") throw new Error("Disposable super admin is missing");
  const org = await db.organization.findUnique({ where: { slug: "rupee-catalyst" }, select: { id: true } });
  if (!org) throw new Error("Disposable organisation is missing");
  const actor = { userId: actorUser.id, label: "phase5-disposable" };
  const approved = buildApprovedInitialSchedule("HOME_LOAN");
  const draft = await createDraftVersion({
    organizationId: org.id,
    productCode: "HOME_LOAN",
    actor,
    reason: approved.changeReason,
  });
  await saveDraftSchedule({
    organizationId: org.id,
    scheduleId: draft.id,
    advantageActive: approved.advantageActive,
    changeReason: approved.changeReason,
    ranges: approved.ranges,
    actor,
  });
  const published = await publishSchedule({
    organizationId: org.id,
    scheduleId: draft.id,
    effectiveFrom: new Date(),
    changeReason: approved.changeReason,
    actor,
  });
  console.log(JSON.stringify({
    productCode: published.productCode,
    status: published.status,
    advantageActive: published.advantageActive,
    rangeCount: published.ranges.length,
    percentageRate: published.ranges[0]?.percentageRate ?? null,
  }));
  await db.$disconnect();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "approved schedule publication failed");
  process.exit(1);
});
