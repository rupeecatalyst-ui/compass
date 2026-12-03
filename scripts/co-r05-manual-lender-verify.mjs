/**
 * R05 — manual lender identification without a mandatory programme.
 * Synthetic records only. No database and no network.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildDealCreateBodyFromOpportunity } from "../src/lib/enterprise-deal/deal-create-from-opportunity.ts";
import {
  assertSelectedLenderProgram,
  normalizeOptionalLenderProgramId,
} from "../server/services/enterprise-deal/deal-validation.ts";

const read = (path) => readFileSync(resolve(path), "utf8");

assert.equal(normalizeOptionalLenderProgramId(null), null);
assert.equal(normalizeOptionalLenderProgramId(""), null);
assert.equal(normalizeOptionalLenderProgramId("   "), null);
assert.equal(normalizeOptionalLenderProgramId("prog-1"), "prog-1");
assert.equal(assertSelectedLenderProgram({
  programId: null,
  programLenderId: null,
  selectedLenderId: "lender-1",
}), null);
assert.equal(assertSelectedLenderProgram({
  programId: "prog-1",
  programLenderId: "lender-1",
  selectedLenderId: "lender-1",
}), "prog-1");
assert.throws(
  () => assertSelectedLenderProgram({
    programId: "prog-other",
    programLenderId: "lender-2",
    selectedLenderId: "lender-1",
  }),
  /must belong to the selected Lender/,
);
assert.throws(
  () => assertSelectedLenderProgram({
    programId: "missing",
    programLenderId: null,
    selectedLenderId: "lender-1",
  }),
  /must belong to the selected Lender/,
);

const opportunity = {
  id: "opp-1",
  opportunityNumber: "OPP-1",
  productLabel: "Home Loan",
  requestedAmount: 2500000,
  primaryContactId: "contact-1",
  primaryContactName: "E-Ally Securities Pvt Ltd",
  transactionType: "fresh",
  relationshipManagerName: "Employee",
  relationshipManagerUserId: "user-1",
  primaryOwnerUserId: "user-1",
};

const withoutProgramme = buildDealCreateBodyFromOpportunity({
  opportunity,
  lenderId: "lender-axis",
  lenderName: "Axis Finance",
  lenderProgramId: null,
  lenders: [],
  loanProduct: "Home Loan",
  loanAmount: 2500000,
});
assert.equal(withoutProgramme.opportunityId, "opp-1");
assert.equal(withoutProgramme.lenderId, "lender-axis");
assert.equal(withoutProgramme.lenderProgramId, null);
assert.equal(withoutProgramme.grossStage, "identified");
assert.equal(withoutProgramme.requestedAmount, 2500000);
assert.equal(withoutProgramme.primaryOwnerUserId, "user-1");

const withProgramme = buildDealCreateBodyFromOpportunity({
  opportunity,
  lenderId: "lender-axis",
  lenderName: "Axis Finance",
  lenderProgramId: "prog-1",
  lenders: [],
  loanProduct: "Home Loan",
  loanAmount: 1800000,
});
assert.equal(withProgramme.lenderProgramId, "prog-1");
assert.equal(withProgramme.requestedAmount, 1800000);

const board = read("src/components/catalyst-one/execution/lender-pipeline-board.tsx");
assert.match(board, /requireProgram=\{false\}/);
assert.doesNotMatch(board, /disabled=\{!pendingLender \|\| !pendingProgram/);
assert.doesNotMatch(board, /Select a Lender Program belonging to the chosen Lender/);
assert.match(board, /assignedRegistryIds/);

const search = read("src/components/catalyst-one/shared/enterprise-lender-search.tsx");
assert.match(search, /Lender Programme \(Optional\)/);
assert.match(search, /No published programme available\. You can still add this lender for manual transaction execution\./);
assert.match(search, /requireProgram \? "Lender Programme \*"/);

const schema = read("prisma/schema.prisma");
const dealModel = schema.slice(schema.indexOf("model EnterpriseDeal {"), schema.indexOf("model ", schema.indexOf("model EnterpriseDeal {") + 10));
assert.match(dealModel, /lenderProgramId\s+String\?/);
assert.match(dealModel, /primaryCounterpartyProgramId String\?/);

const repository = read("server/repositories/enterprise-deal/enterprise-deal.repository.ts");
assert.match(repository, /if \(input\.lenderProgramId\)/);
assert.match(repository, /findByOpportunityAndLender/);
assert.match(repository, /lenderProgramId: input\.lenderProgramId \?\? null/);

const route = read("src/app/api/enterprise-deals/route.ts");
assert.match(route, /requireAccessToken/);

const recommendation = read("src/lib/enterprise-lender-registry/recommend-from-registry.ts");
assert.match(recommendation, /No applicable published programme is available/);
assert.match(recommendation, /score: 0/);
assert.match(recommendation, /isPublishedCommercialProgram/);

const compass = read("src/lib/product-journey/publication.ts");
assert.doesNotMatch(compass, /manual transaction execution/);

console.log("R05_MANUAL_LENDER_PASS");
