/**
 * R02 — Case Workbench opens existing workspaces.
 * One Opportunity Workspace link per Opportunity.
 * One consolidated lender Workspace link per grouped transaction.
 * No database and no live records.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  deskOpportunityWorkspaceHref,
  deskTransactionWorkspaceHref,
  groupDealsByOpportunity,
  mapRegistryDealToDeskInput,
  projectDeskDeals,
} from "../src/lib/case-workbench/operational-desk.ts";

function deal(input) {
  const mapped = mapRegistryDealToDeskInput(input);
  assert.ok(mapped);
  return mapped;
}

const sargam = projectDeskDeals([
  deal({
    id: "deal-poonawalla",
    opportunityId: "opp-sargam",
    opportunityNumber: "OPP-SARGAM",
    primaryContactName: "Sargam Multitrade Pvt Ltd",
    primaryCounterpartyName: "Poonawalla Fincorp",
    productLabel: "Home Loan",
    requestedAmount: 300000000,
    grossStage: "logged_in_wip",
    updatedAt: "2026-12-01T00:00:00.000Z",
  }),
  deal({
    id: "deal-hdfc",
    opportunityId: "opp-sargam",
    opportunityNumber: "OPP-SARGAM",
    primaryContactName: "Sargam Multitrade Pvt Ltd",
    primaryCounterpartyName: "HDFC Bank",
    productLabel: "Home Loan",
    requestedAmount: 300000000,
    grossStage: "prelogin",
    updatedAt: "2026-12-02T00:00:00.000Z",
  }),
]);

const eally = projectDeskDeals([
  deal({
    id: "deal-jio",
    opportunityId: "opp-eally",
    opportunityNumber: "OPP-EALLY",
    primaryContactName: "E-Ally Securities Pvt Ltd",
    primaryCounterpartyName: "Jio Financial Services",
    productLabel: "Home Loan",
    requestedAmount: 390000000,
    grossStage: "identified",
    updatedAt: "2026-12-01T00:00:00.000Z",
  }),
  deal({
    id: "deal-tata",
    opportunityId: "opp-eally",
    opportunityNumber: "OPP-EALLY",
    primaryContactName: "E-Ally Securities Pvt Ltd",
    primaryCounterpartyName: "Tata Capital",
    productLabel: "Home Loan",
    requestedAmount: 390000000,
    grossStage: "soft_approved",
    updatedAt: "2026-12-02T00:00:00.000Z",
  }),
  deal({
    id: "deal-bajaj",
    opportunityId: "opp-eally",
    opportunityNumber: "OPP-EALLY",
    primaryContactName: "E-Ally Securities Pvt Ltd",
    primaryCounterpartyName: "Bajaj Housing Finance",
    productLabel: "Home Loan",
    requestedAmount: 390000000,
    grossStage: "final_approved",
    updatedAt: "2026-12-03T00:00:00.000Z",
  }),
]);

const sameCustomerSecond = projectDeskDeals([
  deal({
    id: "deal-sargam-lap",
    opportunityId: "opp-sargam-lap",
    opportunityNumber: "OPP-SARGAM-LAP",
    primaryContactName: "Sargam Multitrade Pvt Ltd",
    primaryCounterpartyName: "ICICI Bank",
    productLabel: "LAP",
    requestedAmount: 100000000,
    grossStage: "identified",
    updatedAt: "2026-12-03T00:00:00.000Z",
  }),
]);

const groups = groupDealsByOpportunity([...sargam, ...eally, ...sameCustomerSecond]);
assert.equal(groups.length, 3);

const byOpportunity = new Map(groups.map((group) => [group.opportunityId, group]));
const sargamGroup = byOpportunity.get("opp-sargam");
const eallyGroup = byOpportunity.get("opp-eally");
const lapGroup = byOpportunity.get("opp-sargam-lap");
assert.ok(sargamGroup && eallyGroup && lapGroup);
assert.equal(sargamGroup.deals.length, 2);
assert.equal(eallyGroup.deals.length, 3);
assert.equal(sargamGroup.customerName, lapGroup.customerName);
assert.notEqual(sargamGroup.relationshipKey, lapGroup.relationshipKey);

const sargamHref = deskTransactionWorkspaceHref(sargamGroup);
const eallyHref = deskTransactionWorkspaceHref(eallyGroup);
const lapHref = deskTransactionWorkspaceHref(lapGroup);
assert.equal(new Set([sargamHref, eallyHref, lapHref]).size, 3);
const sargamAnchor = sargamGroup.deals.filter((row) => sargamHref.includes(`/deals/${row.id}`));
assert.equal(sargamAnchor.length, 1);
assert.match(sargamHref, /opportunityId=opp-sargam/);
assert.match(sargamHref, /tab=lenders/);
const eallyAnchor = eallyGroup.deals.filter((row) => eallyHref.includes(`/deals/${row.id}`));
assert.equal(eallyAnchor.length, 1);
assert.match(eallyHref, /opportunityId=opp-eally/);
assert.match(eallyHref, /tab=lenders/);
assert.match(lapHref, /opportunityId=opp-sargam-lap/);

const opportunityHref = deskOpportunityWorkspaceHref("opp-open");
assert.match(opportunityHref, /opportunityId=opp-open/);
assert.doesNotMatch(opportunityHref, /\/deals\//);
assert.equal(deskOpportunityWorkspaceHref("  "), "");
assert.equal(deskTransactionWorkspaceHref({ opportunityId: "opp-empty", deals: [] }), "");

const desk = readFileSync(
  new URL("../src/components/catalyst-one/case-workbench/operational-desk.tsx", import.meta.url),
  "utf8",
);
const opportunityBlock = desk.slice(
  desk.indexOf("pagedOpps.map"),
  desk.indexOf("Active Deals"),
);
const dealBlock = desk.slice(desk.indexOf("dealCards.map"));
const compact = (source) => source.replace(/\s+/g, "");
assert.equal(opportunityBlock.split("deskOpportunityWorkspaceHref").length - 1, 2);
assert.equal(compact(opportunityBlock).split(">Workspace<").length - 1, 1);
assert.equal(compact(opportunityBlock).split(">Action<").length - 1, 1);
assert.equal(dealBlock.split("deskTransactionWorkspaceHref").length - 1, 1);
assert.equal(compact(dealBlock).split(">Workspace<").length - 1, 1);
const lenderAction = compact(dealBlock.slice(dealBlock.indexOf('selectRow({ kind: "deal"')));
assert.equal(lenderAction.includes(">Workspace<"), false);
assert.equal(lenderAction.includes(">Action<"), true);

console.log("CASE_WORKBENCH_WORKSPACE_NAV_PASS");
