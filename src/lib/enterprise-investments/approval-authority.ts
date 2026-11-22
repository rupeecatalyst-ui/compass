import { RECOMMENDATION_APPROVAL_BLOCK } from "@/lib/enterprise-investments/case-rules";

/** Explicit capability. It is not implied by ADMIN, SUPER_ADMIN, supervisor, or RM. */
export const INVESTMENT_RECOMMENDATION_APPROVER = "investment_recommendation_approver";

/** Explicit scheme capability. It is not implied by any role or by the recommendation grant. */
export const INVESTMENT_SCHEME_APPROVER = "investment_scheme_approver";

export const RECOMMENDATION_WORKFLOW_STATUSES = [
  "draft",
  "submitted_for_approval",
  "approved",
  "returned",
  "rejected",
] as const;

export type RecommendationWorkflowStatus = (typeof RECOMMENDATION_WORKFLOW_STATUSES)[number];

export const APPROVER_GRANTOR_ROLES = ["SUPER_ADMIN", "ADMIN"] as const;

export function canAdministerInvestmentApprovers(role: string | null | undefined): boolean {
  return APPROVER_GRANTOR_ROLES.includes((role ?? "").toUpperCase() as (typeof APPROVER_GRANTOR_ROLES)[number]);
}

/** Role never grants the capability. Only an active explicit grant does. */
export function hasInvestmentRecommendationApprover(activeGrant: boolean): boolean {
  return activeGrant === true;
}

/** A recommendation grant does not satisfy this check. */
export function hasInvestmentSchemeApprover(activeGrant: boolean): boolean {
  return activeGrant === true;
}

export function assertSubmittedByAssignedRm(input: { actorUserId: string; caseOwnerId: string | null | undefined }): void {
  if (!input.caseOwnerId || input.actorUserId !== input.caseOwnerId) {
    throw new Error("Only the assigned RM can submit a recommendation for approval.");
  }
}

export function assertNotSelfApproval(input: { actorUserId: string; submittedBy: string | null | undefined }): void {
  if (input.submittedBy && input.actorUserId === input.submittedBy) {
    throw new Error("The author of a recommendation cannot approve, return, or reject it.");
  }
}

export function assertRecommendationDecisionStatus(status: string): void {
  if (status !== "submitted_for_approval") {
    throw new Error("Only a submitted recommendation can be decided.");
  }
}

/**
 * Live approval stays blocked until an approved suitability methodology and an approved scheme catalogue exist.
 * This function does not invent either of those.
 */
export function liveRecommendationApprovalBlock(input: {
  suitabilityStatus?: string | null;
  methodologyApproved?: boolean;
  schemeApproved?: boolean;
  distributionPolicyApproved?: boolean;
  schemeSourceCurrent?: boolean;
}): string {
  if (
    input.suitabilityStatus !== "assessed" ||
    input.methodologyApproved !== true ||
    input.schemeApproved !== true ||
    input.distributionPolicyApproved !== true ||
    input.schemeSourceCurrent !== true
  ) {
    return RECOMMENDATION_APPROVAL_BLOCK;
  }
  return "";
}
