/**
 * Branding version and download checks on the disposable loopback database only.
 * Reads the local password file itself. Do not pass a database URL on the command line.
 * Run: node --import tsx --conditions react-server scripts/co-mf-presentation-branding-db-verify.ts
 */
import { existsSync, readFileSync } from "node:fs";
import { URL } from "node:url";
import { INVESTMENT_DISTRIBUTOR_PROFILE } from "../src/constants/enterprise-investments/distributor-profile";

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
process.env.JWT_SECRET = process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 32
  ? process.env.JWT_SECRET
  : "mf-brand-isolated-test-jwt-secret-32chars";
process.env.JWT_REFRESH_SECRET = "mf-brand-isolated-test-refresh-secret-32ch";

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
  check("database identity is the isolated instance", identity[0]?.db === "mf_phase1" && Number(identity[0]?.port) === 55432);
  if (identity[0]?.db !== "mf_phase1" || Number(identity[0]?.port) !== 55432) {
    await prisma.$disconnect();
    process.exit(1);
  }

  const { investmentCaseService, InvestmentAccessError } = await import(
    "../server/services/enterprise-investments/investment-case.service"
  );
  const { clearPilotOrganizationCache } = await import("../server/repositories/ecm/organization.repository");
  clearPilotOrganizationCache();

  const rm = await prisma.user.findUnique({ where: { email: "mf-rm@example.test" } });
  const stranger = await prisma.user.findUnique({ where: { email: "mf-stranger@example.test" } });
  if (!rm || !stranger) {
    console.error("FAIL synthetic users are missing");
    process.exit(1);
  }
  const actor = { userId: rm.id, role: "ANALYST" as const, email: rm.email };
  const before = {
    opportunities: await prisma.enterpriseOpportunity.count(),
    deals: await prisma.enterpriseDeal.count(),
  };
  const answers = {
    mobile: "9000000177",
    fullName: "Synthetic Presentation Subject",
    email: "brand@example.test",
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
    submissionKey: "mf-brand-submission-1",
    ownerName: "MF RM",
  });
  const assessment = await investmentCaseService.recordSuitability({
    caseId: opened.case.id,
    actor,
    objective: "wealth_creation",
    horizon: "7 years",
    riskProfile: "moderate",
    liquidityNeeds: "No withdrawal planned",
    investmentExperience: "Existing mutual fund SIP",
    rationale: "Synthetic suitability. Methodology remains unapproved.",
  });
  await investmentCaseService.addDraftRecommendation({
    caseId: opened.case.id,
    actor,
    rationale: "Synthetic draft. Not approved.",
    suitabilityAssessmentId: assessment.id,
    lines: [
      { schemeReference: "SYNTHETIC-UNAPPROVED-1", schemeLabel: "Synthetic unapproved scheme", allocationAmount: "60000", allocationPercent: "60", investmentMode: "lump_sum", rationale: "Draft lump sum" },
      { schemeReference: "SYNTHETIC-UNAPPROVED-1", schemeLabel: "Synthetic unapproved scheme", allocationAmount: "3000", allocationPercent: "60", investmentMode: "sip", rationale: "Draft SIP" },
    ],
  });
  const first = await investmentCaseService.preparePresentation({ caseId: opened.case.id, actor });
  const second = await investmentCaseService.preparePresentation({ caseId: opened.case.id, actor });
  const firstPath = first.presentation.storageRef ?? "";
  const secondPath = second.presentation.storageRef ?? "";
  const firstXml = existsSync(firstPath) ? readFileSync(firstPath).toString("latin1") : "";
  check("first presentation stays draft", first.presentation.approvalStatus === "draft" && first.presentation.deliveryStatus === "not_sent");
  check("template version is recorded", first.presentation.templateVersion === "rc-investment-proposal-v2");
  check("recommendation version is linked", Boolean(first.presentation.recommendationId));
  check("regeneration creates a new file and keeps the earlier file", second.presentation.version === first.presentation.version + 1 && firstPath !== secondPath && existsSync(firstPath) && existsSync(secondPath));
  check("generated file contains the approved footer", firstXml.includes(INVESTMENT_DISTRIBUTOR_PROFILE.footer));
  const download = await investmentCaseService.readPresentationDownload({
    caseId: opened.case.id,
    presentationId: first.presentation.id,
    actor,
  });
  check("assigned RM can resolve the stored presentation", download?.filePath === firstPath && download.fileName.endsWith("-draft.pptx"));
  let strangerBlocked = false;
  try {
    await investmentCaseService.readPresentationDownload({
      caseId: opened.case.id,
      presentationId: first.presentation.id,
      actor: { userId: stranger.id, role: "ANALYST", email: stranger.email },
    });
  } catch (error) {
    strangerBlocked = error instanceof InvestmentAccessError;
  }
  check("unrelated employee cannot download the presentation", strangerBlocked);
  const after = {
    opportunities: await prisma.enterpriseOpportunity.count(),
    deals: await prisma.enterpriseDeal.count(),
  };
  check("loan records are unchanged", before.opportunities === after.opportunities && before.deals === after.deals);
  await prisma.$disconnect();
  if (failures.length > 0) {
    console.error(`MF_PRESENTATION_BRAND_DB_FAIL ${failures.length}`);
    process.exit(1);
  }
  console.log("MF_PRESENTATION_BRAND_DB_OK");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "branding database check failed");
  process.exit(1);
});
