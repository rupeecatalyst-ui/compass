import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { categorisePublishedInterestRate } from "@/lib/lender-category-gate/roi-category-configuration";
import {
  createFileRoiCategoryConfigurationStore,
  readStoredRoiCategory,
  saveRoiCategoryDraft,
  transitionStoredRoiCategory,
} from "@/lib/lender-category-gate/roi-category-store";

const directory = mkdtempSync(path.join(tmpdir(), "roi-category-"));
const filePath = path.join(directory, "configurations.json");

async function publish(input: {
  organizationId: string;
  productCode: string;
  securityProfile: "secured" | "unsecured";
  categoryAAtMost: string;
  categoryBAtMost: string;
}) {
  const maker = createFileRoiCategoryConfigurationStore(filePath);
  const drafted = await saveRoiCategoryDraft(maker, { ...input, makerUserId: "maker" });
  if (!drafted.ok) throw new Error(drafted.reason);
  const submitted = await transitionStoredRoiCategory(maker, {
    organizationId: input.organizationId,
    rowId: drafted.row.id,
    action: "submit_review",
    actorUserId: "maker",
  });
  if (!submitted.ok) throw new Error(submitted.reason);
  const approved = await transitionStoredRoiCategory(maker, {
    organizationId: input.organizationId,
    rowId: drafted.row.id,
    action: "approve",
    actorUserId: "checker",
  });
  if (!approved.ok) throw new Error(approved.reason);
  const activated = await transitionStoredRoiCategory(maker, {
    organizationId: input.organizationId,
    rowId: drafted.row.id,
    action: "activate",
    actorUserId: "checker",
  });
  if (!activated.ok) throw new Error(activated.reason);
}

function shownCategory(result: ReturnType<typeof categorisePublishedInterestRate>): string | null {
  return result.status === "category" ? result.category : result.status;
}

async function main() {
  const makerStore = createFileRoiCategoryConfigurationStore(filePath);
  const drafted = await saveRoiCategoryDraft(makerStore, {
    organizationId: "org-restart",
    makerUserId: "maker",
    productCode: "WORKING_CAPITAL_SECURED",
    securityProfile: "secured",
    categoryAAtMost: "8",
    categoryBAtMost: "10.50",
  });
  if (!drafted.ok) throw new Error(drafted.reason);
  const submitted = await transitionStoredRoiCategory(makerStore, {
    organizationId: "org-restart",
    rowId: drafted.row.id,
    action: "submit_review",
    actorUserId: "maker",
  });
  if (!submitted.ok) throw new Error(submitted.reason);
  const blocked = await transitionStoredRoiCategory(createFileRoiCategoryConfigurationStore(filePath), {
    organizationId: "org-restart",
    rowId: drafted.row.id,
    action: "approve",
    actorUserId: "maker",
  });
  if (blocked.ok) throw new Error("maker approved");
  assert.equal(blocked.reason, "ROI_CATEGORY_MAKER_CHECKER");
  const approved = await transitionStoredRoiCategory(createFileRoiCategoryConfigurationStore(filePath), {
    organizationId: "org-restart",
    rowId: drafted.row.id,
    action: "approve",
    actorUserId: "checker",
  });
  if (!approved.ok) throw new Error(approved.reason);
  const activated = await transitionStoredRoiCategory(createFileRoiCategoryConfigurationStore(filePath), {
    organizationId: "org-restart",
    rowId: drafted.row.id,
    action: "activate",
    actorUserId: "checker",
  });
  if (!activated.ok) throw new Error(activated.reason);

  await publish({
    organizationId: "org-restart",
    productCode: "WORKING_CAPITAL_SECURED",
    securityProfile: "secured",
    categoryAAtMost: "8",
    categoryBAtMost: "10.50",
  });
  const reloaded = createFileRoiCategoryConfigurationStore(filePath);
  const first = await readStoredRoiCategory(reloaded, "org-restart", "WORKING_CAPITAL_SECURED", "secured");
  if (first.resolution.status !== "effective") throw new Error(first.resolution.status);
  assert.equal(first.resolution.versionNumber, 2);
  assert.equal(shownCategory(categorisePublishedInterestRate("8.00", first.resolution)), "A");

  await publish({
    organizationId: "org-restart",
    productCode: "WORKING_CAPITAL_SECURED",
    securityProfile: "secured",
    categoryAAtMost: "7.25",
    categoryBAtMost: "9.125",
  });
  const restarted = createFileRoiCategoryConfigurationStore(filePath);
  const second = await readStoredRoiCategory(restarted, "org-restart", "WORKING_CAPITAL_SECURED", "secured");
  if (second.resolution.status !== "effective") throw new Error(second.resolution.status);
  assert.equal(second.resolution.versionNumber, 3);
  assert.equal(shownCategory(categorisePublishedInterestRate("8.00", second.resolution)), "B");
  assert.equal(second.statement, "ROI category configuration version 3 is in effect.");

  const otherSession = await readStoredRoiCategory(
    createFileRoiCategoryConfigurationStore(filePath),
    "org-other-session",
    "WORKING_CAPITAL_SECURED",
    "secured",
  );
  assert.equal(otherSession.resolution.status, "missing");
  assert.equal(otherSession.statement, "ROI category configuration is not published.");

  const persisted = readFileSync(filePath, "utf8");
  assert.equal(persisted.includes("7.25"), true);
  assert.equal(persisted.includes("categoryAAtMost\": \"9\""), false);
  const schema = readFileSync(path.join(process.cwd(), "prisma/schema.prisma"), "utf8");
  assert.equal(schema.includes("model RoiCategoryConfiguration"), true);
  const migration = readFileSync(
    path.join(process.cwd(), "prisma/migrations/20261207153000_roi_category_configuration/migration.sql"),
    "utf8",
  );
  assert.equal(migration.includes("CREATE TABLE \"roi_category_configurations\""), true);
  rmSync(directory, { recursive: true, force: true });
  console.log("ROI_CATEGORY_ADMINISTRATION: PASS");
}

void main();
