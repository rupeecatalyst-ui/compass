/**
 * Governed journey release preparation — verify only.
 *
 * This does not publish, activate, migrate, or write.
 * It refuses production hosts and any database that is not the explicitly
 * supplied preparation target. Version numbers and row ids are reported as
 * observations. Approval is by product, security profile, and content.
 *
 * Operator sequence, after a separate production authorisation:
 * 1. Apply the five additive migrations in filename order. Do not edit them.
 * 2. Create the seven ROI profiles and seven commercial scoring profiles
 *    through the existing maker, checker, approve, and activate transitions.
 *    Match the approved scoring contract. Carry the approved ROI thresholds
 *    by product and security profile. Do not copy isolated row ids.
 * 3. Publish Home Loan through the existing draft, preview, and publish path.
 *    The published definition must contain the approved version-2 field set.
 * 4. Publish Home Loan Balance Transfer through the same path. The published
 *    definition must contain all sixteen approved fields, including age,
 *    residency, and property city. The local observation is version 3.
 *    Production may receive a different version number.
 * 5. Grant product authorisation on the existing employee profile
 *    (authorisedProductCodes). Do not import isolated employees.
 * 6. Exclude isolated customers, tasks, documents, and technical programmes.
 */
import { PrismaClient } from "@prisma/client";
import { existsSync } from "node:fs";
import {
  COMMERCIAL_SCORING_PROFILES,
  approvedCommercialScoringContract,
} from "@/lib/commercial-intelligence/scoring-configuration";
import {
  ROI_CATEGORY_CONFIGURATION_PROFILES,
  validateRoiCategoryThresholds,
} from "@/lib/lender-category-gate/roi-category-configuration";

const url = process.env.DATABASE_URL ?? "";
const forbidden = /supabase|pooler|hostinger|rupeecatalyst|vercel|amazonaws/i;
if (!url || forbidden.test(url) || !url.includes("127.0.0.1")) {
  throw new Error("Refusing to inspect a database that is not an explicit loopback preparation target.");
}

const prisma = new PrismaClient({ datasources: { db: { url } } });
const failures: string[] = [];

function fail(message: string) {
  failures.push(message);
  console.log(`FAIL ${message}`);
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((item) => canonical(item)).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value as object).sort().map((key) => `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

const migrations = [
  "20261207153000_roi_category_configuration",
  "20261207170000_roi_category_configuration_integrity",
  "20261216003000_roi_category_profile_coverage",
  "20261216120000_commercial_scoring_configuration",
  "20261216233000_enterprise_engine_tasks",
];

async function main() {
  const identity = await prisma.$queryRaw<Array<{ database: string; port: number }>>`
    SELECT current_database() AS database, inet_server_port() AS port
  `;
  if (Number(identity[0]?.port) === 5432) {
    throw new Error("Refusing the default PostgreSQL port.");
  }
  console.log(`TARGET ${identity[0]?.database} port ${identity[0]?.port}`);

  for (const migration of migrations) {
    const path = `prisma/migrations/${migration}/migration.sql`;
    console.log(`${existsSync(path) ? "MIGRATION_PRESENT" : "MIGRATION_MISSING"} ${migration}`);
    if (!existsSync(path)) fail(`missing ${migration}`);
  }

  const scoring = await prisma.commercialScoringConfiguration.findMany({ where: { isDeleted: false } });
  const activeScoring = scoring.filter((row) => row.lifecycleStatus === "active" && !row.simulationOnly && !row.labelledUnapproved);
  if (activeScoring.length !== COMMERCIAL_SCORING_PROFILES.length) {
    fail(`expected ${COMMERCIAL_SCORING_PROFILES.length} active scoring profiles, found ${activeScoring.length}`);
  }
  for (const profile of COMMERCIAL_SCORING_PROFILES) {
    const rows = activeScoring.filter((row) => row.productCode === profile.productCode && row.securityProfile === profile.securityProfile);
    const approved = approvedCommercialScoringContract(profile.productCode, profile.securityProfile);
    const same = rows.length === 1 && canonical(rows[0]?.scoringJson) === canonical(approved);
    console.log(`SCORING ${profile.productCode} ${profile.securityProfile} active=${rows.length} content=${same ? "approved" : "different"}`);
    if (!same) fail(`scoring content ${profile.productCode} ${profile.securityProfile}`);
  }
  const homeScoring = scoring.filter((row) => row.productCode === "HOME_LOAN" || row.productCode === "HOME_LOAN_BT");
  console.log(`SCORING_HOME_LOAN_ROWS ${homeScoring.length}`);
  if (homeScoring.length !== 0) fail("Home Loan scoring must remain outside the commercial scoring table");

  const roi = await prisma.roiCategoryConfiguration.findMany({ where: { isDeleted: false } });
  const activeRoi = roi.filter((row) => row.lifecycleStatus === "active" && !row.simulationOnly && !row.labelledUnapproved);
  if (activeRoi.length !== ROI_CATEGORY_CONFIGURATION_PROFILES.length) {
    fail(`expected ${ROI_CATEGORY_CONFIGURATION_PROFILES.length} active ROI profiles, found ${activeRoi.length}`);
  }
  for (const profile of ROI_CATEGORY_CONFIGURATION_PROFILES) {
    const rows = activeRoi.filter((row) => row.productCode === profile.productCode && row.securityProfile === profile.securityProfile);
    const validated = rows[0] ? validateRoiCategoryThresholds(rows[0].categoryAAtMost.toString(), rows[0].categoryBAtMost.toString()) : { ok: false as const };
    console.log(`ROI ${profile.productCode} ${profile.securityProfile} active=${rows.length} A=${rows[0]?.categoryAAtMost?.toString() ?? "-"} B=${rows[0]?.categoryBAtMost?.toString() ?? "-"} valid=${validated.ok}`);
    if (rows.length !== 1 || !validated.ok) fail(`ROI ${profile.productCode} ${profile.securityProfile}`);
  }

  const journeys = await prisma.enterpriseProductJourneyVersion.findMany({
    where: { lifecycle: "published", productCode: { in: ["home_loan", "home_loan_bt"] } },
    select: { productCode: true, versionNumber: true, definition: true },
  });
  for (const productCode of ["home_loan", "home_loan_bt"]) {
    const published = journeys.filter((row) => row.productCode === productCode);
    console.log(`JOURNEY ${productCode} published_rows=${published.length} observed_versions=${published.map((row) => row.versionNumber).join(",") || "none"}`);
    if (published.length !== 1) fail(`${productCode} must have one published journey`);
  }
  const hlbt = journeys.find((row) => row.productCode === "home_loan_bt");
  const hlbtText = JSON.stringify(hlbt?.definition ?? {});
  const required = ["assessment:borrower.ageYears", "assessment:borrower.residency", "propertyCity"];
  for (const field of required) {
    console.log(`HLBT_FIELD ${field} ${hlbtText.includes(field)}`);
    if (!hlbtText.includes(field)) fail(`published HLBT is missing ${field}`);
  }
  if (hlbtText.includes("currentRoi")) fail("published HLBT still contains currentRoi");

  const authorised = await prisma.$queryRaw<Array<{ employees: number }>>`
    SELECT count(*)::int AS employees
    FROM ecm_contacts
    WHERE role_profiles->'employee'->'authorisedProductCodes' IS NOT NULL
  `;
  console.log(`EMPLOYEE_PRODUCT_AUTHORISATION_PROFILES ${authorised[0]?.employees ?? 0}`);
  console.log("EMPLOYEE_PRODUCT_AUTHORISATION_AUTHORITY ecm_contacts.role_profiles.employee.authorisedProductCodes");
  console.log("RELEASE_EXCLUDES isolated customers, employees, tasks, documents, and technical programmes");

  if (failures.length > 0) {
    throw new Error(`Release verification failed (${failures.length}).`);
  }
  console.log("GOVERNED_RELEASE_VERIFY PASS");
  await prisma.$disconnect();
}

main().catch(async (error) => {
  console.error(error instanceof Error ? error.message : "Verification failed.");
  await prisma.$disconnect();
  process.exit(1);
});
