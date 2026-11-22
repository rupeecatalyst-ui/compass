/**
 * Mutual Funds Phase 2 checks against the disposable loopback database only.
 * Reads the local password file itself. Do not pass a database URL on the command line.
 * Run: node --import tsx --conditions react-server scripts/co-mf-investments-phase2-db-verify.ts
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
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
process.env.JWT_SECRET = process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 32
  ? process.env.JWT_SECRET
  : "mf-phase2-isolated-test-jwt-secret-32chars";
process.env.JWT_REFRESH_SECRET = "mf-phase2-isolated-test-refresh-secret-32c";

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
  const migrated = spawnSync("npx", ["prisma", "migrate", "deploy"], {
    env: process.env,
    shell: true,
    stdio: "inherit",
  });
  if (migrated.status !== 0) {
    console.error("FAIL isolated migration");
    process.exit(1);
  }

  const { investmentCaseService, InvestmentAccessError } = await import(
    "../server/services/enterprise-investments/investment-case.service"
  );
  const { clearPilotOrganizationCache } = await import("../server/repositories/ecm/organization.repository");
  clearPilotOrganizationCache();

  const rm = await prisma.user.findUnique({ where: { email: "mf-rm@example.test" } });
  const supervisor = await prisma.user.findUnique({ where: { email: "mf-supervisor@example.test" } });
  const stranger = await prisma.user.findUnique({ where: { email: "mf-stranger@example.test" } });
  if (!rm || !supervisor || !stranger) {
    console.error("FAIL synthetic users are missing");
    process.exit(1);
  }
  const actor = { userId: rm.id, role: "ANALYST" as const, email: rm.email };
  await prisma.enterpriseInvestmentCase.deleteMany({
    where: { submissionKey: { in: ["mf-phase2-submission-1", "mf-phase2-submission-2"] } },
  });
  const before = {
    opportunities: await prisma.enterpriseOpportunity.count(),
    deals: await prisma.enterpriseDeal.count(),
  };

  const answers = {
    mobile: "9000000199",
    fullName: "Synthetic Phase Two",
    email: "phase2@example.test",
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
  const first = await investmentCaseService.ensureFromJourney({
    actor,
    name: answers.fullName,
    mobile: answers.mobile,
    answers,
    submissionKey: "mf-phase2-submission-1",
    ownerName: "MF RM",
  });
  const replay = await investmentCaseService.ensureFromJourney({
    actor,
    name: answers.fullName,
    mobile: answers.mobile,
    answers,
    submissionKey: "mf-phase2-submission-1",
    ownerName: "MF RM",
  });
  check("submission is idempotent", first.idempotentReplay === false && replay.idempotentReplay === true && replay.case.id === first.case.id);
  check("journey version is stored", first.case.journeyVersion === 2);

  const second = await investmentCaseService.ensureFromJourney({
    actor,
    name: answers.fullName,
    mobile: answers.mobile,
    answers: { ...answers, objective: "retirement" },
    submissionKey: "mf-phase2-submission-2",
    ownerName: "MF RM",
  });
  check("one contact can have a second case", second.case.id !== first.case.id && second.case.contactId === first.case.contactId);

  const contact = await prisma.ecmContact.findUnique({ where: { id: first.case.contactId } });
  check("investor role is additive", (contact?.roles ?? []).includes("investor") && (contact?.additionalRoles ?? []).concat(contact?.primaryRole ?? "").includes("investor"));

  let missingBlocked = false;
  try {
    await investmentCaseService.recordSuitability({ caseId: first.case.id, actor, objective: "wealth_creation" });
  } catch {
    missingBlocked = true;
  }
  check("missing suitability inputs are rejected", missingBlocked);
  const assessment = await investmentCaseService.recordSuitability({
    caseId: first.case.id,
    actor,
    objective: "wealth_creation",
    horizon: "7 years",
    riskProfile: "moderate",
    liquidityNeeds: "No withdrawal planned",
    investmentExperience: "Existing mutual fund SIP",
    rationale: "Inputs recorded. No approved methodology is available.",
  });
  const again = await investmentCaseService.recordSuitability({
    caseId: first.case.id,
    actor,
    objective: "wealth_creation",
    horizon: "7 years",
    riskProfile: "moderate",
    liquidityNeeds: "No withdrawal planned",
    investmentExperience: "Existing mutual fund SIP",
    rationale: "Second version. Prior version remains.",
  });
  check("suitability stays pending policy", assessment.status === "assessment_pending_policy" && again.version === assessment.version + 1);
  const storedAssessments = await prisma.enterpriseInvestmentSuitabilityAssessment.count({ where: { caseId: first.case.id } });
  check("prior suitability version remains", storedAssessments === 2);

  let approvalBlocked = false;
  try {
    await investmentCaseService.approveRecommendation();
  } catch {
    approvalBlocked = true;
  }
  check("recommendation approval is disabled", approvalBlocked);

  await prisma.enterpriseInvestmentScheme.upsert({
    where: { organizationId_schemeCode: { organizationId: first.case.organizationId, schemeCode: "SYNTHETIC-UNAPPROVED-1" } },
    update: { approvalStatus: "unapproved", schemeStatus: "inactive" },
    create: {
      organizationId: first.case.organizationId,
      schemeCode: "SYNTHETIC-UNAPPROVED-1",
      schemeName: "Synthetic unapproved scheme",
      approvalStatus: "unapproved",
      schemeStatus: "inactive",
      source: "phase2-test",
      createdBy: rm.id,
    },
  });
  const recommendable = await investmentCaseService.listRecommendableSchemes();
  check("unapproved scheme is not recommendable", recommendable.length === 0);

  const draft = await investmentCaseService.addDraftRecommendation({
    caseId: first.case.id,
    actor,
    rationale: "Synthetic draft. Not approved.",
    suitabilityAssessmentId: assessment.id,
    lines: [
      { schemeReference: "SYNTHETIC-UNAPPROVED-1", schemeLabel: "Synthetic unapproved scheme", allocationAmount: "60000", allocationPercent: "60", investmentMode: "lump_sum", rationale: "Draft lump sum" },
      { schemeReference: "SYNTHETIC-UNAPPROVED-1", schemeLabel: "Synthetic unapproved scheme", allocationAmount: "3000", allocationPercent: "60", investmentMode: "sip", rationale: "Draft SIP" },
    ],
  });
  check("draft recommendation stays draft", draft.approval === "draft" && draft.recommendation.status === "draft");

  const transaction = draft.recommendation.lines.length
    ? await prisma.enterpriseInvestmentTransaction.findFirst({ where: { recommendationLineId: draft.recommendation.lines[0].id } })
    : null;
  if (!transaction) {
    check("draft created a transaction", false);
  } else {
    let jumpBlocked = false;
    try {
      await investmentCaseService.updateTransaction({
        caseId: first.case.id,
        transactionId: transaction.id,
        status: "confirmed_executed",
        evidence: {
          transactionReference: "SYN-REF",
          confirmationDate: "2026-11-22",
          channel: "synthetic",
          confirmingEmployeeId: rm.id,
          evidenceStatus: "supplied",
        },
        actor,
      });
    } catch {
      jumpBlocked = true;
    }
    const afterJump = await prisma.enterpriseInvestmentTransaction.findUnique({ where: { id: transaction.id } });
    check("invalid transition leaves the status unchanged", jumpBlocked && afterJump?.status === "proposed");

    await investmentCaseService.updateTransaction({ caseId: first.case.id, transactionId: transaction.id, status: "customer_interested", actor });
    await investmentCaseService.updateTransaction({ caseId: first.case.id, transactionId: transaction.id, status: "customer_consented", actor });
    await investmentCaseService.updateTransaction({ caseId: first.case.id, transactionId: transaction.id, status: "processing", actor });
    await investmentCaseService.updateTransaction({ caseId: first.case.id, transactionId: transaction.id, status: "submitted", actor });
    let textBlocked = false;
    try {
      await investmentCaseService.updateTransaction({
        caseId: first.case.id,
        transactionId: transaction.id,
        status: "confirmed_executed",
        confirmationEvidence: "synthetic-external-confirmation",
        actor,
      });
    } catch {
      textBlocked = true;
    }
    const confirmed = await investmentCaseService.updateTransaction({
      caseId: first.case.id,
      transactionId: transaction.id,
      status: "confirmed_executed",
      evidence: {
        transactionReference: "SYN-REF",
        confirmationDate: "2026-11-22",
        channel: "synthetic",
        confirmingEmployeeId: rm.id,
        evidenceStatus: "supplied",
      },
      actor,
    });
    check("text evidence is rejected and structured evidence is stored as supplied", textBlocked && confirmed.evidenceStatus === "supplied" && confirmed.evidenceReference === "SYN-REF");
  }

  const prepared = await investmentCaseService.preparePresentation({ caseId: first.case.id, actor });
  const storageRef = prepared.presentation.storageRef ?? "";
  check("presentation file exists and stays unapproved", existsSync(storageRef) && prepared.presentation.approvalStatus === "draft" && prepared.presentation.deliveryStatus === "not_sent");
  const listing = execFileSync("tar", ["-tf", storageRef], { encoding: "utf8" });
  const slideCount = listing.split(/\r?\n/).filter((line) => /ppt\/slides\/slide\d+\.xml$/.test(line)).length;
  check("presentation opens as a PowerPoint package", listing.includes("ppt/presentation.xml") && slideCount >= 8 && slideCount <= 12);
  const preparedAgain = await investmentCaseService.preparePresentation({ caseId: first.case.id, actor });
  check("a later presentation does not replace the earlier file", preparedAgain.presentation.version === prepared.presentation.version + 1 && preparedAgain.presentation.storageRef !== storageRef && existsSync(storageRef));

  const delivery = await investmentCaseService.requestPresentationDelivery({
    recipientEmail: "phase2@example.test",
    presentationVersion: prepared.presentation.version,
  });
  check("delivery request does not send", delivery.sent === false);

  let supervisorBlocked = false;
  try {
    await investmentCaseService.recordSuitability({
      caseId: first.case.id,
      actor: { userId: supervisor.id, role: "MANAGER", email: supervisor.email },
      objective: "wealth_creation",
      horizon: "7 years",
      riskProfile: "moderate",
      liquidityNeeds: "No withdrawal planned",
      investmentExperience: "Existing mutual fund SIP",
      rationale: "Supervisor must not write.",
    });
  } catch (error) {
    supervisorBlocked = error instanceof InvestmentAccessError;
  }
  check("supervisor cannot modify by hierarchy alone", supervisorBlocked);

  let strangerBlocked = false;
  try {
    await investmentCaseService.preparePresentation({
      caseId: first.case.id,
      actor: { userId: stranger.id, role: "ANALYST", email: stranger.email },
    });
  } catch (error) {
    strangerBlocked = error instanceof InvestmentAccessError;
  }
  check("unrelated employee cannot prepare a presentation", strangerBlocked);

  const after = {
    opportunities: await prisma.enterpriseOpportunity.count(),
    deals: await prisma.enterpriseDeal.count(),
  };
  check("loan records were not created", before.opportunities === after.opportunities && before.deals === after.deals);

  const { signAccessToken } = await import("../server/services/token.service");
  const token = signAccessToken({ userId: rm.id, email: rm.email, role: "ANALYST" });
  const journeyRoute = await import("../src/app/api/investments/journey/route");
  const approveRoute = await import("../src/app/api/investments/cases/[caseId]/recommendations/approve/route");
  const schemeRoute = await import("../src/app/api/investments/schemes/route");
  const journeyResponse = await journeyRoute.GET(new Request("http://127.0.0.1/api/investments/journey", { headers: { authorization: `Bearer ${token}` } }));
  const journeyBody = (await journeyResponse.json()) as { data?: { published?: boolean; journey?: { fields?: Array<{ fieldId: string; required: boolean }> } } };
  const marketing = journeyBody.data?.journey?.fields?.find((field) => field.fieldId === "consentMarketing");
  check("private journey preview stays unpublished", journeyResponse.status === 200 && journeyBody.data?.published === false && marketing?.required === false);
  const approveResponse = await approveRoute.POST(new Request("http://127.0.0.1/api/investments/cases/x/recommendations/approve", { method: "POST", headers: { authorization: `Bearer ${token}` } }));
  check("approval endpoint stays disabled", approveResponse.status === 409);
  const schemeResponse = await schemeRoute.GET(new Request("http://127.0.0.1/api/investments/schemes", { headers: { authorization: `Bearer ${token}` } }));
  const schemeBody = (await schemeResponse.json()) as { data?: { schemes?: unknown[] } };
  check("scheme endpoint returns no recommendable scheme", schemeResponse.status === 200 && (schemeBody.data?.schemes?.length ?? 1) === 0);

  if (failures.length) {
    console.error(`FAILED ${failures.join(", ")}`);
    process.exit(1);
  }
  console.log("MF_PHASE2_DB_OK");
  await prisma.$disconnect();
}

main().catch((error) => {
  const text = error instanceof Error ? error.message : "FAIL";
  console.error(text.replace(/postgresql:\/\/\S+/gi, "postgresql://redacted"));
  process.exit(1);
});
