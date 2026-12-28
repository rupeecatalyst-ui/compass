import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { resolveCanonicalLenderIdentity, type LenderIdentityRecord } from "@/lib/enterprise-lender-registry/canonical-identity";
import { executeLapJourney } from "@/lib/governed-customer-questionnaire/lap-execute";
import { lapLocalProgrammes } from "@/lib/governed-customer-questionnaire/lap-fixtures";
import { customerInputFromCompassAnswers } from "@/lib/home-loan-recommendation/compass-answers";
import { runHomeLoanRecommendationEngine, type AssessableProgramme } from "@/lib/home-loan-recommendation/engine";
import { projectHlBtEngineRecommendations } from "../../../server/services/compass-customer-gateway/compass-recommendations.service";
import { answersToSnapshotFields } from "../../../server/services/compass-customer-gateway/compass-opportunity-projection";
import { resolveCompassLenderPreferences } from "./borrower-lender-selection";
import { preferenceNamesIncumbent, transferIncumbentReference } from "./transfer-incumbent-lender";

const directory: LenderIdentityRecord[] = [
  { id: "hdfc-bank", code: "HDFC", label: "HDFC Bank", aliases: ["HDFC", "HDFC Bank Ltd", "Housing Development Finance Corporation Bank"] },
  { id: "hdfc-credila", code: "HDFC_CREDILA", label: "HDFC Credila", aliases: ["Credila"] },
  { id: "axis-bank", code: "AXIS", label: "Axis Bank", aliases: ["UTI Bank"] },
  { id: "icici-bank", code: "ICICI", label: "ICICI Bank", aliases: ["Shared Name"] },
  { id: "icici-hfc", code: "ICICI_HFC", label: "ICICI Home Finance", aliases: ["Shared Name"] },
  { id: "old-axis", code: "AXIS_OLD", label: "Axis Old", isDeleted: true, deletionReason: "CO-ARCH-004 duplicate merge into AXIS" },
];

const canonical = (reference: string) => {
  const identity = resolveCanonicalLenderIdentity(reference, directory);
  return identity.status === "resolved" ? identity.lenderId : null;
};

// P1-15 canonical identity through approved aliases
for (const reference of ["hdfc-bank", "lender:hdfc-bank", "HDFC", "hdfc bank", "HDFC Bank Ltd", "Housing Development Finance Corporation Bank"]) {
  assert.equal(canonical(reference), "hdfc-bank", reference);
}
assert.equal(canonical("UTI Bank"), "axis-bank");
assert.equal(canonical("old-axis"), "axis-bank");

// P1-16 distinct institutions and ambiguous mappings
assert.equal(canonical("HDFC Credila"), "hdfc-credila");
assert.equal(canonical("ICICI Home Finance"), "icici-hfc");
assert.equal(resolveCanonicalLenderIdentity("Shared Name", directory).status, "ambiguous");
assert.equal(resolveCanonicalLenderIdentity("HDF", directory).status, "unresolved");

const programme = (lenderId: string, lenderDisplayName: string, minRoiPercent: number, productCode = "HOME_LOAN_BT") =>
  ({
    id: `${productCode}-${lenderId}`,
    lenderId,
    code: `${productCode}_${lenderId}`,
    label: lenderDisplayName,
    versionNumber: 1,
    isDeleted: false,
    enabled: true,
    isLivePublished: true,
    publicationState: "published",
    completenessState: "complete",
    approvalStatus: "approved",
    lifecycleStatus: "active",
    status: "active",
    maxTenureMonths: 360,
    maxLtvPercent: 90,
    maxFoirPercent: 70,
    minRoiPercent,
    maxLoanAmountExact: "50000000",
    lenderDisplayName,
    lenderCategory: "A",
    calculationComplete: true,
    productCode,
  }) as unknown as AssessableProgramme;

const lenders: Array<[string, string, number]> = [
  ["hdfc-bank", "HDFC Bank", 7.25],
  ["hdfc-credila", "HDFC Credila", 7.5],
  ["axis-bank", "Axis Bank", 7.75],
];
const btProgrammes = lenders.map(([id, name, roi]) => programme(id, name, roi));
const abhiraj = {
  employmentTypeCode: "salaried",
  currentLendingInstitution: "hdfc-bank",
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
const now = new Date("2026-12-28T00:00:00.000Z");
const assess = (answers: Record<string, string>, programmes = btProgrammes, productCode: "home-loan" | "home-loan-balance-transfer" = "home-loan-balance-transfer") => {
  const customer = customerInputFromCompassAnswers(productCode, answers);
  if (customer.incumbentLenderId) customer.incumbentLenderId = canonical(customer.incumbentLenderId);
  return projectHlBtEngineRecommendations(runHomeLoanRecommendationEngine({ customer, programmes, now }));
};
const names = (result: { cards: Array<{ displayName: string }> }) => result.cards.map((card) => card.displayName);

// P1-13 / P1-14
const unexcluded = projectHlBtEngineRecommendations(
  runHomeLoanRecommendationEngine({
    customer: { ...customerInputFromCompassAnswers("home-loan-balance-transfer", abhiraj), incumbentLenderId: null },
    programmes: btProgrammes,
    now,
  }),
);
assert.deepEqual(names(unexcluded), ["HDFC Bank", "HDFC Credila", "Axis Bank"]);
const excluded = assess(abhiraj);
assert.deepEqual(names(excluded), ["HDFC Credila", "Axis Bank"]);
assert.deepEqual(excluded.cards.map((card) => card.rank), [1, 2]);
assert.deepEqual(names(assess({ ...abhiraj, currentLendingInstitution: "HDFC Bank Ltd" })), ["HDFC Credila", "Axis Bank"]);
assert.deepEqual(names(assess({ ...abhiraj, currentLendingInstitution: "hdfc-credila" })), ["HDFC Bank", "Axis Bank"]);

// P1-26 remaining calculations are unchanged
for (const card of excluded.cards) {
  const before = unexcluded.cards.find((item) => item.programmeId === card.programmeId)!;
  assert.equal(card.estimatedEmiLabel, before.estimatedEmiLabel);
  assert.equal(card.interestRateLabel, before.interestRateLabel);
  assert.equal(card.tenureLabel, before.tenureLabel);
  assert.equal(card.tentativeOfferRupees, before.tentativeOfferRupees);
}

// P1-17 incumbent cannot be selected
const hdfcCard = unexcluded.cards[0]!;
const hdfcPreference = { lenderRef: hdfcCard.lenderRef, lenderName: hdfcCard.displayName, programmeRef: hdfcCard.programmeId! };
assert.deepEqual(
  resolveCompassLenderPreferences({
    previous: [],
    submitted: { selectedLenderPreferences: JSON.stringify([hdfcPreference]) },
    eligible: excluded.cards,
  }),
  [],
);
const links = [{ id: "HOME_LOAN_BT-hdfc-bank", code: "HOME_LOAN_BT_hdfc-bank", lenderId: "hdfc-bank" }];
assert.equal(preferenceNamesIncumbent(hdfcPreference, "hdfc-bank", links), true);
assert.equal(preferenceNamesIncumbent({ lenderRef: "lender:HOME_LOAN_BT_hdfc-bank" }, "hdfc-bank", links), true);
assert.equal(preferenceNamesIncumbent({ lenderRef: "lender:other", programmeRef: "HOME_LOAN_BT-hdfc-bank" }, "hdfc-bank", links), true);
assert.equal(preferenceNamesIncumbent({ lenderRef: "lender:hdfc-credila", programmeRef: "x" }, "hdfc-bank", links), false);

// P1-20 changing the incumbent reassesses
assert.deepEqual(names(assess({ ...abhiraj, currentLendingInstitution: "axis-bank" })), ["HDFC Bank", "HDFC Credila"]);

// P1-21 no alternative lender
const none = assess(abhiraj, [btProgrammes[0]!]);
assert.equal(none.cards.length, 0);
assert.ok(none.assistedOffer);

// P1-22 / P1-23 / P1-24 LAP transfer
const ashok = {
  mobile: "9000000001",
  displayName: "Ashok Test",
  employmentTypeCode: "self-employed-business",
  businessConstitution: "proprietorship",
  natureOfBusiness: "manufacturing",
  businessVintageYears: "12",
  annualTurnover: "24000000",
  propertyType: "residential",
  propertyOccupancy: "self_occupied",
  propertyCity: "Mumbai",
  propertyMarketValue: "15000000",
  existingMortgage: "yes",
  currentLendingInstitution: "hdfc-bank",
  outstandingLoanAmount: "3000000",
  fundingIntent: "balance_transfer_top_up",
  additionalFunding: "2000000",
  cibilBand: "band_750_plus",
  repaymentHistory: "all_on_time",
};
assert.equal(transferIncumbentReference("loan-against-property", ashok), "hdfc-bank");
assert.equal(transferIncumbentReference("loan-against-property", { ...ashok, fundingIntent: "balance_transfer" }), "hdfc-bank");
assert.equal(transferIncumbentReference("loan-against-property", { ...ashok, existingMortgage: "no" }), null);
const lap = executeLapJourney({ answers: ashok, programmes: lapLocalProgrammes(), incumbentLenderId: "hdfc-bank" });
assert.deepEqual(lap.errors, []);
assert.deepEqual(names(lap.recommendations), ["Axis Bank"]);
assert.equal(lap.recommendations.cards[0]?.rank, 1);
assert.ok(lap.assessments.every((row) => row.collateral.requestedTotalFunding === "5000000.00"));
assert.equal(answersToSnapshotFields(ashok).requestedAmount, 5000000);
const lapAlias = executeLapJourney({
  answers: { ...ashok, currentLendingInstitution: "HDFC Bank Ltd" },
  programmes: lapLocalProgrammes(),
  incumbentLenderId: canonical("HDFC Bank Ltd"),
});
assert.deepEqual(names(lapAlias.recommendations), ["Axis Bank"]);
const lapNone = executeLapJourney({
  answers: { ...ashok, propertyType: "commercial" },
  programmes: lapLocalProgrammes(),
  incumbentLenderId: "hdfc-bank",
});
assert.equal(lapNone.recommendations.cards.length, 0);
assert.equal(lapNone.recommendations.assistedOffer?.specialistReviewRequired, true);

// P1-25 non-transfer journeys keep every lender
assert.equal(transferIncumbentReference("home-loan", abhiraj), null);
assert.equal(transferIncumbentReference("personal-loan", abhiraj), null);
assert.equal(transferIncumbentReference("business-loan", abhiraj), null);
const fresh = assess(
  { ...abhiraj, requestedAmountLabel: "5000000" },
  lenders.map(([id, name, roi]) => programme(id, name, roi, "HOME_LOAN")),
  "home-loan",
);
assert.deepEqual(names(fresh), ["HDFC Bank", "HDFC Credila", "Axis Bank"]);
const { currentLendingInstitution, outstandingLoanAmount, fundingIntent, additionalFunding, ...lapFresh } = ashok;
void [currentLendingInstitution, outstandingLoanAmount, fundingIntent, additionalFunding];
const freshLap = executeLapJourney({
  answers: { ...lapFresh, existingMortgage: "no", freshFunding: "5000000" },
  programmes: lapLocalProgrammes(),
  incumbentLenderId: "hdfc-bank",
});
assert.equal(freshLap.recommendations.cards.length, 2);

// P1-18 / P1-19 server enforcement points
const service = readFileSync(resolve("server/services/compass-customer-gateway/compass-journey.service.ts"), "utf8");
const section = (from: string, to: string) => service.slice(service.indexOf(from), service.indexOf(to, service.indexOf(from)));
assert.match(section("async patchAnswers(", "async resume("), /loadGovernedSelectionCards[\s\S]*withoutTransferIncumbent/);
assert.match(section("async resume(", "async analyze("), /revalidatedResumeAnswers/);
assert.match(section("async analyze(", "async submit("), /resolveTransferIncumbentLenderId/);
assert.match(section("async submit(", "async talkToExpert("), /INCUMBENT_LENDER_NOT_TRANSFER_DESTINATION/);

console.log("transfer-incumbent-lender.proof: ok");
