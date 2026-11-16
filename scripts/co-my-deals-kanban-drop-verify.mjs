/**
 * My Deals Kanban drop rules. No database and no live Deal.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { assessKanbanDrop, listKanbanDropChoices } from "../src/lib/my-deals/kanban-drop.ts";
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

console.log(
  JSON.stringify({
    ok: true,
    operationalMove: true,
    unsignedBlocked: true,
    disbursedNotImplied: true,
    settlementConfirmOnly: true,
    partialBlocked: true,
    accountingLocked: true,
  }),
);
