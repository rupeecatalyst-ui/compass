/**
 * R04 — Deal Control amount alignment, and the lifecycle gate.
 * No database and no lifecycle write.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { tryCanonicalLenderCaseStage } from "../src/constants/lender-pipeline.ts";
import { DEAL_LIFECYCLE_STATUSES, DEAL_OPERATIONAL_STATUSES } from "../src/types/enterprise-deal.ts";

const panel = readFileSync(
  new URL("../src/components/catalyst-one/execution/deal-control-panel.tsx", import.meta.url),
  "utf8",
);
const amountStart = panel.indexOf(">Loan Amount<");
const amountField = panel.slice(amountStart, panel.indexOf("AdvantageCommittedReadout", amountStart));
assert.match(amountField, /INRCurrencyInput/);
assert.equal(amountField.includes("h-8"), false);
assert.match(amountField, /min-w-0/);

const financial = readFileSync(
  new URL("../src/components/catalyst-one/shared/enterprise-financial-input.tsx", import.meta.url),
  "utf8",
);
const equivalent = financial.slice(financial.indexOf("showEquivalent"), financial.indexOf("function ") === -1 ? financial.length : financial.length);
assert.equal(equivalent.includes("absolute"), true);
assert.equal(/className="[^"]*absolute/.test(financial), false);

assert.equal(tryCanonicalLenderCaseStage("cancelled"), null);
assert.equal(tryCanonicalLenderCaseStage("canceled"), null);
assert.equal(tryCanonicalLenderCaseStage("inactive"), null);
assert.equal(tryCanonicalLenderCaseStage("dormant"), null);
assert.equal(DEAL_LIFECYCLE_STATUSES.includes("cancelled"), true);
assert.equal(DEAL_LIFECYCLE_STATUSES.includes("inactive"), false);
assert.equal(DEAL_OPERATIONAL_STATUSES.includes("inactive"), false);
assert.equal(tryCanonicalLenderCaseStage("hold") != null, true);
assert.equal(tryCanonicalLenderCaseStage("lost") != null, true);

const rules = readFileSync(
  new URL("../server/services/enterprise-deal/deal-stage-rules.ts", import.meta.url),
  "utf8",
);
assert.match(rules, /Unknown Deal stage/);
assert.equal(rules.includes('"cancelled"'), false);
assert.equal(rules.includes('"inactive"'), false);

console.log("DEAL_CONTROL_ALIGNMENT_PASS");
