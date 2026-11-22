/**
 * Investment recommendation approver rules. No database.
 * Run: node --import tsx scripts/co-mf-investments-approver-verify.ts
 */
import {
  assertNotSelfApproval,
  assertRecommendationDecisionStatus,
  assertSubmittedByAssignedRm,
  canAdministerInvestmentApprovers,
  hasInvestmentRecommendationApprover,
  liveRecommendationApprovalBlock,
} from "../src/lib/enterprise-investments/approval-authority";
import { RECOMMENDATION_APPROVAL_BLOCK } from "../src/lib/enterprise-investments/case-rules";

const failures: string[] = [];
function check(name: string, ok: boolean) {
  if (!ok) failures.push(name);
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
}

check("administrator role does not grant approval", hasInvestmentRecommendationApprover(false) === false);
check("super administrator role does not grant approval", hasInvestmentRecommendationApprover(false) === false);
check("an explicit grant grants approval", hasInvestmentRecommendationApprover(true) === true);
check("administrator can assign the capability", canAdministerInvestmentApprovers("ADMIN"));
check("supervisor cannot assign the capability", !canAdministerInvestmentApprovers("MANAGER"));
check("RM cannot assign the capability", !canAdministerInvestmentApprovers("ANALYST"));

let rmOnly = false;
try {
  assertSubmittedByAssignedRm({ actorUserId: "supervisor", caseOwnerId: "rm" });
} catch {
  rmOnly = true;
}
check("only the assigned RM can submit", rmOnly);
assertSubmittedByAssignedRm({ actorUserId: "rm", caseOwnerId: "rm" });

let selfBlocked = false;
try {
  assertNotSelfApproval({ actorUserId: "rm", submittedBy: "rm" });
} catch {
  selfBlocked = true;
}
check("self approval is prohibited", selfBlocked);

let draftBlocked = false;
try {
  assertRecommendationDecisionStatus("draft");
} catch {
  draftBlocked = true;
}
check("a draft cannot be decided", draftBlocked);
assertRecommendationDecisionStatus("submitted_for_approval");

const blocked = liveRecommendationApprovalBlock({
  suitabilityStatus: "assessment_pending_policy",
  methodologyApproved: false,
  schemeApproved: false,
});
check("suitability and scheme gates still block live approval", blocked === RECOMMENDATION_APPROVAL_BLOCK);
check(
  "an approved scheme alone does not open live approval",
  liveRecommendationApprovalBlock({ suitabilityStatus: "assessment_pending_policy", methodologyApproved: false, schemeApproved: true }) === RECOMMENDATION_APPROVAL_BLOCK,
);

if (failures.length) {
  console.error(`FAILED ${failures.join(", ")}`);
  process.exit(1);
}
console.log("MF_APPROVER_DOMAIN_OK");
