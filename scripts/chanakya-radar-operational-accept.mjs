/**
 * R01 — executes the revised classifier and the certified snapshot composer.
 * Calendar: Monday–Saturday, Asia/Kolkata. No production database.
 */
import { classifyRadarOperationalDeal, resolveRadarOperationalCategory } from "../src/lib/chanakya-radar/operational-classification.ts";
import { projectDealAssociatedActivity } from "../src/lib/chanakya-radar/associated-activity.ts";
import { buildOperationalRadarDashboard } from "../src/lib/chanakya-radar/operational-dashboard.ts";
import {
  extractApprovedHolidayDates,
  resolveApprovedRadarWorkingDayPolicy,
} from "../src/lib/chanakya-radar/operational-policy.ts";
import { countWorkingDaysElapsed } from "../src/lib/chanakya-radar/working-days.ts";
import { filterFilesByRadarScope } from "../src/lib/chanakya-radar/portfolio-scope.ts";
import { CANONICAL_PRODUCT_MASTER_SEED } from "../src/constants/enterprise-product-master/canonical-catalog.ts";
import { composeMissionControlExecutiveSnapshot } from "../server/services/enterprise-metrics-engine/compose-mission-control-snapshot.ts";

const policy = resolveApprovedRadarWorkingDayPolicy();
const failures = [];

function check(name, actual, expected) {
  if (actual !== expected) failures.push(`${name}: expected ${expected}, got ${actual}`);
}

function ist(day) {
  return new Date(`${day}T04:00:00.000Z`);
}

const day = {
  0: ist("2026-12-07"),
  1: ist("2026-12-08"),
  2: ist("2026-12-09"),
  3: ist("2026-12-10"),
  4: ist("2026-12-11"),
  5: ist("2026-12-12"),
  6: ist("2026-12-14"),
  7: ist("2026-12-15"),
  8: ist("2026-12-16"),
  9: ist("2026-12-17"),
  10: ist("2026-12-18"),
};

for (const offset of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
  check(
    `calendar offset ${offset}`,
    countWorkingDaysElapsed(day[0], day[offset], policy),
    offset,
  );
}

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

check("approved week includes Saturday", policy.workingWeekdays.includes(6), true);
check("approved week excludes Sunday", policy.workingWeekdays.includes(7), false);
check("timezone is Asia/Kolkata", policy.timeZone, "Asia/Kolkata");
check("empty holiday calendar stays empty", extractApprovedHolidayDates([]).length, 0);
check(
  "stored holiday date is read",
  extractApprovedHolidayDates([{ date: "2026-12-25" }]).join(","),
  "2026-12-25",
);

check("Friday to Saturday", countWorkingDaysElapsed(ist("2026-12-04"), ist("2026-12-05"), policy), 1);
check("Saturday to Sunday", countWorkingDaysElapsed(ist("2026-12-05"), ist("2026-12-06"), policy), 0);
check("Saturday to Monday", countWorkingDaysElapsed(ist("2026-12-05"), ist("2026-12-07"), policy), 1);
check("Friday to Monday", countWorkingDaysElapsed(ist("2026-12-04"), ist("2026-12-07"), policy), 2);
check(
  "Saturday holiday is excluded",
  countWorkingDaysElapsed(day[0], day[6], { ...policy, holidays: ["2026-12-12"] }),
  5,
);
check("same civil day is zero", countWorkingDaysElapsed(day[0], new Date("2026-12-07T12:00:00.000Z"), policy), 0);
check(
  "IST date boundary stays on one civil day",
  countWorkingDaysElapsed(new Date("2026-12-07T20:00:00.000Z"), new Date("2026-12-08T03:30:00.000Z"), policy),
  0,
);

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
  check("car loan basis", resolveRadarOperationalCategory("car_loan").basis, "explicit_fast_exception");
  check("car loan day 7", car.quadrant, "at_risk");
}
check("commercial vehicle stays secured", resolveRadarOperationalCategory("COMMERCIAL_VEHICLE_LOAN").category, "secured_standard");
check("LAP balance transfer uses LAP", resolveRadarOperationalCategory("LAP").category, "secured_standard");

const recoveredDocument = classified("LAP", day[10], {
  events: [{ id: "doc-1", eventType: "document_attached", occurredAt: day[10].toISOString(), summary: "Bank statement" }],
});
if (recoveredDocument) {
  check("document attachment recovers to follow-up", recoveredDocument.quadrant, "follow_up_required");
  check("document attachment wording", recoveredDocument.lastActivityLabel, "Document attached — Bank statement");
}

const taskEvents = projectDealAssociatedActivity([
  { source: "enterprise_task", id: "ete-1", dealId: "deal-1", occurredAt: day[10].toISOString(), action: "created", summary: "Call the customer" },
  { source: "document_registry", id: "doc-opp", dealId: null, opportunityId: "opp-1", occurredAt: day[10].toISOString(), action: "uploaded" },
]);
const recoveredTask = classified("LAP", day[10], { events: taskEvents });
if (recoveredTask) {
  check("task creation recovers to follow-up", recoveredTask.quadrant, "follow_up_required");
  check("task creation is not completion", recoveredTask.lastActivityLabel.includes("completed"), false);
  check("opportunity document is not applied", taskEvents.length, 1);
}

const rejection = classified("LAP", day[0], {
  events: [{ id: "doc-2", eventType: "document_status_changed", occurredAt: day[0].toISOString(), payload: { fromStatus: "received", toStatus: "rejected" } }],
});
if (rejection) {
  check("document rejection recovers to follow-up", rejection.quadrant, "follow_up_required");
  check("document rejection wording", rejection.lastActivityLabel, "Document rejected");
}

const forward = classified("LAP", day[0], {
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

const hold = classifyRadarOperationalDeal(base("LAP", { grossStage: "hold" }), policy, day[10]);
check("hold is outside the four classifications", hold.status, "held");
check("hold is not At Risk", hold.quadrant, undefined);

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

const unmapped = classifyRadarOperationalDeal(base("NOT_A_PRODUCT"), policy, day[0]);
check("unmapped product", unmapped.status, "unclassified");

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

const matrix = CANONICAL_PRODUCT_MASTER_SEED.map((product) => {
  const resolved = resolveRadarOperationalCategory(product.code);
  return `${product.code}:${resolved.category}:${resolved.basis}`;
});
check("every catalog product is mapped", matrix.some((line) => line.endsWith(":null:unmapped")), false);

function apiDeal(overrides) {
  return {
    id: "deal-1",
    dealNumber: "RC-1",
    rowVersion: 1,
    grossStage: "logged_in_wip",
    lifecycleStatus: "active",
    archived: false,
    isDeleted: false,
    productCode: "LAP",
    productLabel: "Loan Against Property",
    createdAt: day[0].toISOString(),
    stageEnteredAt: day[0].toISOString(),
    requestedAmount: 1000000,
    primaryContactName: "Asha",
    relationshipManagerName: "Riya",
    primaryOwnerUserId: "user-1",
    relationshipManagerUserId: "user-1",
    ...overrides,
  };
}

const snapshot = composeMissionControlExecutiveSnapshot({
  asOf: day[10].toISOString(),
  holidayCalendar: [{ date: "2026-12-25" }],
  deals: [
    apiDeal({ id: "silent", dealNumber: "RC-SILENT" }),
    apiDeal({ id: "active", dealNumber: "RC-ACTIVE" }),
    apiDeal({ id: "held", dealNumber: "RC-HOLD", grossStage: "hold" }),
    apiDeal({ id: "closed", dealNumber: "RC-LOST", grossStage: "lost" }),
    apiDeal({ id: "unknown", dealNumber: "RC-UNKNOWN", productCode: "NOT_A_PRODUCT" }),
  ],
  associatedRecords: [
    {
      source: "deal_task",
      id: "task-active",
      dealId: "active",
      occurredAt: day[10].toISOString(),
      action: "created",
      summary: "Follow up with the lender",
    },
    {
      source: "document_registry",
      id: "shared-doc",
      dealId: null,
      opportunityId: "opp-shared",
      occurredAt: day[10].toISOString(),
      action: "uploaded",
      summary: "Shared opportunity file",
    },
  ],
});

const dashboard = snapshot.radar.dashboard;
check("certified snapshot uses the revised classifier", dashboard.operationalClassifier, "chanakya-radar-operational");
check("certified snapshot uses Saturday", dashboard.workingDayPolicy.workingWeekdays.includes(6), true);
check("certified snapshot reads the holiday", dashboard.workingDayPolicy.holidayDates.join(","), "2026-12-25");
const silent = dashboard.rows.find((row) => row.enterpriseDealId === "silent");
const active = dashboard.rows.find((row) => row.enterpriseDealId === "active");
check("silent portfolio deal is classified", silent?.quadrant, "at_risk");
check("silent reason is inactivity", silent?.classificationReason.includes("No qualifying activity"), true);
check("task creation is follow-up on the snapshot", active?.quadrant, "follow_up_required");
check("task reason matches the activity rule", active?.classificationReason.includes("awaiting forward stage progression"), true);
check("stage age is retained on the snapshot", active?.stageAgeWorkingDays, 10);
check("activity clock resets on the snapshot", active?.workingDaysSinceActivity, 0);
check("pending documents are not reported as zero", active?.pendingDocs, null);
check("hold is absent from the four quadrants", dashboard.rows.some((row) => row.enterpriseDealId === "held"), false);
check("hold remains on the lifecycle list", dashboard.lifecycleHolds.some((row) => row.dealId === "held"), true);
check("lost is absent from the dial", dashboard.rows.some((row) => row.enterpriseDealId === "closed"), false);
check("unmapped product is an exception", dashboard.operationalExceptions.some((row) => row.dealId === "unknown" && row.status === "unclassified"), true);
check("eligible deals are not dropped", dashboard.rows.length + dashboard.lifecycleHolds.length + dashboard.operationalExceptions.length, 4);

if (failures.length) {
  console.error(`RADAR_OPERATIONAL_ACCEPTANCE_FAIL ${failures.length}`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log("RADAR_OPERATIONAL_ACCEPTANCE_PASS");
for (const line of matrix) console.log(`product ${line}`);
