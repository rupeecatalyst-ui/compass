/**
 * Executes the revised CHANAKYA Radar classifier.
 * Uses the explicit acceptance calendar only. Production policy stays unapproved.
 */
import { classifyRadarOperationalDeal } from "../src/lib/chanakya-radar/operational-classification.ts";
import { buildOperationalRadarDashboard } from "../src/lib/chanakya-radar/operational-dashboard.ts";
import { resolveApprovedRadarWorkingDayPolicy, RADAR_ACCEPTANCE_TEST_POLICY } from "../src/lib/chanakya-radar/operational-policy.ts";
import { countWorkingDaysElapsed } from "../src/lib/chanakya-radar/working-days.ts";
import { filterFilesByRadarScope } from "../src/lib/chanakya-radar/portfolio-scope.ts";
import { RADAR_SECURED_STANDARD_PRODUCT_CODES, RADAR_UNSECURED_FAST_PRODUCT_CODES } from "../src/constants/chanakya-radar-operational.ts";
import { CANONICAL_PRODUCT_MASTER_SEED } from "../src/constants/enterprise-product-master/canonical-catalog.ts";

const policy = RADAR_ACCEPTANCE_TEST_POLICY;
const failures = [];

function check(name, actual, expected) {
  if (actual !== expected) failures.push(`${name}: expected ${expected}, got ${actual}`);
}

function ist(day) {
  return new Date(`${day}T04:00:00.000Z`);
}

const origin = "2026-12-07";
const day = {
  0: ist("2026-12-07"),
  1: ist("2026-12-08"),
  2: ist("2026-12-09"),
  3: ist("2026-12-10"),
  4: ist("2026-12-11"),
  5: ist("2026-12-14"),
  6: ist("2026-12-15"),
  7: ist("2026-12-16"),
  8: ist("2026-12-17"),
  9: ist("2026-12-18"),
  10: ist("2026-12-21"),
};

function base(productCode, extra = {}) {
  return {
    dealId: "deal-1",
    productCode,
    createdAt: day[0].toISOString(),
    stageEnteredAt: day[0].toISOString(),
    grossStage: "logged_in_wip",
    events: [],
    ...extra,
  };
}

function classified(productCode, asOf, extra = {}) {
  const result = classifyRadarOperationalDeal(base(productCode, extra), policy, asOf);
  if (result.status !== "classified") {
    failures.push(`${productCode} @ ${asOf.toISOString()} was ${result.status}: ${result.reason}`);
    return null;
  }
  return result;
}

check("production policy remains unapproved", resolveApprovedRadarWorkingDayPolicy(), null);

for (const [offset, quadrant] of [
  [0, "on_track"],
  [3, "on_track"],
  [4, "follow_up_required"],
  [6, "follow_up_required"],
  [7, "needs_attention"],
  [9, "needs_attention"],
  [10, "at_risk"],
]) {
  const result = classified("LAP", day[offset]);
  if (result) check(`secured silent day ${offset}`, result.quadrant, quadrant);
}

for (const [offset, quadrant] of [
  [0, "on_track"],
  [2, "on_track"],
  [3, "follow_up_required"],
  [4, "follow_up_required"],
  [5, "needs_attention"],
  [6, "needs_attention"],
  [7, "at_risk"],
]) {
  const result = classified("PERSONAL_LOAN", day[offset]);
  if (result) check(`unsecured silent day ${offset}`, result.quadrant, quadrant);
}

const car = classified("car_loan", day[7]);
if (car) {
  check("car loan category", car.category, "unsecured_fast");
  check("car loan day 7", car.quadrant, "at_risk");
}

const recoveredDocument = classified("LAP", day[10], {
  events: [{ id: "doc-1", eventType: "document_attached", occurredAt: day[10].toISOString(), summary: "Bank statement" }],
});
if (recoveredDocument) {
  check("document attachment recovers to follow-up", recoveredDocument.quadrant, "follow_up_required");
  check("document attachment wording", recoveredDocument.lastActivityLabel, "Document attached — Bank statement");
}

const recoveredTask = classified("LAP", day[0], {
  events: [{ id: "task-1", eventType: "task_created", occurredAt: day[0].toISOString() }],
});
if (recoveredTask) {
  check("task creation recovers to follow-up", recoveredTask.quadrant, "follow_up_required");
  check("task creation is not completion", recoveredTask.lastActivityLabel.includes("completed"), false);
}

const taskUpdate = classified("PERSONAL_LOAN", day[0], {
  events: [{ id: "task-2", eventType: "task_updated", occurredAt: day[0].toISOString(), payload: { status: "open" } }],
});
if (taskUpdate) {
  check("task update recovers to follow-up", taskUpdate.quadrant, "follow_up_required");
  check("task update wording", taskUpdate.lastActivityLabel, "Task updated");
}

const rejection = classified("LAP", day[0], {
  events: [{ id: "doc-2", eventType: "document_status_changed", occurredAt: day[0].toISOString(), payload: { fromStatus: "received", toStatus: "rejected" } }],
});
if (rejection) {
  check("document rejection recovers to follow-up", rejection.quadrant, "follow_up_required");
  check("document rejection wording", rejection.lastActivityLabel, "Document rejected");
}

const forward = classified("LAP", day[0], {
  stageEnteredAt: day[0].toISOString(),
  events: [{
    id: "stage-1",
    eventType: "stage_transition",
    occurredAt: day[0].toISOString(),
    payload: { fromGrossStage: "prelogin", toGrossStage: "logged_in_wip" },
  }],
});
if (forward) {
  check("forward progression", forward.quadrant, "on_track");
  check("forward resets stage age", forward.stageAgeWorkingDays, 0);
  check("forward resets activity age", forward.workingDaysSinceActivity, 0);
}

const activityOnly = classified("LAP", day[4], {
  stageEnteredAt: day[0].toISOString(),
  events: [{ id: "note-1", eventType: "note_added", occurredAt: day[4].toISOString(), summary: "Called customer" }],
});
if (activityOnly) {
  check("activity without progression", activityOnly.quadrant, "follow_up_required");
  check("activity clock reset", activityOnly.workingDaysSinceActivity, 0);
  check("stage clock retained", activityOnly.stageAgeWorkingDays, 4);
}

const viewed = classified("LAP", day[10], {
  events: [{ id: "view-1", eventType: "opened", occurredAt: day[10].toISOString() }],
});
if (viewed) check("viewing does not reset inactivity", viewed.quadrant, "at_risk");

const refreshed = classified("LAP", day[10], {
  events: [{ id: "sync-1", eventType: "snapshot_generated", occurredAt: day[10].toISOString() }],
});
if (refreshed) check("snapshot generation does not reset inactivity", refreshed.quadrant, "at_risk");

const duplicate = classified("LAP", day[4], {
  events: [
    { id: "same", eventType: "note_added", occurredAt: day[0].toISOString() },
    { id: "same", eventType: "note_added", occurredAt: day[4].toISOString() },
  ],
});
if (duplicate) check("duplicate event does not extend freshness", duplicate.workingDaysSinceActivity, 4);

const backward = classified("LAP", day[0], {
  events: [{
    id: "back-1",
    eventType: "stage_transition",
    occurredAt: day[0].toISOString(),
    payload: { fromGrossStage: "final_approved", toGrossStage: "logged_in_wip" },
  }],
});
if (backward) check("backward movement is not On Track", backward.quadrant, "follow_up_required");

const hold = classified("LAP", day[0], { grossStage: "hold" });
if (hold) {
  check("hold day 0 is not automatic At Risk", hold.quadrant, "on_track");
  check("hold remains visible", hold.onHold, true);
}

const lost = classifyRadarOperationalDeal(base("LAP", { grossStage: "lost" }), policy, day[0]);
check("lost is excluded", lost.status, "excluded");
const rejected = classifyRadarOperationalDeal(base("LAP", { lifecycleStatus: "rejected" }), policy, day[0]);
check("rejected is excluded", rejected.status, "excluded");

const missing = classifyRadarOperationalDeal({
  dealId: "missing",
  productCode: "LAP",
  createdAt: null,
  stageEnteredAt: null,
  grossStage: "prelogin",
  events: [],
}, policy, day[0]);
check("missing timestamps", missing.status, "data_quality");

const unmapped = classifyRadarOperationalDeal(base("GOLD_LOAN"), policy, day[0]);
check("unmapped product", unmapped.status, "unclassified");

const left = classified("LAP", day[10], { dealId: "left" });
const right = classified("PERSONAL_LOAN", day[0], {
  dealId: "right",
  events: [{ id: "right-note", eventType: "note_added", occurredAt: day[0].toISOString() }],
});
if (left && right) {
  check("sibling deal stays isolated", left.quadrant, "at_risk");
  check("active sibling stays separate", right.quadrant, "follow_up_required");
}

check(
  "weekend span is one working day",
  countWorkingDaysElapsed(ist("2026-12-04"), ist("2026-12-07"), policy),
  1,
);
check(
  "holiday is excluded",
  countWorkingDaysElapsed(day[0], day[4], { ...policy, holidays: ["2026-12-10"] }),
  3,
);
check(
  "IST date boundary stays on one civil day",
  countWorkingDaysElapsed(new Date("2026-12-07T20:00:00.000Z"), new Date("2026-12-08T03:30:00.000Z"), policy),
  0,
);
check("same civil day is zero", countWorkingDaysElapsed(day[0], new Date("2026-12-07T12:00:00.000Z"), policy), 0);

const dashboard = buildOperationalRadarDashboard({
  deals: [base("LAP", { dealNumber: "RC-1", borrower: "Asha", amount: 2_500_000 })],
  policy,
  asOf: day[2],
});
check("snapshot carries the rule", dashboard.rows[0]?.quadrant, "on_track");
check("snapshot reason is the creation rule", dashboard.rows[0]?.classificationReason.includes("initial freshness window"), true);
check("snapshot health matches the quadrant anchor", dashboard.rows[0]?.dealHealthScore, 92);

const scoped = filterFilesByRadarScope(
  [
    { id: "mine", archived: false, primaryOwnerUserId: "user-1", relationshipManagerUserId: "user-1", assignedUserIds: ["user-1"] },
    { id: "other", archived: false, primaryOwnerUserId: "user-2", relationshipManagerUserId: "user-2", assignedUserIds: ["user-2"] },
  ],
  "my_portfolio",
  { actorRm: "Asha", role: "RM", actorUserId: "user-1" },
);
check("portfolio scope keeps own deal", scoped.some((file) => file.id === "mine"), true);
check("portfolio scope hides another deal", scoped.some((file) => file.id === "other"), false);

const mapped = new Set([...RADAR_SECURED_STANDARD_PRODUCT_CODES, ...RADAR_UNSECURED_FAST_PRODUCT_CODES]);
const unclassifiedCodes = CANONICAL_PRODUCT_MASTER_SEED.filter((product) => !mapped.has(product.code)).map((product) => product.code);
check("vehicle loan is explicitly fast", mapped.has("VEHICLE_LOAN"), true);
check("gold loan stays unclassified", unclassifiedCodes.includes("GOLD_LOAN"), true);

if (failures.length) {
  console.error(`RADAR_OPERATIONAL_ACCEPTANCE_FAIL ${failures.length}`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log("RADAR_OPERATIONAL_ACCEPTANCE_PASS");
console.log(`secured_codes=${RADAR_SECURED_STANDARD_PRODUCT_CODES.join(",")}`);
console.log(`fast_codes=${RADAR_UNSECURED_FAST_PRODUCT_CODES.join(",")}`);
console.log(`unclassified_codes=${unclassifiedCodes.join(",")}`);
