/**
 * My Deals Kanban drop rules. No database and no live Deal.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { assessKanbanDrop, listKanbanDropChoices } from "../src/lib/my-deals/kanban-drop.ts";
import { beginKanbanPointerDrag } from "../src/lib/my-deals/kanban-pointer-drag.ts";
import { MY_DEALS_KANBAN_DEFAULT_STAGE_IDS } from "../src/constants/my-deals-kanban.ts";

function row(partial) {
  return {
    id: "deal-1",
    enterpriseDealId: "deal-1",
    rowVersion: 4,
    lenderCaseStage: "prelogin",
    subStage: "documents_pending",
    lifecycleStatus: "active",
    status: "on_track",
    disbursedAmount: 0,
    sanctionAmount: 1000000,
    ...partial,
  };
}

const signed = { actorSignedIn: true };
const forward = assessKanbanDrop(row({}), "soft_approved", signed);
assert.equal(forward.kind, "transition");
assert.equal(forward.toGrossStage, "soft_approved");

const backward = assessKanbanDrop(
  row({ lenderCaseStage: "final_approved" }),
  "logged_in_wip",
  signed,
);
assert.equal(backward.kind, "transition");

const same = assessKanbanDrop(row({}), "prelogin", signed);
assert.equal(same.kind, "same");

const unsigned = assessKanbanDrop(row({}), "soft_approved", { actorSignedIn: false });
assert.equal(unsigned.kind, "blocked");
assert.match(unsigned.message, /Sign in/);

const noVersion = assessKanbanDrop(row({ rowVersion: null }), "soft_approved", signed);
assert.equal(noVersion.kind, "blocked");
assert.match(noVersion.message, /Refresh My Deals/);

const toDisbursed = assessKanbanDrop(row({ lenderCaseStage: "closure_wip" }), "disbursed", signed);
assert.equal(toDisbursed.kind, "blocked");
assert.match(toDisbursed.message, /Fully Disbursed/);

const toConfirmation = assessKanbanDrop(
  row({ lenderCaseStage: "disbursed", subStage: "fully_disbursed" }),
  "post_disbursement_confirmation",
  signed,
);
assert.equal(toConfirmation.kind, "blocked");
assert.match(toConfirmation.message, /Initiate Settlement/);

const fullDrop = assessKanbanDrop(
  row({ lenderCaseStage: "disbursed", subStage: "fully_disbursed", disbursedAmount: 1000000 }),
  "accounting",
  signed,
);
assert.equal(fullDrop.kind, "settlement");
assert.equal(fullDrop.toGrossStage, undefined);

const partialDrop = assessKanbanDrop(
  row({ lenderCaseStage: "disbursed", subStage: "first_tranche", disbursedAmount: 100000 }),
  "accounting",
  signed,
);
assert.equal(partialDrop.kind, "blocked");
assert.match(partialDrop.message, /Partial disbursement/);

const earlyAccounting = assessKanbanDrop(row({ lenderCaseStage: "closure_wip" }), "accounting", signed);
assert.equal(earlyAccounting.kind, "blocked");
assert.match(earlyAccounting.message, /fully disbursed/);

const handedOff = assessKanbanDrop(
  row({
    lenderCaseStage: "post_disbursement_confirmation",
    subStage: "confirmation_received",
    lifecycleStatus: "won",
    accountingCaseId: "acct-1",
  }),
  "soft_approved",
  signed,
);
assert.equal(handedOff.kind, "blocked");
assert.match(handedOff.message, /Accounting/);

const lost = assessKanbanDrop(row({ lenderCaseStage: "lost", subStage: "customer_declined" }), "prelogin", signed);
assert.equal(lost.kind, "blocked");

const holdResume = assessKanbanDrop(row({ lenderCaseStage: "hold" }), "logged_in_wip", signed);
assert.equal(holdResume.kind, "transition");
assert.equal(holdResume.toGrossStage, "logged_in_wip");

const holdToDisbursed = assessKanbanDrop(row({ lenderCaseStage: "hold" }), "disbursed", signed);
assert.equal(holdToDisbursed.kind, "blocked");

const toLost = assessKanbanDrop(row({}), "lost", signed);
assert.equal(toLost.kind, "blocked");
assert.match(toLost.message, /reason/);

const choices = listKanbanDropChoices(
  row({ lenderCaseStage: "disbursed", subStage: "fully_disbursed" }),
  MY_DEALS_KANBAN_DEFAULT_STAGE_IDS,
  signed,
);
assert.deepEqual(
  choices.map((choice) => choice.kind),
  ["settlement"],
);

const root = new URL("../", import.meta.url);
const board = readFileSync(new URL("src/components/catalyst-one/my-deals/my-deals-kanban-board.tsx", root), "utf8");
const card = readFileSync(new URL("src/components/catalyst-one/my-deals/my-deals-kanban-card.tsx", root), "utf8");
assert.match(board, /enterpriseDealApiClient\.transitionDeal/);
assert.match(board, /postDisbursementApiClient\.initiateSettlement/);
assert.match(board, /notifyLoanFilesUpdated/);
assert.doesNotMatch(board, /toGrossStage:\s*"accounting"/);
assert.match(card, /overflow-y-hidden/);
assert.match(card, /touchAction:\s*"none"/);
assert.match(card, />\s*Drag\s*</);
assert.doesNotMatch(card, /pointer-events-none/);
assert.match(board, /beginKanbanPointerDrag/);
assert.doesNotMatch(board, /setPointerCapture/);

const listeners = new Map();
globalThis.window = {
  addEventListener(type, fn) {
    listeners.set(type, fn);
  },
  removeEventListener(type, fn) {
    if (listeners.get(type) === fn) listeners.delete(type);
  },
};
const trace = [];
beginKanbanPointerDrag(
  { button: 0, pointerId: 7, clientX: 10, clientY: 10 },
  {
    threshold: 8,
    onStart: () => trace.push("start"),
    onMove: (point) => trace.push(`move:${point.x}`),
    onEnd: (point, moved) => trace.push(`end:${point.x}:${moved}`),
  },
);
listeners.get("pointermove")({ pointerId: 7, clientX: 12, clientY: 10 });
assert.deepEqual(trace, [], "a small movement does not start a drag");
listeners.get("pointermove")({ pointerId: 7, clientX: 40, clientY: 12 });
listeners.get("pointerup")({ pointerId: 7, clientX: 90, clientY: 12 });
assert.deepEqual(trace, ["start", "move:40", "end:90:true"]);
assert.equal(listeners.size, 0, "listeners are removed after release");

const rejected = [];
beginKanbanPointerDrag(
  { button: 0, pointerId: 8, clientX: 0, clientY: 0 },
  {
    onStart: () => rejected.push("start"),
    onMove: () => rejected.push("move"),
    onEnd: (_point, moved) => rejected.push(moved ? "dropped" : "cancelled"),
  },
);
listeners.get("pointerup")({ pointerId: 8, clientX: 2, clientY: 1 });
assert.deepEqual(rejected, ["cancelled"], "release without a drag does not move the card");

const jumped = [];
let prevented = false;
beginKanbanPointerDrag(
  {
    button: 0,
    pointerId: 9,
    clientX: 0,
    clientY: 0,
    preventDefault: () => {
      prevented = true;
    },
  },
  {
    onStart: () => jumped.push("start"),
    onMove: (point) => jumped.push(`move:${point.x}`),
    onEnd: (_point, moved) => jumped.push(moved ? "dropped" : "cancelled"),
  },
);
assert.equal(prevented, true, "the grip takes the gesture before the browser selects text");
listeners.get("pointerup")({ pointerId: 9, clientX: 48, clientY: 4 });
assert.deepEqual(jumped, ["start", "move:48", "dropped"], "a release past the threshold is a drag");

const aborted = [];
beginKanbanPointerDrag(
  { button: 0, pointerId: 11, clientX: 0, clientY: 0 },
  {
    onStart: () => aborted.push("start"),
    onMove: (point) => aborted.push(`move:${point.x}`),
    onEnd: (_point, moved) => aborted.push(moved ? "dropped" : "cancelled"),
  },
);
listeners.get("pointermove")({ pointerId: 11, clientX: 40, clientY: 0 });
listeners.get("pointercancel")({ pointerId: 11, clientX: 80, clientY: 0 });
assert.deepEqual(aborted, ["start", "move:40", "cancelled"], "a cancelled pointer does not move the card");

console.log(
  JSON.stringify({
    ok: true,
    operationalMove: true,
    unsignedBlocked: true,
    disbursedNotImplied: true,
    settlementConfirmOnly: true,
    partialBlocked: true,
    pointerTracksPastTheHandle: true,
    releaseWithoutDragDoesNotMove: true,
  }),
);
