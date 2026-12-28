/**
 * Integration regression for incumbent-lender exclusion in COMPASS transfer journeys.
 * Runs only against a loopback Catalyst One server backed by a loopback database
 * with isolated outbound transport.
 *
 * COMPASS_ISOLATED_C1_URL=http://127.0.0.1:3000 npx tsx scripts/co-compass-transfer-incumbent-integration.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PrismaClient, type Prisma } from "@prisma/client";
import { preferenceAnswers, type CompassSelectedLender } from "../src/lib/compass-customer-gateway/borrower-lender-selection";
import type { CompassAnalysisDto, CompassRecommendationCardDto } from "../src/types/compass-customer-gateway";

const env = Object.fromEntries(
  readFileSync(".env.local", "utf8")
    .split(/\r?\n/)
    .filter((line) => /^[A-Z0-9_]+=/.test(line))
    .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1).trim()]),
);
const base = process.env.COMPASS_ISOLATED_C1_URL ?? "";
const loopback = (value: string | undefined) => {
  try {
    return ["127.0.0.1", "localhost"].includes(new URL(value ?? "").hostname);
  } catch {
    return false;
  }
};
if (!loopback(base) || !loopback(env.DATABASE_URL) || !loopback(env.DIRECT_URL)) {
  throw new Error("Refusing to run: server and database must both be loopback.");
}
if (env.ECC_OPERATIONAL_ISOLATED_TRANSPORT !== "isolated" || env.COMPASS_OTP_ENABLED !== "false") {
  throw new Error("Refusing to run: outbound transport is not isolated.");
}
const prisma = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL } } });

async function call<T = Record<string, unknown>>(path: string, token: string | null, body: unknown = {}, method = "POST") {
  const response = await fetch(`${base}/api/compass/journey/${path}`, {
    method,
    headers: {
      "x-compass-gateway-key": env.COMPASS_GATEWAY_API_KEY!,
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: method === "GET" ? undefined : JSON.stringify(body),
    redirect: "manual",
    signal: AbortSignal.timeout(180_000),
  });
  const json = (await response.json().catch(() => ({}))) as { data?: T; error?: { code?: string } };
  return { status: response.status, data: json.data as T, code: json.error?.code };
}

let sequence = 0;
async function journey(productCode: string, answers: Record<string, string>) {
  sequence += 1;
  const mobile = `9${String(Date.now()).slice(-7)}${String(sequence).padStart(2, "0")}`;
  const started = await call<{ journeySessionToken: string; opportunityRef: string }>("start", null, {
    productCode,
    mobile,
    displayName: "Synthetic Incumbent Test",
  });
  assert.ok(started.data?.journeySessionToken, `start ${started.status}`);
  const token = started.data.journeySessionToken;
  const saved = await call("answers", token, { answers }, "PATCH");
  assert.equal(saved.status, 200, `answers ${saved.code}`);
  return { token, ref: started.data.opportunityRef };
}

async function analyze(token: string) {
  const result = await call<CompassAnalysisDto>("analyze", token);
  assert.equal(result.status, 200, `analyze ${result.code}`);
  return result.data;
}

const preference = (card: CompassRecommendationCardDto) => ({
  lenderRef: card.lenderRef,
  lenderName: card.displayName,
  programmeRef: card.programmeId ?? "",
});

async function select(token: string, preferences: Array<ReturnType<typeof preference>>) {
  const saved = await call("answers", token, { answers: { selectedLenderPreferences: JSON.stringify(preferences) } }, "PATCH");
  assert.equal(saved.status, 200);
}

async function stored(ref: string) {
  const row = await prisma.enterpriseOpportunity.findFirstOrThrow({ where: { opportunityNumber: ref } });
  return { row, snapshot: row.snapshot as Record<string, unknown> & { compassSelectedLenders?: CompassSelectedLender[]; compassAnswers: Record<string, unknown> } };
}

async function seedLegacyPreference(ref: string, legacy: ReturnType<typeof preference>) {
  const { row, snapshot } = await stored(ref);
  const selection: CompassSelectedLender = { ...legacy, programmeVersion: null };
  await prisma.enterpriseOpportunity.update({
    where: { id: row.id },
    data: {
      snapshot: {
        ...snapshot,
        compassSelectedLender: selection,
        compassSelectedLenders: [selection],
        compassAnswers: { ...snapshot.compassAnswers, ...preferenceAnswers([selection]) },
      } as Prisma.InputJsonValue,
    },
  });
}

const consent = { consentAccepted: true, lenderShareAccepted: true, declarationsAccepted: true };

async function main() {
  const lender = async (code: string) => prisma.enterpriseLender.findFirstOrThrow({ where: { code, isDeleted: false } });
  const hdfc = await lender("HDFC");
  const axis = await lender("AXIS");
  const credila = await prisma.enterpriseLender.findFirstOrThrow({ where: { label: { contains: "Credila" }, isDeleted: false } });

  const abhiraj = {
    employmentTypeCode: "salaried",
    currentLendingInstitution: hdfc.id,
    outstandingLoanAmountLabel: "5000000",
    requestedTenureMonths: "180",
    ageYears: "38",
    residency: "resident",
    propertyCity: "mumbai-mh",
    propertyCategory: "residential",
    constructionStatus: "ready",
    propertyValueLabel: "15000000",
    monthlyIncomeLabel: "200000",
    existingMonthlyObligations: "0",
    approxCibilScore: "700_749",
    repaymentTrack: "yes",
  };
  const refs = (analysis: CompassAnalysisDto) => analysis.recommendations.cards.map((card) => card.lenderRef);

  // P1-14
  const bt = await journey("home-loan-balance-transfer", abhiraj);
  const btResult = await analyze(bt.token);
  assert.equal(btResult.assessmentOutcome, "lender_recommendations");
  assert.ok(!refs(btResult).includes(`lender:${hdfc.id}`));
  assert.equal(btResult.requestedAmount, 5_000_000);
  console.log(`P1-14 PASS ${btResult.recommendations.cards.length} destinations without HDFC Bank`);

  // P1-16 a distinct institution leaves HDFC Bank available
  const other = await journey("home-loan-balance-transfer", { ...abhiraj, currentLendingInstitution: credila.id });
  const otherResult = await analyze(other.token);
  const hdfcCard = otherResult.recommendations.cards.find((card) => card.lenderRef === `lender:${hdfc.id}`);
  assert.ok(hdfcCard, "HDFC Bank remains a destination when the incumbent is HDFC Credila");
  console.log("P1-16 PASS HDFC Credila incumbent does not exclude HDFC Bank");

  // P1-26 the remaining order and commercials are unchanged
  const expected = otherResult.recommendations.cards.filter((card) => card.lenderRef !== `lender:${hdfc.id}`);
  assert.deepEqual(
    btResult.recommendations.cards.map((card) => [card.programmeId, card.interestRateLabel, card.estimatedEmiLabel, card.tenureLabel]),
    expected.map((card) => [card.programmeId, card.interestRateLabel, card.estimatedEmiLabel, card.tenureLabel]),
  );
  assert.deepEqual(btResult.recommendations.cards.map((card) => card.rank), btResult.recommendations.cards.map((_, i) => i + 1));
  console.log("P1-26 PASS remaining ranking and commercials unchanged");

  // P1-15 alias
  const alias = await journey("home-loan-balance-transfer", { ...abhiraj, currentLendingInstitution: "HDFC Bank Ltd" });
  assert.ok(!refs(await analyze(alias.token)).includes(`lender:${hdfc.id}`));
  console.log("P1-15 PASS approved alias excludes HDFC Bank");

  // P1-17
  await select(bt.token, [preference(hdfcCard)]);
  assert.equal((await stored(bt.ref)).snapshot.compassSelectedLenders?.length ?? 0, 0);
  const valid = preference(btResult.recommendations.cards[0]!);
  await select(bt.token, [preference(hdfcCard), valid]);
  assert.deepEqual((await stored(bt.ref)).snapshot.compassSelectedLenders?.map((item) => item.lenderRef), [valid.lenderRef]);
  console.log("P1-17 PASS incumbent preference rejected, valid preference stored");

  // P1-18
  await seedLegacyPreference(bt.ref, preference(hdfcCard));
  const resumed = await call<{ answers: Record<string, unknown> }>("resume", bt.token, undefined, "GET");
  assert.equal(resumed.data.answers.selectedLenderPreferences, "[]");
  assert.equal((await stored(bt.ref)).snapshot.compassSelectedLenders?.length, 0);
  console.log("P1-18 PASS legacy incumbent preference removed on resume");

  // P1-19
  await seedLegacyPreference(bt.ref, preference(hdfcCard));
  const rejected = await call("submit", bt.token, consent);
  assert.equal(rejected.status, 409);
  assert.equal(rejected.code, "INCUMBENT_LENDER_NOT_TRANSFER_DESTINATION");
  assert.equal((await stored(bt.ref)).snapshot.compassSubmittedAt, undefined);
  console.log("P1-19 PASS submission with incumbent destination rejected");

  // P1-20
  await select(other.token, [preference(hdfcCard)]);
  assert.equal((await stored(other.ref)).snapshot.compassSelectedLenders?.[0]?.lenderRef, `lender:${hdfc.id}`);
  await call("answers", other.token, { answers: { currentLendingInstitution: hdfc.id } }, "PATCH");
  assert.equal((await stored(other.ref)).snapshot.compassSelectedLenders?.length, 0);
  assert.ok(!refs(await analyze(other.token)).includes(`lender:${hdfc.id}`));
  await call("answers", other.token, { answers: { currentLendingInstitution: axis.id } }, "PATCH");
  const changed = refs(await analyze(other.token));
  assert.ok(changed.includes(`lender:${hdfc.id}`) && !changed.includes(`lender:${axis.id}`));
  console.log("P1-20 PASS changing the incumbent reassesses and drops the stale preference");

  // P1-23 / P1-24
  const ashok = {
    employmentTypeCode: "self-employed-business",
    businessConstitution: "proprietorship",
    natureOfBusiness: "manufacturing",
    businessVintageYears: "12",
    annualTurnover: "24000000",
    propertyType: "commercial",
    propertyOccupancy: "self_occupied",
    propertyCity: "mumbai-mh",
    propertyMarketValue: "15000000",
    existingMortgage: "yes",
    currentLendingInstitution: hdfc.id,
    outstandingLoanAmount: "3000000",
    fundingIntent: "balance_transfer_top_up",
    additionalFunding: "2000000",
    cibilBand: "band_750_plus",
    repaymentHistory: "all_on_time",
  };
  const hdfcProgrammes = new Set(
    (await prisma.enterpriseLenderProgram.findMany({ where: { lenderId: hdfc.id }, select: { code: true } })).map((row) => row.code),
  );
  const lap = await journey("loan-against-property", ashok);
  const lapResult = await analyze(lap.token);
  assert.equal(lapResult.assessmentOutcome, "lender_recommendations");
  assert.ok(lapResult.recommendations.cards.every((card) => !hdfcProgrammes.has(card.programmeId ?? "")));
  assert.equal(lapResult.requestedAmount, 5_000_000);
  const lapOther = await journey("loan-against-property", { ...ashok, currentLendingInstitution: credila.id });
  const lapHdfc = (await analyze(lapOther.token)).recommendations.cards.find((card) => hdfcProgrammes.has(card.programmeId ?? ""));
  assert.ok(lapHdfc);
  await select(lap.token, [preference(lapHdfc)]);
  assert.equal((await stored(lap.ref)).snapshot.compassSelectedLenders?.length ?? 0, 0);
  await seedLegacyPreference(lap.ref, preference(lapHdfc));
  assert.equal((await call("submit", lap.token, consent)).code, "INCUMBENT_LENDER_NOT_TRANSFER_DESTINATION");
  await call("resume", lap.token, undefined, "GET");
  assert.equal((await stored(lap.ref)).snapshot.compassSelectedLenders?.length, 0);
  console.log(`P1-23 PASS LAP ${lapResult.recommendations.cards.length} destinations without HDFC Bank`);
  console.log("P1-24 PASS LAP combined funding 5000000");

  // P1-25
  const { currentLendingInstitution, outstandingLoanAmount, fundingIntent, additionalFunding, ...lapBase } = ashok;
  void [currentLendingInstitution, outstandingLoanAmount, fundingIntent, additionalFunding];
  const freshLap = await journey("loan-against-property", { ...lapBase, existingMortgage: "no", freshFunding: "5000000" });
  assert.ok((await analyze(freshLap.token)).recommendations.cards.some((card) => hdfcProgrammes.has(card.programmeId ?? "")));
  const { currentLendingInstitution: _lender, outstandingLoanAmountLabel, repaymentTrack, ...hlBase } = abhiraj;
  void [_lender, outstandingLoanAmountLabel, repaymentTrack];
  const freshHl = await journey("home-loan", { ...hlBase, requestedAmountLabel: "5000000" });
  assert.ok(refs(await analyze(freshHl.token)).includes(`lender:${hdfc.id}`));
  console.log("P1-25 PASS non-transfer journeys keep HDFC Bank");

  console.log("co-compass-transfer-incumbent-integration: PASS");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
