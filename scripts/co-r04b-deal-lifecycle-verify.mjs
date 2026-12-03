/**
 * R04-B — operational Active/Inactive classification.
 * Synthetic inputs only. No database and no network.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { resolveDealOperationalActivity, dealCancellationPermitted } from "../src/lib/enterprise-deal/operational-activity.ts";
import { validateStageTransition } from "../server/services/enterprise-deal/deal-validation.ts";

const root = resolve(".");
const read = (path) => readFileSync(resolve(root, path), "utf8");

const activeStages = [
  "identified",
  "prelogin",
  "logged_in_wip",
  "soft_approved",
  "final_approved",
  "closure_wip",
];

for (const stage of activeStages) {
  const result = resolveDealOperationalActivity({
    grossStage: stage,
    lifecycleStatus: "active",
  });
  assert.equal(result.activity, "active", stage);
  assert.equal(result.countsInActivePortfolio, true, stage);
}

for (const stage of ["hold", "lost"]) {
  const result = resolveDealOperationalActivity({
    grossStage: stage,
    lifecycleStatus: "active",
  });
  assert.equal(result.activity, "inactive", stage);
  assert.equal(result.countsInActivePortfolio, false, stage);
}

const cancelledSelection = resolveDealOperationalActivity({
  grossStage: "cancelled",
  lifecycleStatus: "cancelled",
});
assert.equal(cancelledSelection.activity, "inactive");

const historical = resolveDealOperationalActivity({
  grossStage: "logged_in_wip",
  lifecycleStatus: "cancelled",
});
assert.equal(historical.activity, "inactive");
assert.equal(historical.reason, "cancelled");

const resumed = resolveDealOperationalActivity({
  grossStage: "logged_in_wip",
  lifecycleStatus: "active",
});
assert.equal(resumed.activity, "active");

const disbursed = resolveDealOperationalActivity({
  grossStage: "disbursed",
  lifecycleStatus: "active",
});
assert.equal(disbursed.activity, "active");
assert.equal(disbursed.countsInActivePortfolio, true);

const won = resolveDealOperationalActivity({
  grossStage: "disbursed",
  lifecycleStatus: "won",
});
assert.equal(won.activity, "active");
assert.equal(won.protectedExclusion, true);
assert.equal(won.countsInActivePortfolio, false);

const pdc = resolveDealOperationalActivity({
  grossStage: "post_disbursement_confirmation",
  lifecycleStatus: "active",
});
assert.equal(pdc.activity, "active");
assert.equal(pdc.countsInActivePortfolio, false);

assert.equal(
  dealCancellationPermitted({ grossStage: "logged_in_wip", lifecycleStatus: "active" }),
  true,
);
assert.equal(dealCancellationPermitted({ grossStage: "hold", lifecycleStatus: "active" }), true);
assert.equal(dealCancellationPermitted({ grossStage: "disbursed", lifecycleStatus: "active" }), false);
assert.equal(dealCancellationPermitted({ grossStage: "lost", lifecycleStatus: "active" }), false);
assert.equal(
  dealCancellationPermitted({ grossStage: "logged_in_wip", lifecycleStatus: "won" }),
  false,
);
assert.equal(
  dealCancellationPermitted({
    grossStage: "logged_in_wip",
    lifecycleStatus: "active",
    accountingLinked: true,
  }),
  false,
);

assert.throws(
  () =>
    validateStageTransition({
      fromGrossStage: "logged_in_wip",
      toGrossStage: "identified",
      fromLifecycleStatus: "cancelled",
      toLifecycleStatus: "active",
    }),
  /cannot be reopened/,
);
assert.throws(
  () =>
    validateStageTransition({
      fromGrossStage: "lost",
      toGrossStage: "logged_in_wip",
      fromLifecycleStatus: "lost",
      toLifecycleStatus: "active",
    }),
  /cannot be reopened/,
);
assert.throws(
  () =>
    validateStageTransition({
      fromGrossStage: "disbursed",
      toGrossStage: "disbursed",
      fromLifecycleStatus: "active",
      toLifecycleStatus: "cancelled",
    }),
  /cannot be cancelled/,
);
assert.doesNotThrow(() =>
  validateStageTransition({
    fromGrossStage: "hold",
    toGrossStage: "logged_in_wip",
    fromLifecycleStatus: "active",
  }),
);
assert.doesNotThrow(() =>
  validateStageTransition({
    fromGrossStage: "logged_in_wip",
    toGrossStage: "logged_in_wip",
    fromLifecycleStatus: "active",
    toLifecycleStatus: "cancelled",
  }),
);
assert.throws(
  () =>
    validateStageTransition({
      fromGrossStage: "lost",
      toGrossStage: "identified",
      fromLifecycleStatus: "active",
    }),
  /Lost cannot change/,
);

const panel = read("src/components/catalyst-one/execution/deal-control-panel.tsx");
const loanSlice = panel.slice(panel.indexOf(">Loan Amount<"), panel.indexOf("AdvantageCommittedReadout", panel.indexOf(">Loan Amount<")));
assert.match(loanSlice, /min-w-0 text-xs/);
assert.doesNotMatch(loanSlice, /h-8/);
assert.match(panel, /DEAL_CANCELLED_STAGE_SELECTION/);
assert.match(panel, /toLifecycleStatus: "cancelled"/);
assert.match(panel, /cancelling \? underlyingStage/);
assert.match(panel, /dealOperationalIndicatorLabel/);

const stages = read("src/constants/lender-pipeline.ts");
assert.doesNotMatch(stages, /cancelled/);
const schema = read("prisma/schema.prisma");
const lifecycleEnum = schema.slice(
  schema.indexOf("enum DealLifecycleStatus"),
  schema.indexOf("}", schema.indexOf("enum DealLifecycleStatus")) + 1,
);
assert.match(lifecycleEnum, /cancelled/);
assert.doesNotMatch(lifecycleEnum, /inactive/);

const opportunity = read("server/services/enterprise-opportunity/index.ts");
const sync = opportunity.slice(
  opportunity.indexOf("async syncLifecycleFromDeals"),
  opportunity.indexOf("async ", opportunity.indexOf("async syncLifecycleFromDeals") + 10),
);
assert.match(sync, /d\.grossStage/);
assert.match(sync, /s === "cancelled"/);
assert.doesNotMatch(sync, /d\.lifecycleStatus/);

const dealService = read("server/services/enterprise-deal/enterprise-deal.service.ts");
assert.match(dealService, /enterpriseAccountingCase.findFirst/);
assert.match(dealService, /Deals linked to an Accounting Case cannot be cancelled/);

const route = read("src/app/api/enterprise-deals/[dealId]/transitions/route.ts");
assert.match(route, /requireAccessToken/);
assert.match(route, /toLifecycleStatus/);

const radar = read("src/lib/chanakya-live-intelligence/live-ssot.ts");
assert.match(radar, /resolveDealOperationalActivity/);
assert.match(radar, /post_disbursement_confirmation/);

const workbench = read("src/lib/case-workbench/operational-desk.ts");
assert.match(workbench, /activity === "inactive"/);
const desk = read("src/components/catalyst-one/case-workbench/operational-desk.tsx");
assert.match(desk, /toLifecycleStatus: "cancelled"/);
assert.doesNotMatch(desk, /toGrossStage: "cancelled"/);

const repository = read("server/repositories/enterprise-deal/enterprise-deal.repository.ts");
assert.match(repository, /id: input\.dealId/);
assert.doesNotMatch(repository, /deleteMany\(\s*\{\s*where:\s*\{\s*dealId/);

console.log("R04B_DEAL_LIFECYCLE_PASS");
