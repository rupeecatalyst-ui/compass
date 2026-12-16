import assert from "node:assert/strict";
import { roiCategoryMarks } from "@/lib/commercial-intelligence/bands";
import {
  COMMERCIAL_SCORING_PROFILES,
  approvedCommercialScoringContract,
  approvedScoringRows,
  createCommercialScoringDraftRow,
  resolveEffectiveCommercialScoring,
  resolveHistoricalCommercialScoring,
  transitionCommercialScoringConfiguration,
  validateCommercialScoringContract,
} from "@/lib/commercial-intelligence/scoring-configuration";

const approved = approvedCommercialScoringContract("PERSONAL_LOAN", "unsecured");
assert.ok(approved);
assert.equal(approved.roiMarks.A, "20");
assert.equal(approved.weights.roi + approved.weights.ltv + approved.weights.financial + approved.weights.bureau + approved.weights.conduct, 100);
assert.equal(approvedCommercialScoringContract("HOME_LOAN", "secured"), null);

const rows = approvedScoringRows("PERSONAL_LOAN", "unsecured");
const effective = resolveEffectiveCommercialScoring({ rows, productCode: "PERSONAL_LOAN", securityProfile: "unsecured" });
assert.equal(effective.status, "effective");
if (effective.status === "effective") {
  assert.equal((roiCategoryMarks("A", effective.contract) as { marks: string }).marks, "20.000000");
}

const otherOrg = approvedScoringRows("LAP", "secured");
const isolated = resolveEffectiveCommercialScoring({
  rows: otherOrg,
  productCode: "PERSONAL_LOAN",
  securityProfile: "unsecured",
});
assert.equal(isolated.status, "missing");
assert.equal(roiCategoryMarks("A", null).status, "invalid");

const overlap = structuredClone(approved);
overlap.ltvAtLeast = [
  { floor: "60", marks: "20" },
  { floor: "70", marks: "17" },
];
assert.equal(validateCommercialScoringContract(overlap, "unsecured").ok, false);

const overweight = structuredClone(approved);
overweight.roiMarks = { ...overweight.roiMarks, A: "21" };
assert.equal(validateCommercialScoringContract(overweight, "unsecured").ok, false);

const changed = structuredClone(approved);
changed.roiMarks = { ...changed.roiMarks, A: "19" };
const draft = createCommercialScoringDraftRow({
  id: "test-version",
  makerUserId: "maker-a",
  productCode: "PERSONAL_LOAN",
  securityProfile: "unsecured",
  contract: changed,
  effectiveFrom: "2026-02-01T00:00:00.000Z",
  existing: rows,
});
assert.equal(draft.ok, true);
if (!draft.ok) throw new Error("draft");
const reviewed = transitionCommercialScoringConfiguration({ rows: [...rows, draft.row], rowId: draft.row.id, action: "submit_review", actorUserId: "maker-a" });
assert.equal(reviewed.ok, true);
if (!reviewed.ok) throw new Error("review");
const approvedRows = transitionCommercialScoringConfiguration({ rows: reviewed.rows, rowId: draft.row.id, action: "approve", actorUserId: "checker-b" });
assert.equal(approvedRows.ok, true);
if (!approvedRows.ok) throw new Error("approve");
const sameActor = transitionCommercialScoringConfiguration({ rows: reviewed.rows, rowId: draft.row.id, action: "approve", actorUserId: "maker-a" });
assert.equal(sameActor.ok, false);
const activated = transitionCommercialScoringConfiguration({ rows: approvedRows.rows, rowId: draft.row.id, action: "activate", actorUserId: "checker-b" });
assert.equal(activated.ok, true);
if (!activated.ok) throw new Error("activate");
const next = resolveEffectiveCommercialScoring({ rows: activated.rows, productCode: "PERSONAL_LOAN", securityProfile: "unsecured", asOf: "2026-03-01T00:00:00.000Z" });
assert.equal(next.status, "effective");
if (next.status === "effective") assert.equal((roiCategoryMarks("A", next.contract) as { marks: string }).marks, "19.000000");
const history = resolveHistoricalCommercialScoring(activated.rows, rows[0]!.id);
assert.equal(history.status, "effective");
if (history.status === "effective") assert.equal(history.contract.roiMarks.A, "20");

for (const profile of COMMERCIAL_SCORING_PROFILES) {
  const contract = approvedCommercialScoringContract(profile.productCode, profile.securityProfile);
  assert.ok(contract, profile.productCode);
  assert.equal(validateCommercialScoringContract(contract, profile.securityProfile).ok, true);
  const rows = approvedScoringRows(profile.productCode, profile.securityProfile);
  const effective = resolveEffectiveCommercialScoring({
    rows,
    productCode: profile.productCode,
    securityProfile: profile.securityProfile,
  });
  assert.equal(effective.status, "effective");
  if (effective.status !== "effective") throw new Error(profile.productCode);
  assert.equal((roiCategoryMarks("A", effective.contract) as { marks: string }).marks, "20.000000");
  assert.equal(resolveEffectiveCommercialScoring({
    rows: [],
    productCode: profile.productCode,
    securityProfile: profile.securityProfile,
  }).status, "missing");
  const broken = structuredClone(rows[0]!);
  broken.contract = {
    ...broken.contract,
    weights: { ...broken.contract.weights, roi: broken.contract.weights.roi + 1 },
  };
  const invalid = resolveEffectiveCommercialScoring({
    rows: [broken],
    productCode: profile.productCode,
    securityProfile: profile.securityProfile,
  });
  assert.equal(invalid.status, "invalid");
  if (invalid.status === "invalid") assert.equal(invalid.reason, "SCORING_WEIGHTS_NOT_100");
  assert.equal(roiCategoryMarks("A", null).status, "invalid");
}
assert.equal(COMMERCIAL_SCORING_PROFILES.length, 7);
assert.equal(approvedCommercialScoringContract("HOME_LOAN", "secured"), null);
assert.equal(approvedCommercialScoringContract("HOME_LOAN_BT", "secured"), null);

console.log("SCORING_CONFIGURATION: PASS");
