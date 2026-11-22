/**
 * Phase 3D durable policy checks on the disposable loopback database only.
 * Run: node --import tsx --conditions react-server scripts/co-mf-investments-phase3d-db-verify.ts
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
process.env.JWT_SECRET = "mf-phase3d-isolated-test-jwt-secret-32";
process.env.JWT_REFRESH_SECRET = "mf-phase3d-isolated-test-refresh-secret-32";

if (process.argv.includes("--read-policy")) {
  import("../server/lib/prisma").then(async ({ prisma }) => {
    const row = await prisma.enterpriseEpdePolicy.findFirst({
      where: { policyCode: "mf_distributor_regular_plan", organization: { slug: "rupee-catalyst" } },
    });
    console.log(row?.lifecycleStatus === "draft" ? "MF_POLICY_RESTART_OK" : "MF_POLICY_RESTART_FAIL");
    await prisma.$disconnect();
  });
} else {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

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
  const { epdePrismaStore } = await import("../server/repositories/enterprise-policy/epde-prisma-store");
  const { clearPilotOrganizationCache } = await import("../server/repositories/ecm/organization.repository");
  clearPilotOrganizationCache();

  const rm = await prisma.user.findUniqueOrThrow({ where: { email: "mf-rm@example.test" } });
  const admin = await prisma.user.findUniqueOrThrow({ where: { email: "mf-admin@example.test" } });
  const pilot = await prisma.organization.findUniqueOrThrow({ where: { slug: "rupee-catalyst" } });
  const other = await prisma.organization.findUniqueOrThrow({ where: { slug: "mf-other-org" } });
  const adminActor = { userId: admin.id, role: "ADMIN" as const, email: admin.email };
  const rmActor = { userId: rm.id, role: "ANALYST" as const, email: rm.email };
  const before = {
    opportunities: await prisma.enterpriseOpportunity.count(),
    deals: await prisma.enterpriseDeal.count(),
    evidence: await prisma.enterpriseInvestmentApprovalEvidence.count(),
    schemeGrants: await prisma.enterpriseInvestmentApproverGrant.count({ where: { capability: "investment_scheme_approver" } }),
  };
  const priorRecommendation = await prisma.enterpriseInvestmentRecommendation.findFirst({
    where: { status: "submitted_for_approval" },
    select: { id: true, status: true, caseId: true },
  });

  const draft = await investmentCaseService.ensureDistributionPolicyDraft({ actor: adminActor });
  const again = await investmentCaseService.ensureDistributionPolicyDraft({ actor: adminActor });
  const otherView = await epdePrismaStore.readPolicy(other.id, "mf_distributor_regular_plan");
  const published = await epdePrismaStore.readPublishedPolicy(pilot.id, "mf_distributor_regular_plan");
  const methodology = await epdePrismaStore.readPublishedPolicy(pilot.id, "mf_suitability_methodology");
  check(
    "distribution draft is stored once and is not published",
    draft.policy.lifecycleStatus === "draft" &&
      draft.version.lifecycleStatus === "draft" &&
      again.versionHash === draft.versionHash &&
      otherView == null &&
      published == null &&
      methodology == null &&
      draft.version.outcomes.every((outcome) => outcome.disposition !== "allow"),
  );

  let adminPublishBlocked = false;
  try {
    await investmentCaseService.publishDistributionPolicy({ actor: adminActor });
  } catch (error) {
    adminPublishBlocked = error instanceof Error && error.message.includes("publication stays disabled");
  }
  let rmPublishBlocked = false;
  try {
    await investmentCaseService.publishDistributionPolicy({ actor: rmActor });
  } catch {
    rmPublishBlocked = true;
  }
  const afterPublish = await prisma.enterpriseEpdePolicy.findFirstOrThrow({
    where: { organizationId: pilot.id, policyCode: "mf_distributor_regular_plan" },
  });
  check("policy publication is denied and the draft remains unpublished", adminPublishBlocked && rmPublishBlocked && afterPublish.lifecycleStatus === "draft");

  const versionRow = await prisma.enterpriseEpdePolicyVersion.findFirstOrThrow({ where: { policyId: afterPublish.id } });
  const originalHash = versionRow.definitionHash;
  let overwriteBlocked = false;
  try {
    await epdePrismaStore.rejectVersionReplacement(pilot.id, "mf_distributor_regular_plan", {
      ...draft.version,
      versionMinor: 1,
    });
  } catch {
    overwriteBlocked = true;
  }
  await prisma.enterpriseEpdePolicyVersion.update({ where: { id: versionRow.id }, data: { lifecycleStatus: "published" } });
  let publishedMutationBlocked = false;
  try {
    await epdePrismaStore.rejectVersionReplacement(pilot.id, "mf_distributor_regular_plan", {
      ...draft.version,
      versionMinor: 2,
    });
  } catch (error) {
    publishedMutationBlocked = error instanceof Error && error.message.includes("immutable");
  }
  await prisma.enterpriseEpdePolicyVersion.update({ where: { id: versionRow.id }, data: { lifecycleStatus: "draft" } });
  const restored = await prisma.enterpriseEpdePolicyVersion.findUniqueOrThrow({ where: { id: versionRow.id } });
  check(
    "an existing policy version is not overwritten",
    overwriteBlocked && publishedMutationBlocked && restored.lifecycleStatus === "draft" && restored.definitionHash === originalHash,
  );

  await prisma.$disconnect();
  const restarted = spawnSync(process.execPath, ["--import", "tsx", "--conditions", "react-server", process.argv[1], "--read-policy"], {
    env: process.env,
    encoding: "utf8",
  });
  check("policy draft survives a new process", restarted.stdout.includes("MF_POLICY_RESTART_OK"));

  const { prisma: fresh } = await import("../server/lib/prisma");
  const grantsBefore = await fresh.enterpriseInvestmentApproverGrant.count({ where: { capability: "investment_scheme_approver" } });
  let selfBlocked = false;
  try {
    await investmentCaseService.grantSchemeApprover({ actor: adminActor, userId: admin.id });
  } catch (error) {
    selfBlocked = error instanceof Error && error.message.includes("themselves");
  }
  let membershipBlocked = false;
  try {
    await investmentCaseService.grantSchemeApprover({ actor: adminActor, userId: rm.id });
  } catch (error) {
    membershipBlocked = error instanceof Error && error.message.includes("membership source");
  }
  const grantsAfter = await fresh.enterpriseInvestmentApproverGrant.count({ where: { capability: "investment_scheme_approver" } });
  check("scheme approver grants are not created", selfBlocked && membershipBlocked && grantsAfter === grantsBefore);

  const revoked = await fresh.enterpriseInvestmentApproverGrant.create({
    data: {
      organizationId: pilot.id,
      userId: rm.id,
      capability: "investment_scheme_approver",
      grantedBy: admin.id,
      revokedAt: new Date(),
      revokedBy: admin.id,
    },
  });
  const { investmentCaseRepository } = await import("../server/repositories/enterprise-investments/investment-case.repository");
  const revokedVisible = await investmentCaseRepository.findActiveSchemeApproverGrant(pilot.id, rm.id);
  await fresh.enterpriseInvestmentApproverGrant.delete({ where: { id: revoked.id } });
  check("a revoked scheme approver grant grants nothing", revokedVisible == null);

  await investmentCaseService.registerInactiveScheme({
    actor: adminActor,
    schemeCode: "SYNTHETIC-3D-DIRECT",
    schemeName: "Synthetic direct plan",
    directOrRegular: "direct",
    optionType: "growth",
  });
  await investmentCaseService.registerInactiveScheme({
    actor: adminActor,
    schemeCode: "SYNTHETIC-3D-REGULAR",
    schemeName: "Synthetic regular plan",
    directOrRegular: "regular",
    optionType: "growth",
  });
  const recommendable = await investmentCaseService.listRecommendableSchemes();
  check(
    "direct and regular drafts stay ineligible",
    !recommendable.some((row) => row.schemeCode === "SYNTHETIC-3D-DIRECT" || row.schemeCode === "SYNTHETIC-3D-REGULAR"),
  );

  const activeGrant = await fresh.enterpriseInvestmentApproverGrant.create({
    data: {
      organizationId: pilot.id,
      userId: admin.id,
      capability: "investment_scheme_approver",
      grantedBy: rm.id,
    },
  });
  let schemeApprovalBlocked = false;
  try {
    await investmentCaseService.decideSchemeGovernance({ actor: adminActor, schemeCode: "SYNTHETIC-3D-REGULAR", attempted: "approve" });
  } catch (error) {
    schemeApprovalBlocked = error instanceof Error && error.message.includes("scheme-approval authority");
  }
  let activationBlocked = false;
  try {
    await investmentCaseService.decideSchemeGovernance({ actor: adminActor, schemeCode: "SYNTHETIC-3D-REGULAR", attempted: "activate" });
  } catch (error) {
    activationBlocked = error instanceof Error && error.message.includes("scheme-approval authority");
  }
  const scheme = await fresh.enterpriseInvestmentScheme.findUniqueOrThrow({
    where: { organizationId_schemeCode: { organizationId: pilot.id, schemeCode: "SYNTHETIC-3D-REGULAR" } },
  });
  await fresh.enterpriseInvestmentApproverGrant.delete({ where: { id: activeGrant.id } });
  check(
    "scheme approval and activation stay denied",
    schemeApprovalBlocked && activationBlocked && scheme.approvalStatus === "unapproved" && scheme.schemeStatus === "inactive",
  );

  let rmSchemeBlocked = false;
  try {
    await investmentCaseService.decideSchemeGovernance({ actor: rmActor, schemeCode: "SYNTHETIC-3D-REGULAR", attempted: "approve" });
  } catch (error) {
    rmSchemeBlocked = error instanceof InvestmentAccessError;
  }
  check("an RM has no scheme approval authority", rmSchemeBlocked);

  let recommendationBlocked = false;
  if (priorRecommendation) {
    try {
      await investmentCaseService.decideRecommendation({
        caseId: priorRecommendation.caseId,
        recommendationId: priorRecommendation.id,
        decision: "approved",
        actor: adminActor,
      });
    } catch {
      recommendationBlocked = true;
    }
  }
  const priorAfter = priorRecommendation
    ? await fresh.enterpriseInvestmentRecommendation.findUnique({ where: { id: priorRecommendation.id } })
    : null;
  const evidenceAfter = await fresh.enterpriseInvestmentApprovalEvidence.count();
  check(
    "recommendation approval stays blocked and writes no approval evidence",
    (priorRecommendation == null || (recommendationBlocked && priorAfter?.status === priorRecommendation.status)) &&
      evidenceAfter === before.evidence,
  );

  const after = {
    opportunities: await fresh.enterpriseOpportunity.count(),
    deals: await fresh.enterpriseDeal.count(),
    schemeGrants: await fresh.enterpriseInvestmentApproverGrant.count({ where: { capability: "investment_scheme_approver" } }),
  };
  check("loan opportunities and deals are unchanged", before.opportunities === after.opportunities && before.deals === after.deals);
  check("no scheme approver grant remains", after.schemeGrants === before.schemeGrants);
  check("public COMPASS products exclude mutual funds", !COMPASS_ACTIVE_PRODUCT_CODES.some((code) => code.includes("mutual")));

  if (failures.length) {
    console.error(`FAILED ${failures.join(", ")}`);
    process.exit(1);
  }
  console.log("MF_PHASE3D_DB_OK");
  await fresh.$disconnect();
}
