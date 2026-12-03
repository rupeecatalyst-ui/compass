/**
 * R03 — Activity & Dialogue card presentation.
 * Synthetic events only. No database and no historical rewrite.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildCanonicalJourneyStageHref } from "../src/constants/canonical-journey-header.ts";
import { buildDealWorkspaceHref } from "../src/lib/loan-journey/adr-018-routing.ts";
import {
  composeDetailedTimelineRow,
  formatActivityClock,
  toAuthorisedTimelineExportRows,
} from "../src/lib/enterprise-activity-registry/detailed-timeline.ts";

function ear(partial) {
  return {
    id: partial.id,
    organizationId: "org-a",
    eventKind: "workflow",
    sourceSystem: "deal_timeline",
    sourceEventId: null,
    title: "Event",
    summary: null,
    payload: null,
    opportunityId: null,
    dealId: null,
    contactId: null,
    taskId: null,
    documentId: null,
    actorUserId: null,
    actorName: null,
    occurredAt: "2026-12-03T08:24:00.000Z",
    createdAt: "2026-12-03T08:24:05.000Z",
    ...partial,
  };
}

const graph = [
  {
    opportunityId: "opp-internal-id",
    opportunityNumber: "OPP-SARGAM",
    dealId: "deal-internal-id",
    dealNumber: "DEAL-SARGAM",
    customerLabel: "Sargam Multitrade Pvt Ltd",
    productLabel: "Home Loan",
    lenderLabel: "HDFC Bank",
    loanAmount: 300000000,
    currentStage: "logged_in_wip",
  },
];

function visible(row) {
  return [
    row.customerHeading,
    row.transactionLine,
    row.activityHeading,
    row.activityDetail,
    row.stageTransitionLabel,
    row.stageDisplayLabel,
    row.attributionPrimary,
    row.attributionSecondary,
    row.referenceLabel,
    row.displayTime,
    row.displayDate,
  ]
    .filter(Boolean)
    .join("\n");
}

function noRawIds(row) {
  const text = visible(row);
  assert.equal(text.includes("opp-internal-id"), false);
  assert.equal(text.includes("deal-internal-id"), false);
  assert.equal(text.includes("logged_in_wip"), false);
  assert.equal(text.includes("closure_wip"), false);
}

const clock = formatActivityClock("2026-12-03T08:24:00.000Z");
assert.equal(clock.time, "01:54 PM");
assert.equal(clock.dateLine, "03 Dec 2026 · IST");

const taskCreated = composeDetailedTimelineRow(
  ear({
    id: "task-created",
    eventKind: "tasks",
    sourceSystem: "ete",
    actorUserId: "user-ketan",
    actorName: "Ketan Kapoor",
    opportunityId: "opp-internal-id",
    payload: { action: "created", taskTitle: "Collect bank statements" },
  }),
  { graph },
);
assert.equal(taskCreated.activityHeading, "Task Created");
assert.equal(taskCreated.activityDetail, "Collect bank statements");
assert.equal(taskCreated.attributionPrimary, "Updated by: Ketan Kapoor");
assert.equal(taskCreated.customerHeading, "Sargam Multitrade Pvt Ltd");
assert.equal(taskCreated.isSystemActor, false);

const taskUpdated = composeDetailedTimelineRow(
  ear({
    id: "task-updated",
    eventKind: "tasks",
    sourceSystem: "ete",
    actorName: "Ketan Kapoor",
    actorUserId: "user-ketan",
    payload: { action: "updated", taskTitle: "Collect bank statements", previousValue: "Open", newValue: "In progress" },
  }),
);
assert.equal(taskUpdated.activityHeading, "Task Updated");
assert.match(taskUpdated.activityDetail, /Collect bank statements/);
assert.match(taskUpdated.activityDetail, /Open → In progress/);

const taskDone = composeDetailedTimelineRow(
  ear({
    id: "task-done",
    eventKind: "tasks",
    sourceSystem: "ete",
    actorName: "Ketan Kapoor",
    payload: { status: "completed", taskTitle: "Collect bank statements" },
  }),
);
assert.equal(taskDone.activityHeading, "Task Completed");

const uploaded = composeDetailedTimelineRow(
  ear({
    id: "doc-up",
    eventKind: "documents",
    sourceSystem: "document",
    actorName: "Nandkumar Jha",
    payload: { documentName: "Salary slip.pdf" },
  }),
);
assert.equal(uploaded.activityHeading, "Document Uploaded");
assert.equal(uploaded.activityDetail, "Salary slip.pdf");

const rejected = composeDetailedTimelineRow(
  ear({
    id: "doc-rej",
    eventKind: "documents",
    sourceSystem: "document",
    actorName: "Nandkumar Jha",
    payload: { documentName: "PAN card.pdf", toStatus: "rejected", reason: "Name mismatch" },
  }),
);
assert.equal(rejected.activityHeading, "Document Rejected");
assert.match(rejected.activityDetail, /PAN card.pdf/);
assert.match(rejected.activityDetail, /Name mismatch/);

const forward = composeDetailedTimelineRow(
  ear({
    id: "stage-forward",
    eventKind: "stage_change",
    actorUserId: "user-ketan",
    actorName: null,
    opportunityId: "opp-internal-id",
    dealId: "deal-internal-id",
    payload: { previousStage: "logged_in_wip", newStage: "closure_wip" },
  }),
  { graph },
);
assert.equal(forward.activityHeading, "Deal Stage Progressed");
assert.equal(forward.stageMovement, "forward");
assert.equal(forward.stageTransitionLabel, "Logged In – WIP → Closure WIP");
assert.equal(forward.attributionPrimary, "Updated by: Not recorded");
assert.equal(forward.isSystemActor, false);
assert.equal(forward.displayTime, "01:54 PM");
assert.equal(forward.displayDate, "03 Dec 2026 · IST");
assert.equal(forward.stageDisplayLabel, "Logged In – WIP");
assert.equal(forward.stageContext, "current");
assert.match(forward.transactionLine, /Home Loan/);
assert.match(forward.transactionLine, /HDFC Bank/);
assert.equal(forward.referenceLabel, "OPP-SARGAM · DEAL-SARGAM");
assert.equal(
  forward.hrefs.deal,
  buildDealWorkspaceHref({ dealId: "deal-internal-id", opportunityId: "opp-internal-id" }),
);
noRawIds(forward);

const backward = composeDetailedTimelineRow(
  ear({
    id: "stage-back",
    eventKind: "stage_change",
    actorName: "Ketan Kapoor",
    payload: { fromGrossStage: "closure_wip", toGrossStage: "logged_in_wip" },
  }),
);
assert.equal(backward.activityHeading, "Deal Stage Moved Back");
assert.equal(backward.stageMovement, "backward");
assert.equal(backward.stageTransitionLabel, "Closure WIP → Logged In – WIP");

const held = composeDetailedTimelineRow(
  ear({
    id: "stage-hold",
    eventKind: "stage_change",
    actorName: "Ketan Kapoor",
    payload: { previousStage: "logged_in_wip", newStage: "hold" },
  }),
);
assert.equal(held.activityHeading, "Transaction On Hold");
assert.equal(held.stageMovement, "hold");

const lost = composeDetailedTimelineRow(
  ear({
    id: "stage-lost",
    eventKind: "stage_change",
    actorName: "Ketan Kapoor",
    payload: { previousStage: "soft_approved", newStage: "lost" },
  }),
);
assert.equal(lost.activityHeading, "Transaction Rejected");
assert.equal(lost.stageMovement, "rejection");
assert.equal(lost.stageTransitionLabel, "Soft Approved → Lost");

const reopened = composeDetailedTimelineRow(
  ear({
    id: "stage-reopen",
    eventKind: "stage_change",
    actorName: "Ketan Kapoor",
    payload: { previousStage: "hold", newStage: "logged_in_wip" },
  }),
);
assert.equal(reopened.activityHeading, "Transaction Reopened");
assert.equal(reopened.stageMovement, "reopening");

const inbound = composeDetailedTimelineRow(
  ear({
    id: "mail-in",
    eventKind: "communications",
    sourceSystem: "inbound_email",
    actorName: "Borrower",
    payload: { subject: "Bank statements attached" },
  }),
);
assert.equal(inbound.activityHeading, "Email Received");
assert.equal(inbound.activityDetail, "Bank statements attached");

const outbound = composeDetailedTimelineRow(
  ear({
    id: "mail-out",
    eventKind: "communications",
    sourceSystem: "outbox",
    actorName: "Rahul Kapoor",
    payload: { subject: "Document reminder" },
  }),
);
assert.equal(outbound.activityHeading, "Email Sent");

const call = composeDetailedTimelineRow(
  ear({
    id: "call-1",
    eventKind: "communications",
    sourceSystem: "ecie",
    actorName: "Rahul Kapoor",
    payload: { channel: "call", subject: "Sanction follow-up" },
  }),
);
assert.equal(call.activityHeading, "Call Recorded");

const note = composeDetailedTimelineRow(
  ear({
    id: "note-1",
    eventKind: "notes",
    sourceSystem: "business_notes",
    actorName: "Rahul Kapoor",
    summary: "Customer asked for a revised sanction letter.",
  }),
);
assert.equal(note.activityHeading, "Operational Note Added");
assert.match(note.activityDetail, /revised sanction letter/);

const automated = composeDetailedTimelineRow(
  ear({
    id: "auto-1",
    eventKind: "workflow",
    sourceSystem: "workflow",
    title: "SLA_TICK",
    payload: { processName: "Deal stage workflow automation" },
  }),
);
assert.equal(automated.attributionPrimary, "Updated by: System");
assert.equal(automated.attributionSecondary, "Activity type: Automated");
assert.equal(automated.isSystemActor, true);

const initiated = composeDetailedTimelineRow(
  ear({
    id: "auto-2",
    eventKind: "workflow",
    sourceSystem: "workflow",
    actorName: "System",
    payload: { systemActor: true, initiatedByName: "Priya Shah", processName: "Settlement handoff" },
  }),
);
assert.equal(initiated.attributionPrimary, "Initiated by: Priya Shah");
assert.equal(initiated.attributionSecondary, "Executed by: System");

const unnamedEmployee = composeDetailedTimelineRow(
  ear({
    id: "unnamed",
    eventKind: "tasks",
    sourceSystem: "ete",
    actorUserId: "user-without-name",
    actorName: null,
    payload: { action: "updated", taskTitle: "Site visit" },
  }),
);
assert.equal(unnamedEmployee.attributionPrimary, "Updated by: Not recorded");
assert.equal(unnamedEmployee.isSystemActor, false);

const unlinked = composeDetailedTimelineRow(
  ear({
    id: "unlinked",
    eventKind: "notes",
    sourceSystem: "business_notes",
    actorName: "Rahul Kapoor",
    summary: "Note without a transaction.",
  }),
);
assert.equal(unlinked.customerHeading, "Customer not recorded");
assert.equal(unlinked.transactionLine, null);
assert.equal(unlinked.hrefs.openTransaction, null);

const opportunityOnly = composeDetailedTimelineRow(
  ear({
    id: "opp-only",
    eventKind: "opportunity",
    sourceSystem: "opportunity",
    actorName: "Ketan Kapoor",
    opportunityId: "opp-internal-id",
    payload: { dealEventType: "opportunity_created" },
  }),
);
assert.equal(opportunityOnly.activityHeading, "Transaction Created");
assert.equal(
  opportunityOnly.hrefs.opportunity,
  buildCanonicalJourneyStageHref("lead_creation", { opportunityId: "opp-internal-id" }),
);
assert.equal(opportunityOnly.hrefs.openTransaction, opportunityOnly.hrefs.opportunity);

const exported = toAuthorisedTimelineExportRows([forward]);
assert.equal(exported[0].includes("opportunityId"), true);
assert.equal(exported[0].includes("dealId"), true);
assert.equal(exported[1].includes("opp-internal-id"), true);

const mapper = readFileSync(
  new URL("../server/services/enterprise-activity/deal-timeline-ear.ts", import.meta.url),
  "utf8",
);
assert.match(mapper, /actorUserId: input\.actorUserId/);
assert.equal(mapper.includes("actorName"), false);

const card = readFileSync(
  new URL("../src/components/catalyst-one/activity/detailed-activity-dialogue-timeline.tsx", import.meta.url),
  "utf8",
);
const cardBody = card.slice(card.indexOf("group.items.map"), card.indexOf("Load earlier activity"));
assert.equal(cardBody.includes("row.opportunityId"), false);
assert.equal(cardBody.includes("row.dealId"), false);
assert.equal(cardBody.includes("Open Workspace"), true);
assert.equal(cardBody.includes("row.displayTime"), true);

console.log("ACTIVITY_DIALOGUE_PRESENTATION_PASS");
