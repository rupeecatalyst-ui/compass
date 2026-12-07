import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { categoryFromMinimumRoi } from "@/lib/lender-category-gate/category";
import {
  activateRoiCategoryConfiguration,
  categoriseFacilityRate,
  categorisePublishedInterestRate,
  planRoiCategoryConfigurationDraft,
  resolveEffectiveRoiCategoryConfiguration,
  type RoiCategoryConfigurationRow,
} from "@/lib/lender-category-gate/roi-category-configuration";
import { PERSONAL_LOAN_ROI_CATEGORY_LIMITS } from "@/lib/personal-loan-assessment/calculate";

function shownCategory(result: { status: string; category?: "A" | "B" | "C" | null }): string | null {
  return result.status === "category" ? (result.category ?? null) : result.status;
}

function approved(input: {
  id: string;
  productCode: string;
  securityProfile: "secured" | "unsecured";
  categoryAAtMost: string;
  categoryBAtMost: string;
  existing: RoiCategoryConfigurationRow[];
}): RoiCategoryConfigurationRow {
  const planned = planRoiCategoryConfigurationDraft({ ...input, existing: input.existing });
  assert.equal(planned.ok, true);
  if (!planned.ok) throw new Error(planned.reason);
  return {
    ...planned.row,
    id: input.id,
    makerUserId: "maker",
    checkerUserId: null,
    labelledUnapproved: false,
    simulationOnly: false,
    lifecycleStatus: "approved",
  };
}

const secured = approved({
  id: "wc-sec-1",
  productCode: "WORKING_CAPITAL_SECURED",
  securityProfile: "secured",
  categoryAAtMost: "8",
  categoryBAtMost: "10.50",
  existing: [],
});
let rows = activateRoiCategoryConfiguration({ rows: [secured], rowId: secured.id, checkerUserId: "checker" });
assert.equal(rows.ok, true);
if (!rows.ok) throw new Error(rows.reason);

const first = resolveEffectiveRoiCategoryConfiguration(rows.rows, "WORKING_CAPITAL_SECURED", "secured");
assert.equal(first.status, "effective");
if (first.status !== "effective") throw new Error(first.status);
assert.equal(shownCategory(categorisePublishedInterestRate("8.00", first)), "A");
assert.equal(shownCategory(categorisePublishedInterestRate("8.01", first)), "B");
assert.equal(shownCategory(categorisePublishedInterestRate("10.50", first)), "B");
assert.equal(shownCategory(categorisePublishedInterestRate("10.5", first)), "B");
assert.equal(shownCategory(categorisePublishedInterestRate("10.51", first)), "C");

const revised = approved({
  id: "wc-sec-2",
  productCode: "WORKING_CAPITAL_SECURED",
  securityProfile: "secured",
  categoryAAtMost: "7.25",
  categoryBAtMost: "9.125",
  existing: rows.rows,
});
rows = activateRoiCategoryConfiguration({ rows: [...rows.rows, revised], rowId: revised.id, checkerUserId: "checker" });
assert.equal(rows.ok, true);
if (!rows.ok) throw new Error(rows.reason);
const second = resolveEffectiveRoiCategoryConfiguration(rows.rows, "WORKING_CAPITAL_SECURED", "secured");
assert.equal(second.status, "effective");
assert.equal(second.status === "effective" ? second.versionNumber : 0, 2);
if (second.status !== "effective") throw new Error(second.status);
assert.equal(shownCategory(categorisePublishedInterestRate("8.00", second)), "B");

const unsecured = approved({
  id: "wc-unsec-1",
  productCode: "WORKING_CAPITAL_UNSECURED",
  securityProfile: "unsecured",
  categoryAAtMost: "11",
  categoryBAtMost: "14",
  existing: rows.rows,
});
const withUnsecured = activateRoiCategoryConfiguration({ rows: [...rows.rows, unsecured], rowId: unsecured.id, checkerUserId: "checker" });
assert.equal(withUnsecured.ok, true);
if (!withUnsecured.ok) throw new Error(withUnsecured.reason);
const unsecuredResolution = resolveEffectiveRoiCategoryConfiguration(withUnsecured.rows, "WORKING_CAPITAL_UNSECURED", "unsecured");
assert.equal(shownCategory(categorisePublishedInterestRate("10", unsecuredResolution)), "A");
assert.equal(shownCategory(categorisePublishedInterestRate("10", second)), "C");

const educationSecured = approved({
  id: "edu-sec-1",
  productCode: "EDUCATION_LOAN",
  securityProfile: "secured",
  categoryAAtMost: "6",
  categoryBAtMost: "8",
  existing: [],
});
const educationUnsecured = approved({
  id: "edu-unsec-1",
  productCode: "EDUCATION_LOAN",
  securityProfile: "unsecured",
  categoryAAtMost: "15",
  categoryBAtMost: "18",
  existing: [],
});
const educationRows = [educationSecured, educationUnsecured].flatMap((row) => {
  const activated = activateRoiCategoryConfiguration({ rows: [row], rowId: row.id, checkerUserId: "checker" });
  assert.equal(activated.ok, true);
  if (!activated.ok) throw new Error(activated.reason);
  return activated.rows;
});
const securedEducation = resolveEffectiveRoiCategoryConfiguration(educationRows, "EDUCATION_LOAN", "secured");
const unsecuredEducation = resolveEffectiveRoiCategoryConfiguration(educationRows, "EDUCATION_LOAN", "unsecured");
assert.equal(shownCategory(categorisePublishedInterestRate("7", securedEducation)), "B");
assert.equal(shownCategory(categorisePublishedInterestRate("7", unsecuredEducation)), "A");

assert.equal(resolveEffectiveRoiCategoryConfiguration([], "WORKING_CAPITAL_SECURED", "secured").status, "missing");
assert.equal(categorisePublishedInterestRate("8", { status: "missing" }).status, "missing");
assert.equal(planRoiCategoryConfigurationDraft({
  productCode: "WORKING_CAPITAL_SECURED",
  securityProfile: "secured",
  categoryAAtMost: "12",
  categoryBAtMost: "9",
  existing: [],
}).ok, false);
assert.equal(planRoiCategoryConfigurationDraft({
  productCode: "WORKING_CAPITAL_SECURED",
  securityProfile: "secured",
  categoryAAtMost: "8.1234567",
  categoryBAtMost: "10",
  existing: [],
}).ok, false);
assert.equal(planRoiCategoryConfigurationDraft({
  productCode: "HOME_LOAN",
  securityProfile: "secured",
  categoryAAtMost: "8",
  categoryBAtMost: "10",
  existing: [],
}).ok, false);

const unapproved = { ...secured, id: "unapproved", lifecycleStatus: "active" as const, labelledUnapproved: true };
assert.equal(resolveEffectiveRoiCategoryConfiguration([unapproved], "WORKING_CAPITAL_SECURED", "secured").status, "unapproved");
const draftOnly = { ...secured, lifecycleStatus: "draft" as const };
assert.equal(resolveEffectiveRoiCategoryConfiguration([draftOnly], "WORKING_CAPITAL_SECURED", "secured").status, "unapproved");

assert.equal(categoriseFacilityRate({
  facilityType: "letter_of_credit",
  rateOrCommission: "1.50",
  resolution: first,
}).status, "not_roi");
assert.equal(shownCategory(categoriseFacilityRate({
  facilityType: "cash_credit",
  rateOrCommission: "8",
  resolution: first,
})), "A");

assert.equal(categoryFromMinimumRoi("13", PERSONAL_LOAN_ROI_CATEGORY_LIMITS), "A");
assert.equal(categoryFromMinimumRoi("13.01", PERSONAL_LOAN_ROI_CATEGORY_LIMITS), "B");
assert.equal(readFileSync(path.join(process.cwd(), "src/lib/lender-category-gate/roi-category-configuration.ts"), "utf8").includes("categoryAAtMost: \"9\""), false);
assert.equal(readFileSync(path.join(process.cwd(), "compass/src/components/home-loan-experience/discovery/discovery-configured-question.tsx"), "utf8").includes("categoryFromMinimumRoi"), false);

console.log("ROI_CATEGORY_CONFIGURATION: PASS");
