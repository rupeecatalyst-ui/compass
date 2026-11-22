/**
 * Approver authority checks on the disposable loopback database only.
 * Run: node --import tsx --conditions react-server scripts/co-mf-investments-approver-db-verify.ts
 */
import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { URL } from "node:url";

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
process.env.JWT_SECRET = "mf-approver-isolated-test-jwt-secret-32";
process.env.JWT_REFRESH_SECRET = "mf-approver-isolated-test-refresh-secret-32b";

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
  await investmentCaseService.registerInactiveScheme({
    actor: { userId: admin.id, role: "ADMIN", email: admin.email },
    schemeCode: "SYNTHETIC-UNAPPROVED-1",
    schemeName: "Synthetic unapproved scheme",
  });
  const superAdmin = await prisma.user.findUniqueOrThrow({ where: { email: "mf-super@example.test" } });
  const pilot = await prisma.organization.findUniqueOrThrow({ where: { slug: "rupee-catalyst" } });
  const other = await prisma.organization.findUniqueOrThrow({ where: { slug: "mf-other-org" } });
  const rmActor = { userId: rm.id, role: "ANALYST" };
  const adminActor = { userId: admin.id, role: "ADMIN" };
  const beforeLoans = await prisma.enterpriseOpportunity.count();

  await prisma.enterpriseInvestmentCase.deleteMany({ where: { submissionKey: "mf-approver-submission" } });
  await prisma.enterpriseInvestmentApproverGrant.deleteMany({
    where: { userId: { in: [rm.id, supervisor.id, stranger.id, admin.id, superAdmin.id] } },
  });

  let selfGrant = false;
  try {
    await investmentCaseService.grantRecommendationApprover({ actor: adminActor, userId: admin.id, organizationId: pilot.id });
  } catch {
    selfGrant = true;
  }
  check("administrator cannot grant approval to themselves", selfGrant);

  let supervisorGrant = false;
  try {
    await investmentCaseService.grantRecommendationApprover({
      actor: { userId: supervisor.id, role: "MANAGER" },
      userId: stranger.id,
      organizationId: pilot.id,
    });
  } catch (error) {
    supervisorGrant = error instanceof InvestmentAccessError;
  }
  check("supervisor cannot assign approval authority", supervisorGrant);

  const created = await investmentCaseService.ensureFromJourney({
    actor: rmActor,
    name: "Synthetic Approver Subject",
    mobile: "9000000188",
    ownerName: "MF RM",
    submissionKey: "mf-approver-submission",
    answers: {
      fullName: "Synthetic Approver Subject",
      mobile: "9000000188",
      objective: "Goal",
      amount: "100000",
      contributionMode: "lump_sum",
      horizon: "5",
      riskProfile: "moderate",
      liquidityNeeds: "low",
      consent: "yes",
    },
  });
  const draft = await investmentCaseService.addDraftRecommendation({
    caseId: created.case.id,
    actor: rmActor,
    rationale: "Synthetic draft for authority testing.",
    lines: [{ schemeReference: "SYNTHETIC-UNAPPROVED-1", schemeLabel: "Synthetic unapproved scheme", allocationAmount: "100000", allocationPercent: "100", investmentMode: "lump_sum", rationale: "Draft" }],
  });

  let supervisorSubmit = false;
  try {
    await investmentCaseService.submitRecommendation({
      caseId: created.case.id,
      recommendationId: draft.recommendation.id,
      actor: { userId: supervisor.id, role: "MANAGER" },
    });
  } catch (error) {
    supervisorSubmit = error instanceof InvestmentAccessError;
  }
  check("supervisor cannot submit a recommendation", supervisorSubmit);

  const submitted = await investmentCaseService.submitRecommendation({
    caseId: created.case.id,
    recommendationId: draft.recommendation.id,
    actor: rmActor,
  });
  check("assigned RM can submit one immutable version", submitted?.status === "submitted_for_approval" && submitted.version === draft.recommendation.version);

  await investmentCaseService.grantRecommendationApprover({ actor: adminActor, userId: stranger.id, organizationId: other.id });
  const otherQueue = await investmentCaseService.listApprovalQueue({ actor: { userId: stranger.id, role: "ANALYST" } });
  check("another organisation grant does not reveal this case", otherQueue.every((row) => row.organizationId !== pilot.id));

  const adminQueue = await investmentCaseService.listApprovalQueue({ actor: adminActor });
  const superQueue = await investmentCaseService.listApprovalQueue({ actor: { userId: superAdmin.id, role: "SUPER_ADMIN" } });
  const supervisorQueue = await investmentCaseService.listApprovalQueue({ actor: { userId: supervisor.id, role: "MANAGER" } });
  check("administrator, super administrator, and supervisor have no approval queue", adminQueue.length === 0 && superQueue.length === 0 && supervisorQueue.length === 0);

  await investmentCaseService.grantRecommendationApprover({ actor: adminActor, userId: stranger.id, organizationId: pilot.id });
  const queue = await investmentCaseService.listApprovalQueue({ actor: { userId: stranger.id, role: "ANALYST" } });
  check("designated approver sees the submitted version", queue.some((row) => row.recommendationId === draft.recommendation.id && row.organizationId === pilot.id));

  await investmentCaseService.grantRecommendationApprover({ actor: adminActor, userId: rm.id, organizationId: pilot.id });
  let selfDecision = false;
  try {
    await investmentCaseService.decideRecommendation({
      caseId: created.case.id,
      recommendationId: draft.recommendation.id,
      decision: "approved",
      actor: rmActor,
    });
  } catch {
    selfDecision = true;
  }
  const afterSelf = await prisma.enterpriseInvestmentRecommendation.findUniqueOrThrow({ where: { id: draft.recommendation.id } });
  check("the author cannot approve their own submission", selfDecision && afterSelf.status === "submitted_for_approval");

  let liveApproval = false;
  try {
    await investmentCaseService.decideRecommendation({
      caseId: created.case.id,
      recommendationId: draft.recommendation.id,
      decision: "approved",
      actor: { userId: stranger.id, role: "ANALYST" },
    });
  } catch {
    liveApproval = true;
  }
  const afterGate = await prisma.enterpriseInvestmentRecommendation.findUniqueOrThrow({ where: { id: draft.recommendation.id } });
  check("suitability and scheme gates still prevent approval", liveApproval && afterGate.status === "submitted_for_approval" && afterGate.approvedAt == null);

  const returned = await investmentCaseService.decideRecommendation({
    caseId: created.case.id,
    recommendationId: draft.recommendation.id,
    decision: "returned",
    note: "Return for a new version.",
    actor: { userId: stranger.id, role: "ANALYST" },
  });
  const audit = await prisma.enterpriseInvestmentAudit.findFirst({
    where: { caseId: created.case.id, action: "recommendation_decision" },
    orderBy: { createdAt: "desc" },
  });
  const detail = audit?.detail as { version?: number; decision?: string } | null;
  check(
    "return records version, actor, decision, and timestamp",
    returned?.status === "returned" && audit?.actorUserId === stranger.id && detail?.version === submitted?.version && detail?.decision === "returned" && returned?.decidedAt instanceof Date,
  );

  const revised = await investmentCaseService.addDraftRecommendation({
    caseId: created.case.id,
    actor: rmActor,
    rationale: "Revised draft after return.",
    lines: [{ schemeReference: "SYNTHETIC-UNAPPROVED-1", schemeLabel: "Synthetic unapproved scheme", allocationAmount: "90000", allocationPercent: "90", investmentMode: "lump_sum", rationale: "Revised" }],
  });
  const previous = await prisma.enterpriseInvestmentRecommendation.findUniqueOrThrow({ where: { id: draft.recommendation.id } });
  check("a material change creates a new draft and keeps the decided version", revised.recommendation.version === (submitted?.version ?? 0) + 1 && revised.recommendation.status === "draft" && previous.status === "returned");

  await investmentCaseService.revokeRecommendationApprover({ actor: adminActor, userId: stranger.id, organizationId: pilot.id });
  const afterRevoke = await investmentCaseService.listApprovalQueue({ actor: { userId: stranger.id, role: "ANALYST" } });
  let revokedDecision = false;
  try {
    await investmentCaseService.decideRecommendation({
      caseId: created.case.id,
      recommendationId: revised.recommendation.id,
      decision: "rejected",
      actor: { userId: stranger.id, role: "ANALYST" },
    });
  } catch (error) {
    revokedDecision = error instanceof InvestmentAccessError;
  }
  check("revoked approver loses the queue and cannot decide", afterRevoke.every((row) => row.organizationId !== pilot.id) && revokedDecision);
  check("loan records were not created", (await prisma.enterpriseOpportunity.count()) === beforeLoans);

  if (failures.length) {
    console.error(`FAILED ${failures.join(", ")}`);
    process.exit(1);
  }
  console.log("MF_APPROVER_DB_OK");
  await prisma.$disconnect();
}

main().catch((error) => {
  const text = error instanceof Error ? error.message : "FAIL";
  console.error(text.replace(/postgresql:\/\/\S+/gi, "postgresql://redacted"));
  process.exit(1);
});
