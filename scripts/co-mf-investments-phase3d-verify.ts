/**
 * Phase 3D policy foundation rules. No database.
 * Run: node --import tsx scripts/co-mf-investments-phase3d-verify.ts
 */
import { COMPASS_ACTIVE_PRODUCT_CODES } from "../src/constants/compass-customer-gateway/product-registry";
import {
  INVESTMENT_RECOMMENDATION_APPROVER,
  INVESTMENT_SCHEME_APPROVER,
  hasInvestmentSchemeApprover,
} from "../src/lib/enterprise-investments/approval-authority";
import {
  INVESTMENT_POLICY_ENFORCEMENT_ENABLED,
  MF_DISTRIBUTION_POLICY_CODE,
  emptyApprovalEvidence,
  mutualFundDistributionDraft,
  publishedPolicyCanApprove,
} from "../src/lib/enterprise-investments/distribution-policy";

const failures: string[] = [];
function check(name: string, ok: boolean) {
  if (!ok) failures.push(name);
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
}

const draft = mutualFundDistributionDraft("org-synthetic", "actor-synthetic", "2026-11-22T00:00:00.000Z");
check(
  "distribution draft is unpublished and has no allow outcome",
  draft.policy.policyCode === MF_DISTRIBUTION_POLICY_CODE &&
    draft.policy.lifecycleStatus === "draft" &&
    draft.policy.enabled === false &&
    draft.version.lifecycleStatus === "draft" &&
    draft.version.outcomes.every((outcome) => outcome.disposition !== "allow") &&
    draft.version.actions.every((action) => action.actionKind !== "score"),
);
check("a stored policy cannot approve a recommendation", publishedPolicyCanApprove(true) === false && INVESTMENT_POLICY_ENFORCEMENT_ENABLED === false);
check(
  "scheme approval is a separate capability",
  INVESTMENT_SCHEME_APPROVER !== INVESTMENT_RECOMMENDATION_APPROVER && hasInvestmentSchemeApprover(false) === false,
);
const evidence = emptyApprovalEvidence({ recommendationId: "rec", recommendationVersion: 1 });
check(
  "approval evidence does not invent missing values",
  evidence.methodologyHash == null && evidence.schemeSnapshots == null && evidence.decidedAt == null,
);
check("public COMPASS products exclude mutual funds", !COMPASS_ACTIVE_PRODUCT_CODES.some((code) => code.includes("mutual")));

if (failures.length) {
  console.error(`FAILED ${failures.join(", ")}`);
  process.exit(1);
}
console.log("MF_PHASE3D_DOMAIN_OK");
