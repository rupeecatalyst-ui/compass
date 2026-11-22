/**
 * Phase 3A foundation checks on the disposable loopback database only.
 * Run: node --import tsx --conditions react-server scripts/co-mf-investments-phase3a-db-verify.ts
 */
import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { URL } from "node:url";
import { COMPASS_ACTIVE_PRODUCT_CODES } from "../src/constants/compass-customer-gateway/product-registry";

const passwordFile = "C:\\Users\\abhir\\AppData\\Local\\Temp\\c1-mf-pgpw.txt";
if (!existsSync(passwordFile)) {
  console.error("FAIL isolated database password file is missing");
  process.exit(1);
}
const password = readFileSync(passwordFile, "utf8").trim();
const databaseUrl = `postgresql://mfverify:${encodeURIComponent(password)}@127.0.0.1:55432/mf_phase1`;
const parsed = new URL(databaseUrl);
if (parsed.hostname !== "127.0.0.1" || parsed.port !== "55432" || parsed.pathname !== "/mf_phase1") {
  console.error("FAIL refusing database that is not the disposable loopback instance");
  process.exit(1);
}
process.env.DATABASE_URL = databaseUrl;
process.env.DIRECT_URL = databaseUrl;
process.env.ENTERPRISE_PERSISTENCE_MODE = "prisma";
process.env.JWT_SECRET = "mf-phase3a-isolated-test-jwt-secret-32";
process.env.JWT_REFRESH_SECRET = "mf-phase3a-isolated-test-refresh-secret-32";

const failures: string[] = [];
function check(name: string, ok: boolean) {
  if (!ok) failures.push(name);
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
}

async function main() {
  const { prisma } = await import("../server/lib/prisma");
  const identity = await prisma.$queryRawUnsafe<Array<{ db: string; port: number }>>(
    "SELECT current_database() AS db, inet_server_port() AS port",
  );
  if (identity[0]?.db !== "mf_phase1" || Number(identity[0]?.port) !== 55432) {
    console.error("FAIL database identity");
    process.exit(1);
  }
  check("database identity is the isolated instance", true);
  const migrated = spawnSync("npx", ["prisma", "migrate", "deploy"], { env: process.env, shell: true, stdio: "inherit" });
  if (migrated.status !== 0) process.exit(1);

  const { investmentCaseService, InvestmentAccessError } = await import(
    "../server/services/enterprise-investments/investment-case.service"
  );
  const { clearPilotOrganizationCache } = await import("../server/repositories/ecm/organization.repository");
  clearPilotOrganizationCache();

  const rm = await prisma.user.findUniqueOrThrow({ where: { email: "mf-rm@example.test" } });
  const supervisor = await prisma.user.findUniqueOrThrow({ where: { email: "mf-supervisor@example.test" } });
  const stranger = await prisma.user.findUniqueOrThrow({ where: { email: "mf-stranger@example.test" } });
  const admin = await prisma.user.findUniqueOrThrow({ where: { email: "mf-admin@example.test" } });
  const superAdmin = await prisma.user.findUniqueOrThrow({ where: { email: "mf-super@example.test" } });
  const pilot = await prisma.organization.findUniqueOrThrow({ where: { slug: "rupee-catalyst" } });
  const actor = { userId: rm.id, role: "ANALYST" as const, email: rm.email };
  const adminActor = { userId: admin.id, role: "ADMIN" as const, email: admin.email };
  const before = {
    opportunities: await prisma.enterpriseOpportunity.count(),
    deals: await prisma.enterpriseDeal.count(),
  };
  check("public COMPASS products exclude mutual funds", !COMPASS_ACTIVE_PRODUCT_CODES.some((code) => code.includes("mutual")));

  const preview = await investmentCaseService.previewGovernedJourney(actor);
  const journeyRow = await prisma.enterpriseProductJourney.findFirst({
    where: { productCode: "mutual_fund_discovery" },
    include: { versions: true },
  });
  check(
    "journey draft is registered and unpublished",
    preview.published === false &&
      preview.publiclyEnabled === false &&
      preview.bookRevision > 0 &&
      journeyRow?.publiclyEnabled === false &&
      journeyRow.effectiveVersionNumber == null &&
      journeyRow.versions.length === 0,
  );
  check("governed draft keeps the discovery questions", preview.journey.fields.some((field) => field.fieldId === "riskProfile" && field.required));

  const answers = {
    mobile: "9000000166",
    fullName: "Synthetic Phase Three",
    email: "phase3a@example.test",
    objective: "wealth_creation",
    contributionMode: "both",
    amount: "100000",
    sipAmount: "5000",
    horizon: "7 years",
    riskProfile: "moderate",
    lossAbsorption: "Can continue after a fall",
    liquidityNeeds: "No withdrawal planned",
    experience: "Existing mutual fund SIP",
    consentPersonalData: "yes",
    consentCommunication: "yes",
    consentDisclosures: "yes",
  };
  const opened = await investmentCaseService.ensureFromJourney({
    actor,
    name: answers.fullName,
    mobile: answers.mobile,
    answers,
    submissionKey: "mf-phase3a-submission",
    ownerName: "MF RM",
  });
  check("case stores journey generation 2", opened.case.journeyVersion === 2);

  const first = await investmentCaseService.recordSuitability({
    caseId: opened.case.id,
    actor,
    objective: "wealth_creation",
    horizon: "7 years",
    riskProfile: "moderate",
    liquidityNeeds: "No withdrawal planned",
    investmentExperience: "Existing mutual fund SIP",
    rationale: "Synthetic suitability. Methodology remains unapproved.",
    answers: { lossAbsorption: "Can continue after a fall", experience: "Existing mutual fund SIP" },
  });
  const second = await investmentCaseService.recordSuitability({
    caseId: opened.case.id,
    actor,
    objective: "wealth_creation",
    horizon: "7 years",
    riskProfile: "moderate",
    liquidityNeeds: "No withdrawal planned",
    investmentExperience: "Existing mutual fund SIP",
    rationale: "Second version remains pending.",
    answers: { lossAbsorption: "Can continue after a fall" },
  });
  const storedAnswers = first.answers as Record<string, string>;
  check(
    "assessment stays pending and keeps the answer set",
    first.status === "assessment_pending_policy" &&
      second.status === "assessment_pending_policy" &&
      second.version === first.version + 1 &&
      storedAnswers.riskProfile === "moderate" &&
      storedAnswers.lossAbsorption === "Can continue after a fall" &&
      first.sourceJourneyVersion != null &&
      Boolean(first.sourceJourneyHash),
  );
  const assessmentCount = await prisma.enterpriseInvestmentSuitabilityAssessment.count({ where: { caseId: opened.case.id } });
  check("prior assessment version remains", assessmentCount >= 2);

  let rmSchemeBlocked = false;
  try {
    await investmentCaseService.registerInactiveScheme({
      actor,
      schemeCode: "SYNTHETIC-PHASE3A",
      schemeName: "Synthetic phase 3A scheme",
    });
  } catch (error) {
    rmSchemeBlocked = error instanceof InvestmentAccessError;
  }
  const scheme = await investmentCaseService.registerInactiveScheme({
    actor: adminActor,
    schemeCode: "SYNTHETIC-PHASE3A",
    schemeName: "Synthetic phase 3A scheme",
  });
  check(
    "only an administrator can register an unapproved inactive scheme",
    rmSchemeBlocked && scheme.approvalStatus === "unapproved" && scheme.schemeStatus === "inactive",
  );
  const recommendable = await investmentCaseService.listRecommendableSchemes();
  check("registered scheme is not recommendable", !recommendable.some((row) => row.schemeCode === "SYNTHETIC-PHASE3A"));

  const unknownDraft = await investmentCaseService.addDraftRecommendation({
    caseId: opened.case.id,
    actor,
    rationale: "Unknown scheme draft.",
    suitabilityAssessmentId: second.id,
    lines: [
      { schemeReference: "NOT-A-REGISTERED-SCHEME", schemeLabel: "Free text", allocationAmount: "100000", allocationPercent: "100", investmentMode: "lump_sum", rationale: "Draft" },
    ],
  });
  let unknownBlocked = false;
  try {
    await investmentCaseService.submitRecommendation({
      caseId: opened.case.id,
      recommendationId: unknownDraft.recommendation.id,
      actor,
    });
  } catch {
    unknownBlocked = true;
  }
  const unknownAfter = await prisma.enterpriseInvestmentRecommendation.findUnique({ where: { id: unknownDraft.recommendation.id } });
  check("unknown scheme reference cannot be submitted", unknownBlocked && unknownAfter?.status === "draft");

  const knownDraft = await investmentCaseService.addDraftRecommendation({
    caseId: opened.case.id,
    actor,
    rationale: "Registered but unapproved scheme.",
    suitabilityAssessmentId: second.id,
    lines: [
      { schemeReference: "SYNTHETIC-PHASE3A", schemeLabel: "Synthetic phase 3A scheme", allocationAmount: "60000", allocationPercent: "60", investmentMode: "lump_sum", rationale: "Draft lump sum" },
      { schemeReference: "SYNTHETIC-PHASE3A", schemeLabel: "Synthetic phase 3A scheme", allocationAmount: "3000", allocationPercent: "60", investmentMode: "sip", rationale: "Draft SIP" },
    ],
  });
  const submitted = await investmentCaseService.submitRecommendation({
    caseId: opened.case.id,
    recommendationId: knownDraft.recommendation.id,
    actor,
  });
  check("registered scheme code can be submitted while unapproved", submitted?.status === "submitted_for_approval");

  let implicitAdminBlocked = false;
  try {
    await investmentCaseService.decideRecommendation({
      caseId: opened.case.id,
      recommendationId: knownDraft.recommendation.id,
      decision: "approved",
      actor: adminActor,
    });
  } catch (error) {
    implicitAdminBlocked = error instanceof InvestmentAccessError;
  }
  await investmentCaseService.grantRecommendationApprover({
    actor: { userId: superAdmin.id, role: "SUPER_ADMIN" },
    userId: admin.id,
    organizationId: pilot.id,
  });
  let methodologyBlocked = false;
  try {
    await investmentCaseService.decideRecommendation({
      caseId: opened.case.id,
      recommendationId: knownDraft.recommendation.id,
      decision: "approved",
      actor: adminActor,
    });
  } catch (error) {
    methodologyBlocked = error instanceof Error && error.message.includes("suitability and distribution framework");
  }
  const stillSubmitted = await prisma.enterpriseInvestmentRecommendation.findUnique({ where: { id: knownDraft.recommendation.id } });
  check(
    "approval stays blocked without methodology and an active scheme",
    implicitAdminBlocked && methodologyBlocked && stillSubmitted?.status === "submitted_for_approval",
  );

  let strangerBlocked = false;
  try {
    await investmentCaseService.get({ actor: { userId: stranger.id, role: "ANALYST" }, id: opened.case.id });
  } catch (error) {
    strangerBlocked = error instanceof InvestmentAccessError;
  }
  let supervisorView = false;
  try {
    supervisorView = Boolean(await investmentCaseService.get({
      actor: { userId: supervisor.id, role: "MANAGER" },
      id: opened.case.id,
    }));
  } catch {
    supervisorView = false;
  }
  let supervisorWrite = false;
  try {
    await investmentCaseService.recordSuitability({
      caseId: opened.case.id,
      actor: { userId: supervisor.id, role: "MANAGER" },
      objective: "wealth_creation",
      horizon: "7 years",
      riskProfile: "moderate",
      liquidityNeeds: "No withdrawal planned",
      investmentExperience: "Existing mutual fund SIP",
      rationale: "Supervisor must not write.",
    });
    supervisorWrite = true;
  } catch (error) {
    supervisorWrite = !(error instanceof InvestmentAccessError);
  }
  check("supervisor can view and cannot write; unrelated employee is denied", Boolean(supervisorView) && !supervisorWrite && strangerBlocked);

  const after = {
    opportunities: await prisma.enterpriseOpportunity.count(),
    deals: await prisma.enterpriseDeal.count(),
  };
  check("loan records are unchanged", before.opportunities === after.opportunities && before.deals === after.deals);

  await prisma.$disconnect();
  if (failures.length > 0) {
    console.error(`MF_PHASE3A_DB_FAIL ${failures.join(", ")}`);
    process.exit(1);
  }
  console.log("MF_PHASE3A_DB_OK");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message.replace(/postgresql:\/\/\S+/gi, "postgresql://redacted") : "phase 3A check failed");
  process.exit(1);
});
