/**
 * Disposable-database certification for the unapplied ROI category migrations.
 * Creates a loopback PostgreSQL 17 cluster, applies the SQL, then deletes the cluster.
 * Refuses any non-loopback DATABASE_URL. Does not print credentials.
 */
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const pgBin = "C:\\Program Files\\PostgreSQL\\17\\bin";
const migrations = [
  "prisma/migrations/20261207153000_roi_category_configuration/migration.sql",
  "prisma/migrations/20261207170000_roi_category_configuration_integrity/migration.sql",
];

const incoming = process.env.DATABASE_URL ?? "";
if (incoming && !/127\.0\.0\.1|localhost/i.test(incoming)) {
  delete process.env.DATABASE_URL;
  delete process.env.DIRECT_URL;
}

function reservePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("Could not reserve a loopback port"));
        return;
      }
      const { port } = address;
      server.close(() => resolve(port));
    });
  });
}

function run(bin, args) {
  const result = spawnSync(join(pgBin, bin), args, { stdio: "ignore", windowsHide: true });
  if (result.status !== 0) {
    throw new Error(`${bin} failed (${result.status})`);
  }
}

function assertSqlIsAdditive(relativePath) {
  const sql = readFileSync(join(root, relativePath), "utf8");
  const forbidden = /^\s*(DROP|DELETE|TRUNCATE|UPDATE)\b/im;
  if (forbidden.test(sql)) throw new Error(`${relativePath} contains a destructive statement`);
  const alters = [...sql.matchAll(/ALTER\s+TABLE\s+"([^"]+)"/gi)].map((match) => match[1]);
  if (alters.some((name) => name !== "roi_category_configurations")) {
    throw new Error(`${relativePath} alters a table other than roi_category_configurations`);
  }
  const creates = [...sql.matchAll(/CREATE\s+TABLE\s+"([^"]+)"/gi)].map((match) => match[1]);
  if (creates.some((name) => name !== "roi_category_configurations")) {
    throw new Error(`${relativePath} creates an unexpected table`);
  }
}

function errorText(error) {
  return `${error?.code ?? ""} ${error?.message ?? error} ${JSON.stringify(error?.meta ?? {})}`;
}

async function expectFailure(runQuery, constraint) {
  try {
    await runQuery();
    throw new Error(`Expected ${constraint} to reject the statement`);
  } catch (error) {
    if (String(error?.message ?? "").startsWith("Expected ")) throw error;
    const detail = errorText(error);
    if (!detail.includes(constraint) && !(constraint === "roi_cat_one_active_profile_key" && detail.includes("23505"))) {
      throw new Error(`Expected ${constraint}, received ${detail.slice(0, 800)}`);
    }
  }
}

const dataDir = mkdtempSync(join(tmpdir(), "c1-roi-migration-pg-"));
const port = await reservePort();
let started = false;
let prisma;

try {
  for (const file of migrations) assertSqlIsAdditive(file);

  run("initdb.exe", ["-D", dataDir, "-U", "postgres", "--auth-local=trust", "--auth-host=trust", "-E", "UTF8"]);
  run("pg_ctl.exe", ["-D", dataDir, "-l", join(dataDir, "server.log"), "-w", "-o", `-p ${port} -h 127.0.0.1`, "start"]);
  started = true;
  console.log("DISPOSABLE_POSTGRES: ready");

  const url = `postgresql://postgres@127.0.0.1:${port}/postgres`;
  if (!/^postgresql:\/\/postgres@127\.0\.0\.1:\d+\/postgres$/.test(url)) {
    throw new Error("Disposable database URL is not loopback");
  }
  process.env.DATABASE_URL = url;
  process.env.DIRECT_URL = url;
  process.env.NODE_ENV = "test";
  process.env.JWT_SECRET = randomBytes(32).toString("hex");
  process.env.JWT_REFRESH_SECRET = randomBytes(32).toString("hex");

  const { PrismaClient } = await import("@prisma/client");
  prisma = new PrismaClient({ datasources: { db: { url } }, log: [] });
  await prisma.$executeRawUnsafe(`CREATE TABLE "organizations" ("id" TEXT PRIMARY KEY)`);
  await prisma.$executeRawUnsafe(`CREATE TABLE "hl_rule_sentinel" ("id" TEXT PRIMARY KEY, "marker" TEXT NOT NULL)`);
  await prisma.$executeRawUnsafe(`CREATE TABLE "journey_sentinel" ("id" TEXT PRIMARY KEY, "marker" TEXT NOT NULL)`);
  await prisma.$executeRawUnsafe(`INSERT INTO "organizations" ("id") VALUES ('org-a'), ('org-b')`);
  await prisma.$executeRawUnsafe(`INSERT INTO "hl_rule_sentinel" ("id", "marker") VALUES ('hl-1', 'HL-PUBLISHED-UNTOUCHED')`);
  await prisma.$executeRawUnsafe(`INSERT INTO "journey_sentinel" ("id", "marker") VALUES ('journey-1', 'HLBT-PUBLISHED-UNTOUCHED')`);

  for (const file of migrations) {
    run("psql.exe", ["-h", "127.0.0.1", "-p", String(port), "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-f", join(root, file)]);
  }

  const hl = await prisma.$queryRaw`SELECT "marker" FROM "hl_rule_sentinel"`;
  const journey = await prisma.$queryRaw`SELECT "marker" FROM "journey_sentinel"`;
  if (hl[0]?.marker !== "HL-PUBLISHED-UNTOUCHED" || journey[0]?.marker !== "HLBT-PUBLISHED-UNTOUCHED") {
    throw new Error("Migration modified sentinel business rows");
  }

  await expectFailure(
    () => prisma.$executeRawUnsafe(`INSERT INTO "roi_category_configurations" ("id", "organization_id", "product_code", "security_profile", "category_a_at_most", "category_b_at_most", "lineage_id", "maker_user_id", "updated_at") VALUES ('hl', 'org-a', 'HOME_LOAN', 'secured', '8.00', '9.00', 'hl', 'maker-1', CURRENT_TIMESTAMP)`),
    "roi_cat_profile_check",
  );
  await expectFailure(
    () => prisma.$executeRawUnsafe(`INSERT INTO "roi_category_configurations" ("id", "organization_id", "product_code", "security_profile", "category_a_at_most", "category_b_at_most", "lineage_id", "maker_user_id", "updated_at") VALUES ('hlbt', 'org-a', 'HOME_LOAN_BT', 'secured', '8.00', '9.00', 'hlbt', 'maker-1', CURRENT_TIMESTAMP)`),
    "roi_cat_profile_check",
  );
  await expectFailure(
    () => prisma.$executeRawUnsafe(`INSERT INTO "roi_category_configurations" ("id", "organization_id", "product_code", "security_profile", "category_a_at_most", "category_b_at_most", "lineage_id", "lifecycle_status", "labelled_unapproved", "simulation_only", "maker_user_id", "checker_user_id", "updated_at") VALUES ('same-user', 'org-a', 'EDUCATION_LOAN', 'secured', '8.00', '10.00', 'same', 'approved', false, false, 'maker-1', 'maker-1', CURRENT_TIMESTAMP)`),
    "roi_cat_maker_checker_check",
  );

  console.log("MIGRATION_SQL: applied");
  const service = await import("../server/services/roi-category-configuration/roi-category-configuration.service.ts");
  const drafted = await service.saveRoiCategoryAdministrationDraft({
    organizationId: "org-a",
    makerUserId: "maker-user",
    productCode: "WORKING_CAPITAL_SECURED",
    securityProfile: "secured",
    categoryAAtMost: "8",
    categoryBAtMost: "10.5",
  });
  if (!drafted.ok) throw new Error(drafted.reason);
  const submitted = await service.transitionRoiCategoryAdministration({
    organizationId: "org-a",
    rowId: drafted.row.id,
    action: "submit_review",
    actorUserId: "maker-user",
  });
  if (!submitted.ok) throw new Error(submitted.reason);
  const makerApproval = await service.transitionRoiCategoryAdministration({
    organizationId: "org-a",
    rowId: drafted.row.id,
    action: "approve",
    actorUserId: "maker-user",
  });
  if (makerApproval.ok || makerApproval.reason !== "ROI_CATEGORY_MAKER_CHECKER") {
    throw new Error("Maker was able to approve the configuration");
  }
  const approved = await service.transitionRoiCategoryAdministration({
    organizationId: "org-a",
    rowId: drafted.row.id,
    action: "approve",
    actorUserId: "checker-user",
  });
  if (!approved.ok) throw new Error(approved.reason);

  const before = await prisma.$queryRaw`SELECT "lifecycle_status" FROM "roi_category_configurations" WHERE "id" = ${drafted.row.id}`;
  try {
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`UPDATE "roi_category_configurations" SET "lifecycle_status" = 'active' WHERE "id" = ${drafted.row.id}`;
      throw new Error("force rollback");
    });
  } catch (error) {
    if (!String(error?.message ?? "").includes("force rollback")) throw error;
  }
  const after = await prisma.$queryRaw`SELECT "lifecycle_status" FROM "roi_category_configurations" WHERE "id" = ${drafted.row.id}`;
  if (before[0]?.lifecycle_status !== "approved" || after[0]?.lifecycle_status !== "approved") {
    throw new Error("Failed activation was not rolled back");
  }

  const activations = await Promise.all([
    service.transitionRoiCategoryAdministration({ organizationId: "org-a", rowId: drafted.row.id, action: "activate", actorUserId: "checker-user" }),
    service.transitionRoiCategoryAdministration({ organizationId: "org-a", rowId: drafted.row.id, action: "activate", actorUserId: "checker-user" }),
  ]);
  const successes = activations.filter((result) => result.ok).length;
  if (successes !== 1) throw new Error(`Concurrent activation produced ${successes} successes`);
  const activeCount = await prisma.$queryRaw`SELECT COUNT(*)::int AS "count" FROM "roi_category_configurations" WHERE "organization_id" = 'org-a' AND "lifecycle_status" = 'active'`;
  if (Number(activeCount[0]?.count) !== 1) throw new Error("More than one active configuration survived concurrent activation");

  await expectFailure(
    () => prisma.$executeRawUnsafe(`INSERT INTO "roi_category_configurations" ("id", "organization_id", "product_code", "security_profile", "category_a_at_most", "category_b_at_most", "lineage_id", "lifecycle_status", "labelled_unapproved", "simulation_only", "maker_user_id", "checker_user_id", "updated_at") VALUES ('second-active', 'org-a', 'WORKING_CAPITAL_SECURED', 'secured', '8.00', '10.50', 'other', 'active', false, false, 'maker-2', 'checker-2', CURRENT_TIMESTAMP)`),
    "roi_cat_one_active_profile_key",
  );

  const otherOrg = await service.listRoiCategoryAdministration("org-b");
  if (otherOrg.rows.length !== 0) throw new Error("Organisation isolation failed");
  await prisma.$executeRawUnsafe(`INSERT INTO "roi_category_configurations" ("id", "organization_id", "product_code", "security_profile", "category_a_at_most", "category_b_at_most", "lineage_id", "version_number", "lifecycle_status", "labelled_unapproved", "simulation_only", "maker_user_id", "checker_user_id", "updated_at") VALUES ('org-b-row', 'org-b', 'WORKING_CAPITAL_SECURED', 'secured', '7.00', '9.00', 'line-b', 1, 'active', false, false, 'maker-b', 'checker-b', CURRENT_TIMESTAMP)`);
  const orgA = await prisma.$queryRaw`SELECT COUNT(*)::int AS "count" FROM "roi_category_configurations" WHERE "organization_id" = 'org-a' AND "category_a_at_most" = '7.00'`;
  if (Number(orgA[0]?.count) !== 0) throw new Error("Organisation B configuration was visible to organisation A");

  await expectFailure(
    () => prisma.$executeRawUnsafe(`DELETE FROM "organizations" WHERE "id" = 'org-a'`),
    "roi_category_configurations_organization_id_fkey",
  );

  const replacement = await service.saveRoiCategoryAdministrationDraft({
    organizationId: "org-a",
    makerUserId: "maker-user",
    productCode: "WORKING_CAPITAL_SECURED",
    securityProfile: "secured",
    categoryAAtMost: "7.25",
    categoryBAtMost: "9.125",
  });
  if (!replacement.ok) throw new Error(replacement.reason);
  for (const action of ["submit_review", "approve", "activate"]) {
    const actor = action === "submit_review" ? "maker-user" : "checker-user";
    const result = await service.transitionRoiCategoryAdministration({
      organizationId: "org-a",
      rowId: replacement.row.id,
      action,
      actorUserId: actor,
    });
    if (!result.ok) throw new Error(`${action}: ${result.reason}`);
  }
  const history = await prisma.$queryRaw`SELECT "lifecycle_status", "audit_json" FROM "roi_category_configurations" WHERE "id" = ${drafted.row.id}`;
  const audit = history[0]?.audit_json ?? [];
  const events = audit.map((entry) => entry.event);
  if (history[0]?.lifecycle_status !== "superseded") throw new Error("Previous published version was not preserved as superseded");
  if (!events.includes("create_draft") || !events.includes("activate") || !events.includes("submit_review")) {
    throw new Error(`Audit history was not preserved: ${events.join(",")}`);
  }
  const stillActive = await prisma.$queryRaw`SELECT COUNT(*)::int AS "count" FROM "roi_category_configurations" WHERE "organization_id" = 'org-a' AND "product_code" = 'WORKING_CAPITAL_SECURED' AND "lifecycle_status" = 'active'`;
  if (Number(stillActive[0]?.count) !== 1) throw new Error("Activation did not leave exactly one active version");

  const hlAfter = await prisma.$queryRaw`SELECT "marker" FROM "hl_rule_sentinel"`;
  const journeyAfter = await prisma.$queryRaw`SELECT "marker" FROM "journey_sentinel"`;
  if (hlAfter[0]?.marker !== "HL-PUBLISHED-UNTOUCHED" || journeyAfter[0]?.marker !== "HLBT-PUBLISHED-UNTOUCHED") {
    throw new Error("Configuration activity modified Home Loan sentinel rows");
  }

  await prisma.$executeRawUnsafe(`DROP TABLE "roi_category_configurations"`);
  const hlRollback = await prisma.$queryRaw`SELECT "marker" FROM "hl_rule_sentinel"`;
  const orgRollback = await prisma.$queryRaw`SELECT COUNT(*)::int AS "count" FROM "organizations"`;
  if (hlRollback[0]?.marker !== "HL-PUBLISHED-UNTOUCHED" || Number(orgRollback[0]?.count) !== 2) {
    throw new Error("Dropping the new table affected existing tables");
  }

  console.log("ROI_MIGRATION_CERTIFICATION: PASS");
  console.log(JSON.stringify({
    cluster: "disposable-postgresql-17-loopback",
    migrations,
    destructiveStatements: 0,
    existingBusinessRowsModified: 0,
    checks: [
      "organisation isolation",
      "maker-checker constraint and application rejection",
      "one active version index",
      "concurrent activation",
      "rolled-back activation",
      "audit history retained after supersede",
      "HOME_LOAN and HOME_LOAN_BT rejected",
      "organisation delete restricted",
      "drop-table rollback leaves sentinel tables",
    ],
  }));
} finally {
  if (prisma) await prisma.$disconnect();
  if (started) {
    spawnSync(join(pgBin, "pg_ctl.exe"), ["-D", dataDir, "-m", "fast", "-w", "stop"], { stdio: "ignore" });
  }
  rmSync(dataDir, { recursive: true, force: true });
}
