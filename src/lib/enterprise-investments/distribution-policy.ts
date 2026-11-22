import { createHash } from "node:crypto";
import type { EpdePolicy, EpdePolicyVersion } from "@/types/enterprise-policy-decision-engine";

/** Unpublished proposal. It is not an eligibility decision. */
export const MF_DISTRIBUTION_POLICY_CODE = "mf_distributor_regular_plan";

/** No suitability methodology is stored or published. */
export const MF_SUITABILITY_POLICY_CODE = "mf_suitability_methodology";

/** A stored policy record cannot open recommendation approval. */
export const INVESTMENT_POLICY_ENFORCEMENT_ENABLED = false;

export const INVESTMENT_POLICY_PUBLICATION_BLOCK =
  "Investment policy publication stays disabled. An unpublished draft grants no eligibility.";

export const SCHEME_APPROVER_MEMBERSHIP_BLOCK =
  "Scheme approver grants stay disabled until an employee organisation membership source is verified.";

export function investmentPolicyHash(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

/**
 * Regular Plans are a proposed distributor limit. Direct Plans are not eligible.
 * The draft has no allow outcome, no score, and no empanelment or source claim.
 */
export function mutualFundDistributionDraft(organizationId: string, actorId: string, now = new Date().toISOString()): {
  policy: EpdePolicy;
  version: EpdePolicyVersion;
} {
  const policyId = `policy-${organizationId}-mf-distribution`;
  const versionId = `${policyId}-v1`;
  const conditionId = `${versionId}-plan`;
  const expressionId = `${versionId}-expression`;
  const policy: EpdePolicy = {
    id: policyId,
    tenantId: organizationId,
    policyCode: MF_DISTRIBUTION_POLICY_CODE,
    policyName: "Mutual Fund distributor plan proposal",
    description:
      "Proposed draft: distributor-led recommendations would be limited to Regular Plans. This draft is not published, does not make Regular or Direct Plans eligible, and does not record AMC empanelment or an approved scheme source.",
    category: "eligibility",
    priority: 100,
    scopes: [{ id: `${policyId}-scope`, scopeType: "organization", scopeRef: organizationId, label: "Organisation" }],
    dependencyPolicyIds: [],
    lifecycleStatus: "draft",
    active: false,
    enabled: false,
    createdBy: actorId,
    createdOn: now,
    modifiedBy: actorId,
    modifiedOn: now,
  };
  const version: EpdePolicyVersion = {
    id: versionId,
    policyId,
    policyCode: MF_DISTRIBUTION_POLICY_CODE,
    versionMajor: 1,
    versionMinor: 0,
    lifecycleStatus: "draft",
    conditions: [{ id: conditionId, fieldRef: "directOrRegular", operator: "equals", value: "regular" }],
    expressions: [{
      id: expressionId,
      expressionCode: "regular_plan_proposal",
      operator: "equals",
      conditionIds: [conditionId],
      childExpressionIds: [],
      enabled: true,
    }],
    actions: [{ id: `${versionId}-log`, actionCode: "record_proposal", actionKind: "log", enabled: true }],
    variables: [],
    outcomes: [{
      id: `${versionId}-outcome`,
      outcomeCode: "not_in_force",
      label: "Draft proposal. Not an eligibility decision.",
      disposition: "review",
    }],
    rootExpressionId: expressionId,
    createdBy: actorId,
    createdOn: now,
    modifiedBy: actorId,
    modifiedOn: now,
  };
  return { policy, version };
}

export function publishedPolicyCanApprove(published: boolean): boolean {
  return INVESTMENT_POLICY_ENFORCEMENT_ENABLED && published;
}

/** Fields that are not known stay null. This does not create an approval. */
export function emptyApprovalEvidence(input: { recommendationId: string; recommendationVersion: number }) {
  return {
    recommendationId: input.recommendationId,
    recommendationVersion: input.recommendationVersion,
    assessmentId: null,
    assessmentVersion: null,
    methodologyId: null,
    methodologyVersion: null,
    methodologyHash: null,
    schemeSnapshots: null,
    distributionPolicyId: null,
    distributionPolicyHash: null,
    approverGrantId: null,
    actorUserId: null,
    decidedAt: null,
  };
}
