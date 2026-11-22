/**
 * Phase 3B scheme catalogue checks on the disposable loopback database only.
 * Run: node --import tsx --conditions react-server scripts/co-mf-investments-phase3b-db-verify.ts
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
process.env.JWT_SECRET = "mf-phase3b-isolated-test-jwt-secret-32";
process.env.JWT_REFRESH_SECRET = "mf-phase3b-isolated-test-refresh-secret-32";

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
  const { investmentCaseRepository } = await import("../server/repositories/enterprise-investments/investment-case.repository");
  const { hashJourneyDefinition } = await import("../src/lib/product-journey/publication");
  const { clearPilotOrganizationCache } = await import("../server/repositories/ecm/organization.repository");
  clearPilotOrganizationCache();

  const rm = await prisma.user.findUniqueOrThrow({ where: { email: "mf-rm@example.test" } });
  const supervisor = await prisma.user.findUniqueOrThrow({ where: { email: "mf-supervisor@example.test" } });
  const admin = await prisma.user.findUniqueOrThrow({ where: { email: "mf-admin@example.test" } });
  const superAdmin = await prisma.user.findUniqueOrThrow({ where: { email: "mf-super@example.test" } });
  const pilot = await prisma.organization.findUniqueOrThrow({ where: { slug: "rupee-catalyst" } });
  const other = await prisma.organization.findUniqueOrThrow({ where: { slug: "mf-other-org" } });
  const actor = { userId: rm.id, role: "ANALYST" as const, email: rm.email };
  const adminActor = { userId: admin.id, role: "ADMIN" as const, email: admin.email };
  const supervisorActor = { userId: supervisor.id, role: "MANAGER" as const, email: supervisor.email };
  const before = {
    opportunities: await prisma.enterpriseOpportunity.count(),
    deals: await prisma.enterpriseDeal.count(),
  };
  const priorAssessments = await prisma.enterpriseInvestmentSuitabilityAssessment.findMany({
    select: { id: true, sourceJourneyHash: true, version: true },
  });
  const priorDraft = await prisma.enterpriseInvestmentRecommendation.findFirst({
    where: { lines: { some: { schemeReference: "NOT-A-REGISTERED-SCHEME" } } },
    select: { id: true, status: true },
  });
  const priorSubmitted = await prisma.enterpriseInvestmentRecommendation.findFirst({
    where: { lines: { some: { schemeReference: "SYNTHETIC-PHASE3A" } }, status: "submitted_for_approval" },
    select: { id: true, status: true },
  });

  const preview = await investmentCaseService.previewGovernedJourney(actor);
  const journeyRow = await prisma.enterpriseProductJourney.findFirst({
    where: { organizationId: pilot.id, productCode: "mutual_fund_discovery" },
    include: { draft: true, versions: true },
  });
  const definition = journeyRow?.draft?.definition as {
    documentCollection?: string;
    stages: unknown[];
    fields: unknown[];
    consentVersion: string;
    lodSource: "opportunity_lod";
  };
  const laterAssessments = await prisma.enterpriseInvestmentSuitabilityAssessment.findMany({
    where: { id: { in: priorAssessments.map((row) => row.id) } },
    select: { id: true, sourceJourneyHash: true },
  });
  check(
    "journey revision stays unpublished and marks documents not collected",
    preview.published === false &&
      preview.publiclyEnabled === false &&
      preview.documentCollection === "not_collected" &&
      definition?.documentCollection === "not_collected" &&
      journeyRow?.publiclyEnabled === false &&
      journeyRow.effectiveVersionNumber == null &&
      journeyRow.versions.length === 0 &&
      preview.configurationHash === hashJourneyDefinition({ ...definition, documentCollection: "not_collected" }),
  );
  check(
    "historical suitability hashes stay on their versions",
    priorAssessments.every((row) => laterAssessments.find((next) => next.id === row.id)?.sourceJourneyHash === row.sourceJourneyHash),
  );

  const answers = {
    mobile: "9000000188",
    fullName: "Synthetic Phase Three B",
    email: "phase3b@example.test",
    objective: "wealth_creation",
    contributionMode: "lump_sum",
    amount: "50000",
    horizon: "5 years",
    riskProfile: "low",
    lossAbsorption: "Synthetic loss note",
    liquidityNeeds: "No withdrawal planned",
    experience: "None recorded",
    consentPersonalData: "yes",
    consentCommunication: "yes",
    consentDisclosures: "yes",
  };
  const opened = await investmentCaseService.ensureFromJourney({
    actor,
    name: answers.fullName,
    mobile: answers.mobile,
    answers,
    submissionKey: "mf-phase3b-submission",
    ownerName: "MF RM",
  });
  const first = await investmentCaseService.recordSuitability({
    caseId: opened.case.id,
    actor,
    objective: "wealth_creation",
    horizon: "5 years",
    riskProfile: "low",
    liquidityNeeds: "No withdrawal planned",
    investmentExperience: "None recorded",
    rationale: "Synthetic suitability. Methodology remains unapproved.",
  });
  const second = await investmentCaseService.recordSuitability({
    caseId: opened.case.id,
    actor,
    objective: "wealth_creation",
    horizon: "5 years",
    riskProfile: "low",
    liquidityNeeds: "No withdrawal planned",
    investmentExperience: "None recorded",
    rationale: "Second version remains pending.",
  });
  const firstAgain = await prisma.enterpriseInvestmentSuitabilityAssessment.findUniqueOrThrow({ where: { id: first.id } });
  check(
    "new assessments stay pending and keep their own version hash",
    first.status === "assessment_pending_policy" &&
      second.status === "assessment_pending_policy" &&
      second.version === first.version + 1 &&
      first.sourceJourneyHash === preview.configurationHash &&
      firstAgain.sourceJourneyHash === first.sourceJourneyHash &&
      firstAgain.version === first.version,
  );

  let rmBlocked = false;
  try {
    await investmentCaseService.registerInactiveScheme({ actor, schemeCode: "SYNTHETIC-3B", schemeName: "Blocked" });
  } catch (error) {
    rmBlocked = error instanceof InvestmentAccessError;
  }
  let badPlan = false;
  try {
    await investmentCaseService.registerInactiveScheme({
      actor: adminActor,
      schemeCode: "SYNTHETIC-3B-BAD",
      schemeName: "Bad mapping",
      directOrRegular: "growth",
      optionType: "direct",
    });
  } catch {
    badPlan = true;
  }
  const badRow = await prisma.enterpriseInvestmentScheme.findUnique({
    where: { organizationId_schemeCode: { organizationId: pilot.id, schemeCode: "SYNTHETIC-3B-BAD" } },
  });
  const registered = await investmentCaseService.registerInactiveScheme({
    actor: adminActor,
    schemeCode: "SYNTHETIC-3B",
    schemeName: "Synthetic phase 3B scheme",
    directOrRegular: "regular",
    optionType: "idcw",
  });
  const duplicate = await investmentCaseService.registerInactiveScheme({
    actor: adminActor,
    schemeCode: "SYNTHETIC-3B",
    schemeName: "Replacement name that must not stick",
    isin: "INSYNTH3B001",
  });
  check(
    "duplicate scheme code preserves the original draft",
    rmBlocked && badPlan && badRow == null && registered.schemeName === "Synthetic phase 3B scheme" && duplicate.schemeName === registered.schemeName && duplicate.isin == null,
  );
  check(
    "registered scheme stays unapproved and inactive",
    registered.approvalStatus === "unapproved" && registered.schemeStatus === "inactive" && registered.governanceStatus === "draft" && registered.riskometer == null && registered.lastVerifiedAt == null,
  );

  const updated = await investmentCaseService.updateDraftScheme({
    actor: adminActor,
    schemeCode: "SYNTHETIC-3B",
    schemeName: "Synthetic phase 3B scheme",
    directOrRegular: "direct",
    optionType: "growth",
    isin: "INSYNTH3B001",
    amfiSchemeCode: "SYNTH-AMFI-3B",
  });
  let duplicateIsin = false;
  try {
    await investmentCaseService.registerInactiveScheme({
      actor: adminActor,
      schemeCode: "SYNTHETIC-3B-ISIN",
      schemeName: "Second scheme",
      isin: "INSYNTH3B001",
    });
  } catch {
    duplicateIsin = true;
  }
  check(
    "plan and option are stored independently and a duplicate ISIN is rejected",
    updated.catalogueVersion === 2 && updated.directOrRegular === "direct" && updated.optionType === "growth" && duplicateIsin,
  );

  await investmentCaseRepository.registerInactiveScheme({
    organizationId: other.id,
    schemeCode: "SYNTHETIC-3B-OTHER",
    schemeName: "Other organisation scheme",
    actorUserId: admin.id,
  });
  const cross = await investmentCaseRepository.findScheme(pilot.id, "SYNTHETIC-3B-OTHER");
  check("a scheme from another organisation is not visible", cross == null);

  const reviewed = await investmentCaseService.requestSchemeReview({ actor: adminActor, schemeCode: "SYNTHETIC-3B" });
  const recommendable = await investmentCaseService.listRecommendableSchemes();
  check(
    "review does not approve or activate the scheme",
    reviewed.governanceStatus === "pending_review" && reviewed.approvalStatus === "unapproved" && reviewed.schemeStatus === "inactive" && !recommendable.some((row) => row.schemeCode === "SYNTHETIC-3B"),
  );

  let supervisorBlocked = false;
  try {
    await investmentCaseService.decideSchemeGovernance({ actor: supervisorActor, schemeCode: "SYNTHETIC-3B", attempted: "approve" });
  } catch (error) {
    supervisorBlocked = error instanceof InvestmentAccessError;
  }
  let adminBlocked = false;
  try {
    await investmentCaseService.decideSchemeGovernance({ actor: adminActor, schemeCode: "SYNTHETIC-3B", attempted: "approve" });
  } catch (error) {
    adminBlocked = error instanceof Error && error.message.includes("scheme-approval authority");
  }
  let revokeBlocked = false;
  try {
    await investmentCaseService.decideSchemeGovernance({ actor: { userId: superAdmin.id, role: "SUPER_ADMIN" }, schemeCode: "SYNTHETIC-3B", attempted: "revoke" });
  } catch (error) {
    revokeBlocked = error instanceof Error && error.message.includes("scheme-approval authority");
  }
  let activateBlocked = false;
  try {
    await investmentCaseService.decideSchemeGovernance({ actor: adminActor, schemeCode: "SYNTHETIC-3B", attempted: "activate" });
  } catch (error) {
    activateBlocked = error instanceof Error && error.message.includes("scheme-approval authority");
  }
  const afterDecision = await prisma.enterpriseInvestmentScheme.findUniqueOrThrow({
    where: { organizationId_schemeCode: { organizationId: pilot.id, schemeCode: "SYNTHETIC-3B" } },
  });
  check(
    "scheme approval, activation, and revocation stay denied",
    supervisorBlocked && adminBlocked && revokeBlocked && activateBlocked && afterDecision.approvalStatus === "unapproved" && afterDecision.schemeStatus === "inactive" && afterDecision.governanceStatus === "pending_review",
  );

  const foundation = await prisma.enterpriseInvestmentScheme.findMany({
    where: { OR: [{ schemeCode: "MF-AMC-001" }, { schemeCode: "efl-mf-001" }] },
  });
  check("foundation library sample is not a scheme row", foundation.length === 0);

  const unknownDraft = await investmentCaseService.addDraftRecommendation({
    caseId: opened.case.id,
    actor,
    rationale: "Label is not a scheme code.",
    suitabilityAssessmentId: second.id,
    lines: [
      { schemeReference: "Synthetic phase 3B scheme", schemeLabel: "Synthetic phase 3B scheme", allocationAmount: "50000", allocationPercent: "100", investmentMode: "lump_sum", rationale: "Draft" },
    ],
  });
  let labelBlocked = false;
  try {
    await investmentCaseService.submitRecommendation({ caseId: opened.case.id, recommendationId: unknownDraft.recommendation.id, actor });
  } catch {
    labelBlocked = true;
  }
  const labelAfter = await prisma.enterpriseInvestmentRecommendation.findUnique({ where: { id: unknownDraft.recommendation.id } });
  const knownDraft = await investmentCaseService.addDraftRecommendation({
    caseId: opened.case.id,
    actor,
    rationale: "Registered unapproved scheme.",
    suitabilityAssessmentId: second.id,
    lines: [
      { schemeReference: "SYNTHETIC-3B", schemeLabel: "Synthetic phase 3B scheme", allocationAmount: "50000", allocationPercent: "100", investmentMode: "lump_sum", rationale: "Draft" },
    ],
  });
  const submitted = await investmentCaseService.submitRecommendation({
    caseId: opened.case.id,
    recommendationId: knownDraft.recommendation.id,
    actor,
  });
  let approvalBlocked = false;
  try {
    await investmentCaseService.decideRecommendation({
      caseId: opened.case.id,
      recommendationId: knownDraft.recommendation.id,
      decision: "approved",
      actor: adminActor,
    });
  } catch (error) {
    approvalBlocked = error instanceof InvestmentAccessError || (error instanceof Error && error.message.includes("suitability and distribution framework"));
  }
  await investmentCaseService.grantRecommendationApprover({
    actor: { userId: superAdmin.id, role: "SUPER_ADMIN" },
    userId: admin.id,
    organizationId: pilot.id,
  });
  let grantedStillBlocked = false;
  try {
    await investmentCaseService.decideRecommendation({
      caseId: opened.case.id,
      recommendationId: knownDraft.recommendation.id,
      decision: "approved",
      note: "Must stay blocked.",
      actor: adminActor,
    });
  } catch (error) {
    grantedStillBlocked = error instanceof Error && error.message.includes("suitability and distribution framework");
  }
  const submittedAfter = await prisma.enterpriseInvestmentRecommendation.findUnique({ where: { id: knownDraft.recommendation.id } });
  check("a scheme label cannot be submitted in place of a scheme code", labelBlocked && labelAfter?.status === "draft");
  check(
    "recommendation approval stays blocked for a designated approver",
    submitted?.status === "submitted_for_approval" && approvalBlocked && grantedStillBlocked && submittedAfter?.status === "submitted_for_approval",
  );

  const priorDraftAfter = priorDraft
    ? await prisma.enterpriseInvestmentRecommendation.findUnique({ where: { id: priorDraft.id } })
    : null;
  const priorSubmittedAfter = priorSubmitted
    ? await prisma.enterpriseInvestmentRecommendation.findUnique({ where: { id: priorSubmitted.id } })
    : null;
  check(
    "historical recommendation rows keep their status",
    (priorDraft == null || priorDraftAfter?.status === priorDraft.status) &&
      (priorSubmitted == null || priorSubmittedAfter?.status === priorSubmitted.status),
  );
  const after = {
    opportunities: await prisma.enterpriseOpportunity.count(),
    deals: await prisma.enterpriseDeal.count(),
  };
  check("loan opportunities and deals are unchanged", before.opportunities === after.opportunities && before.deals === after.deals);

  if (failures.length) {
    console.error(`FAILED ${failures.join(", ")}`);
    process.exit(1);
  }
  console.log("MF_PHASE3B_DB_OK");
  await prisma.$disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
