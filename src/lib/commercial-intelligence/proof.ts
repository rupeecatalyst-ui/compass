import assert from "node:assert/strict";
import { categoryFromMinimumRoi } from "@/lib/lender-category-gate/category";
import {
  activateRoiCategoryConfiguration,
  createRoiCategoryDraftRow,
  planRoiCategoryConfigurationDraft,
} from "@/lib/lender-category-gate/roi-category-configuration";
import { scoreProgrammes } from "@/lib/product-recommendation/score";
import { createCriterionEvaluatorRegistry } from "@/lib/product-recommendation/registry";
import type { ActiveRecommendationRuleSet, CriterionEvaluator } from "@/lib/product-recommendation/types";
import { addExactMarks } from "@/lib/commercial-intelligence/exact-marks";
import {
  cibilMarks,
  permissibleLtvMarks,
  roiCategoryMarks,
  standardConductMarks,
  workingCapitalConductMarks,
} from "@/lib/commercial-intelligence/bands";
import { composeCommercialScore } from "@/lib/commercial-intelligence/compose";
import { approvedCommercialScoringContract } from "@/lib/commercial-intelligence/scoring-configuration";
import {
  dbrCapacity,
  financialMarksForRatio,
  maximumPermittedCapacity,
  minimumRequiredCapacity,
  minimumTurnoverCapacity,
  negativeIncomeAgainstPolicy,
  weakestFinancialMark,
  zeroProfitAgainstMinimum,
} from "@/lib/commercial-intelligence/financial";
import { resolveRoiAuthority } from "@/lib/commercial-intelligence/roi-authority";
import { parseExactPercent } from "@/lib/product-programme-operations/money";

const curve = approvedCommercialScoringContract("PERSONAL_LOAN", "unsecured");

assert.equal(addExactMarks(["21.33", "10.67"]), "32.000000");
assert.equal(addExactMarks(["20", "40", "21.33", "0"]), "81.330000");
assert.equal(addExactMarks(["8", "21.33", "10.67"]), "40.000000");

assert.equal(categoryFromMinimumRoi("13", { categoryAAtMost: "13", categoryBAtMost: "18" }), "A");
assert.equal(categoryFromMinimumRoi("13.000001", { categoryAAtMost: "13", categoryBAtMost: "18" }), "B");
assert.equal(categoryFromMinimumRoi("18", { categoryAAtMost: "13", categoryBAtMost: "18" }), "B");
assert.equal(categoryFromMinimumRoi("18.000001", { categoryAAtMost: "13", categoryBAtMost: "18" }), "C");
assert.equal(categoryFromMinimumRoi("9.50", { categoryAAtMost: "9.50", categoryBAtMost: "11.50" }), "A");
assert.equal(categoryFromMinimumRoi("9.500001", { categoryAAtMost: "9.50", categoryBAtMost: "11.50" }), "B");
assert.equal(categoryFromMinimumRoi("11.50", { categoryAAtMost: "9.50", categoryBAtMost: "11.50" }), "B");
assert.equal(categoryFromMinimumRoi("11.500001", { categoryAAtMost: "9.50", categoryBAtMost: "11.50" }), "C");
assert.equal(categoryFromMinimumRoi(null, { categoryAAtMost: "13", categoryBAtMost: "18" }), null);

const ROI_PROFILES = [
  ["personal-loan", "13", "18"],
  ["lap", "9", "11"],
  ["unsecured-business-loan", "15", "20"],
  ["education-secured", "9.50", "11.50"],
  ["education-unsecured", "10.50", "13"],
  ["working-capital-secured", "9", "11"],
  ["working-capital-unsecured", "12", "16"],
] as const;
for (const [profile, categoryA, categoryB] of ROI_PROFILES) {
  const limits = { categoryAAtMost: categoryA, categoryBAtMost: categoryB };
  assert.equal(categoryFromMinimumRoi(nextBelow(categoryA), limits), "A", profile);
  assert.equal(categoryFromMinimumRoi(categoryA, limits), "A", profile);
  assert.equal(categoryFromMinimumRoi(nextAbove(categoryA), limits), "B", profile);
  assert.equal(categoryFromMinimumRoi(nextBelow(categoryB), limits), "B", profile);
  assert.equal(categoryFromMinimumRoi(categoryB, limits), "B", profile);
  assert.equal(categoryFromMinimumRoi(nextAbove(categoryB), limits), "C", profile);
}

function shiftMillionths(value: string, delta: bigint): string {
  const [whole, fraction = ""] = value.split(".");
  const digits = (fraction + "000000").slice(0, 6);
  const bumped = (BigInt(whole) * 1_000_000n) + BigInt(digits) + delta;
  if (bumped < 0n) return "0";
  const nextWhole = bumped / 1_000_000n;
  const nextFraction = (bumped % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
  return nextFraction ? `${nextWhole}.${nextFraction}` : String(nextWhole);
}

function nextAbove(value: string): string {
  return shiftMillionths(value, 1n);
}

function nextBelow(value: string): string {
  return shiftMillionths(value, -1n);
}

function ratio(value: string, security: "secured" | "unsecured") {
  return financialMarksForRatio(parseExactPercent(value, "ratio")!, security, curve);
}
assert.equal(ratio("150", "secured").status === "scored" && ratio("150", "secured").status === "scored" ? (ratio("150", "secured") as { marks: string }).marks : "", "20.000000");
assert.equal((ratio("149.999999", "secured") as { marks: string }).marks, "17.000000");
assert.equal((ratio("125", "unsecured") as { marks: string }).marks, "34.000000");
assert.equal((ratio("124.999999", "unsecured") as { marks: string }).marks, "28.000000");
assert.equal((ratio("110", "secured") as { marks: string }).marks, "14.000000");
assert.equal((ratio("109.999999", "secured") as { marks: string }).marks, "10.000000");
assert.equal((ratio("100.000001", "unsecured") as { marks: string }).marks, "20.000000");
assert.equal((ratio("100", "unsecured") as { marks: string }).marks, "10.000000");
assert.equal((ratio("100", "secured") as { marks: string }).marks, "5.000000");
assert.equal(ratio("99.999999", "secured").status, "fails_mandatory");

assert.equal((permissibleLtvMarks("70", curve) as { marks: string }).marks, "20.000000");
assert.equal((permissibleLtvMarks("69.999999", curve) as { marks: string }).marks, "17.000000");
assert.equal((permissibleLtvMarks("60", curve) as { marks: string }).marks, "17.000000");
assert.equal((permissibleLtvMarks("50", curve) as { marks: string }).marks, "14.000000");
assert.equal((permissibleLtvMarks("40", curve) as { marks: string }).marks, "10.000000");
assert.equal((permissibleLtvMarks("39.999999", curve) as { marks: string }).marks, "5.000000");
assert.equal(permissibleLtvMarks(null, curve).status, "pending");

assert.equal((cibilMarks({ firstTimeBorrower: false, exactScore: 750, band: null, state: "known", contract: curve }) as { marks: string }).marks, "15.000000");
assert.equal((cibilMarks({ firstTimeBorrower: false, exactScore: 749, band: null, state: "known", contract: curve }) as { marks: string }).marks, "12.000000");
assert.equal((cibilMarks({ firstTimeBorrower: false, exactScore: 700, band: null, state: "known", contract: curve }) as { marks: string }).marks, "12.000000");
assert.equal((cibilMarks({ firstTimeBorrower: false, exactScore: 699, band: null, state: "known", contract: curve }) as { marks: string }).marks, "8.000000");
assert.equal((cibilMarks({ firstTimeBorrower: false, exactScore: 650, band: null, state: "known", contract: curve }) as { marks: string }).marks, "8.000000");
assert.equal((cibilMarks({ firstTimeBorrower: false, exactScore: 649, band: null, state: "known", contract: curve }) as { marks: string }).marks, "4.000000");
assert.equal((cibilMarks({ firstTimeBorrower: true, exactScore: null, band: "band_650_699", state: "missing", contract: curve }) as { marks: string }).marks, "21.330000");
assert.equal((cibilMarks({ firstTimeBorrower: true, exactScore: null, band: "band_below_650", state: "missing", contract: curve }) as { marks: string }).marks, "10.670000");
assert.equal(cibilMarks({ firstTimeBorrower: false, exactScore: null, band: "not_known", state: "explicitly_unknown", contract: curve }).status, "pending");

assert.equal((standardConductMarks({
  firstTimeBorrower: false,
  repaymentState: "known",
  repaymentValue: "all_on_time",
  delayedState: "not_applicable",
  delayedValue: null,
  contract: curve,
}) as { marks: string }).marks, "25.000000");
assert.equal((standardConductMarks({
  firstTimeBorrower: false,
  repaymentState: "known",
  repaymentValue: "occasional",
  delayedState: "known",
  delayedValue: "2",
  contract: curve,
}) as { marks: string }).marks, "15.000000");
assert.equal(standardConductMarks({
  firstTimeBorrower: false,
  repaymentState: "known",
  repaymentValue: "all_on_time",
  delayedState: "known",
  delayedValue: "1",
  contract: curve,
}).status, "pending");
assert.equal(standardConductMarks({
  firstTimeBorrower: true,
  repaymentState: "not_applicable",
  repaymentValue: null,
  delayedState: "not_applicable",
  delayedValue: null,
  contract: curve,
}).status, "not_applicable");

assert.equal((workingCapitalConductMarks(["excess_utilisation", "lc_devolvement"], curve) as { marks: string }).marks, "10.000000");
assert.equal(workingCapitalConductMarks(["not_sure"], curve).status, "pending");
assert.equal((workingCapitalConductMarks(["all_regular"], curve) as { marks: string }).marks, "25.000000");

const zeroExposure = maximumPermittedCapacity({ actual: "0.00", permitted: "60.00", security: "unsecured", kind: "percent", contract: curve });
assert.equal(zeroExposure.status === "scored" ? zeroExposure.marks : "", "40.000000");
const undefinedRatio = maximumPermittedCapacity({ actual: "10.00", permitted: "0.00", security: "secured", kind: "percent", contract: curve });
assert.equal(undefinedRatio.status, "pending");
const negativeDbr = dbrCapacity({ netIncome: "100000.00", existingObligations: "-1.00", permittedDbr: "50.00", security: "unsecured", contract: curve });
assert.equal(negativeDbr.status, "invalid");
if (negativeDbr.status === "invalid") assert.equal(negativeDbr.reason, "NEGATIVE_DBR");
const zeroEmi = dbrCapacity({ netIncome: "100000.00", existingObligations: "0.00", permittedDbr: "50.00", security: "unsecured", contract: curve });
assert.equal(zeroEmi.status === "scored" ? zeroEmi.marks : "", "40.000000");
const zeroIncome = dbrCapacity({ netIncome: "0.00", existingObligations: "0.00", permittedDbr: "50.00", security: "unsecured", contract: curve });
assert.equal(zeroIncome.status, "pending");
const negativeSalary = dbrCapacity({ netIncome: "-1.00", existingObligations: "0.00", permittedDbr: "50.00", security: "unsecured", incomeKind: "salaried", contract: curve });
assert.equal(negativeSalary.status, "invalid");
if (negativeSalary.status === "invalid") assert.equal(negativeSalary.reason, "NEGATIVE_SALARIED_INCOME");
const negativeBusinessIncome = dbrCapacity({ netIncome: "-1.00", existingObligations: "0.00", permittedDbr: "50.00", security: "unsecured", incomeKind: "assessed_business", contract: curve });
assert.equal(negativeBusinessIncome.status, "pending");
if (negativeBusinessIncome.status === "pending") assert.equal(negativeBusinessIncome.reason, "UNDEFINED_FINANCIAL_RATIO");
const negativeBusinessPolicy = negativeIncomeAgainstPolicy({ actual: "-1.00", kind: "assessed_business", lenderMinimum: "1.00" });
assert.equal(negativeBusinessPolicy.status, "fails_mandatory");
const negativeTurnover = minimumTurnoverCapacity({ actual: "-1.00", required: "1000000.00", security: "unsecured", contract: curve });
assert.equal(negativeTurnover.status, "invalid");
if (negativeTurnover.status === "invalid") assert.equal(negativeTurnover.reason, "NEGATIVE_TURNOVER");
const turnoverBand = minimumTurnoverCapacity({ actual: "1500000.00", required: "1000000.00", security: "secured", contract: curve });
assert.equal(turnoverBand.status === "scored" ? turnoverBand.marks : "", "20.000000");
const zeroProfit = zeroProfitAgainstMinimum({ actualProfit: "0.00", requiredMinimum: null, security: "unsecured", contract: curve });
assert.equal(zeroProfit.status, "not_applicable");
const negativeProfit = zeroProfitAgainstMinimum({ actualProfit: "-1.00", requiredMinimum: "1.00", security: "secured", contract: curve });
assert.equal(negativeProfit.status, "fails_mandatory");
const weak = weakestFinancialMark([
  minimumRequiredCapacity({ actual: "150.00", required: "100.00", security: "unsecured", kind: "percent", contract: curve }),
  minimumRequiredCapacity({ actual: "100.00", required: "100.00", security: "unsecured", kind: "percent", contract: curve }),
]);
assert.equal(weak.status === "scored" ? weak.marks : "", "10.000000");

const preparation = resolveRoiAuthority({
  rows: [],
  productCode: "PERSONAL_LOAN",
  securityProfile: "unsecured",
  preparationLimits: { categoryAAtMost: "13", categoryBAtMost: "18" },
});
assert.equal(preparation.status, "preparation");
const drafted = createRoiCategoryDraftRow({
  id: "pl-draft",
  makerUserId: "maker",
  productCode: "PERSONAL_LOAN",
  securityProfile: "unsecured",
  categoryAAtMost: "13",
  categoryBAtMost: "18",
  existing: [],
});
assert.equal(drafted.ok, true);
if (drafted.ok) {
  const closed = resolveRoiAuthority({
    rows: [drafted.row],
    productCode: "PERSONAL_LOAN",
    securityProfile: "unsecured",
    preparationLimits: { categoryAAtMost: "13", categoryBAtMost: "18" },
  });
  assert.equal(closed.status, "fail_closed");
  const approved = { ...drafted.row, lifecycleStatus: "approved" as const, labelledUnapproved: false, simulationOnly: false, checkerUserId: "checker" };
  const activated = activateRoiCategoryConfiguration({ rows: [approved], rowId: approved.id, checkerUserId: "checker" });
  assert.equal(activated.ok, true);
  if (activated.ok) {
    const governed = resolveRoiAuthority({
      rows: activated.rows,
      productCode: "PERSONAL_LOAN",
      securityProfile: "unsecured",
      preparationLimits: { categoryAAtMost: "99", categoryBAtMost: "100" },
    });
    assert.equal(governed.status, "governed");
    if (governed.status === "governed") assert.equal(governed.limits.categoryAAtMost, "13.000000");
  }
}
assert.equal(planRoiCategoryConfigurationDraft({
  productCode: "HOME_LOAN",
  securityProfile: "secured",
  categoryAAtMost: "8",
  categoryBAtMost: "10",
  existing: [],
}).ok, false);
assert.equal(planRoiCategoryConfigurationDraft({
  productCode: "LAP",
  securityProfile: "secured",
  categoryAAtMost: "9",
  categoryBAtMost: "11",
  existing: [],
}).ok, true);

const ruleSet: ActiveRecommendationRuleSet = {
  id: "commercial",
  organizationId: "local",
  productCode: "PERSONAL_LOAN",
  lineageId: "commercial",
  versionNumber: 1,
  weights: { selected: { bureau: 40, other: 60 }, total: 100 },
  labelledUnapproved: false,
  simulationOnly: false,
  lifecycleStatus: "active",
};
const evaluator: CriterionEvaluator = ({ criterionKey, weightPercent }) => ({
  criterionKey,
  status: "scored",
  criterionScore: null,
  weightPercent,
  exactWeightedMarks: criterionKey === "bureau" ? "21.33" : "0",
  weightedContribution: null,
});
const scored = scoreProgrammes({
  ruleSet,
  registry: createCriterionEvaluatorRegistry({ bureau: evaluator, other: evaluator }),
  programmes: [{ programmeId: "P", context: {} }],
});
assert.equal(scored.ok, true);
if (scored.ok) assert.equal(scored.scores[0]?.matchPercentExact, "21.330000");

const complete = composeCommercialScore([
  roiCategoryMarks("A", curve),
  { status: "scored", marks: "40.000000" },
  { status: "scored", marks: "21.330000" },
  { status: "not_applicable" },
]);
assert.equal(complete.status === "complete" ? complete.matchPercentExact : "", "81.330000");
const withheld = composeCommercialScore([
  roiCategoryMarks("A", curve),
  { status: "pending", reason: "CIBIL_NOT_KNOWN" },
]);
assert.equal(withheld.status, "pending");

console.log("COMMERCIAL_INTELLIGENCE: PASS");
