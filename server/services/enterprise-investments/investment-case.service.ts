import { Prisma } from "@prisma/client";
import { decideInvestmentAccess, isInvestmentAdministrator, type InvestmentActor } from "@/lib/enterprise-investments/access";
import { RECOMMENDATION_APPROVAL_BLOCK, assertDraftAllocation, assertStructuredExecutionEvidence, assertTransactionTransition } from "@/lib/enterprise-investments/case-rules";
import {
  assertNotSelfApproval,
  assertRecommendationDecisionStatus,
  assertSubmittedByAssignedRm,
  canAdministerInvestmentApprovers,
  hasInvestmentRecommendationApprover,
  INVESTMENT_SCHEME_APPROVER,
  liveRecommendationApprovalBlock,
} from "@/lib/enterprise-investments/approval-authority";
import {
  MUTUAL_FUND_JOURNEY,
  ensureMutualFundDiscoveryDraft,
  mutualFundJourneyVersion,
  validateMutualFundJourney,
  type MutualFundJourneyAnswers,
} from "@/lib/enterprise-investments/journey";
import { missingRequiredJourneyAnswers } from "@/lib/product-journey/publication";
import { assertSchemeGovernancePermitted, parseSchemeFacts, SCHEME_SOURCE_APPROVED, type SchemeFactInput } from "@/lib/enterprise-investments/scheme-governance";
import {
  INVESTMENT_POLICY_PUBLICATION_BLOCK,
  MF_DISTRIBUTION_POLICY_CODE,
  MF_SUITABILITY_POLICY_CODE,
  SCHEME_APPROVER_MEMBERSHIP_BLOCK,
} from "@/lib/enterprise-investments/distribution-policy";
import { epdePrismaStore } from "@server/repositories/enterprise-policy/epde-prisma-store";
import { buildDraftPresentationOutline } from "@/lib/enterprise-investments/presentation";
import {
  INVESTMENT_PRESENTATION_TEMPLATE_VERSION,
  resolveStoredPresentation,
  writeDraftInvestmentPresentation,
} from "@/lib/enterprise-investments/presentation-document";
import { requestInvestmentPresentationDelivery } from "@/lib/enterprise-investments/delivery";
import { ecmContactService } from "@server/services/ecm/contact.service";
import { resolvePilotOrganizationId } from "@server/repositories/ecm/organization.repository";
import { investmentCaseRepository } from "@server/repositories/enterprise-investments/investment-case.repository";
import {
  EcmContactSoftDeletedError,
  isEcmContactActiveExistsError,
} from "@server/services/ecm/contact-identity-errors";
import { userAdminService } from "@server/services/user-admin.service";

export class InvestmentAccessError extends Error {
  readonly status = 403;
  constructor() {
    super("You do not have access to this investment case.");
    this.name = "InvestmentAccessError";
  }
}

async function actorScope(actor: InvestmentActor) {
  if (isInvestmentAdministrator(actor.role)) {
    return { actor, downlineUserIds: [] as string[], ownerIds: null as string[] | null };
  }
  const downlineUserIds = await userAdminService.resolveDownlineUserIds(actor.userId);
  const ownerIds = downlineUserIds.includes(actor.userId) ? downlineUserIds : [actor.userId, ...downlineUserIds];
  return { actor, downlineUserIds: ownerIds, ownerIds };
}

function assertCaseAccess(input: {
  actor: InvestmentActor;
  downlineUserIds: string[];
  caseOwnerId?: string | null;
  write: boolean;
}) {
  const decision = decideInvestmentAccess({
    actor: input.actor,
    caseOwnerId: input.caseOwnerId,
    downlineUserIds: input.downlineUserIds,
  });
  if (!decision.view || (input.write && !decision.modify)) throw new InvestmentAccessError();
}

export const investmentCaseService = {
  journey: MUTUAL_FUND_JOURNEY,

  async list(input: { actor: InvestmentActor; search?: string; page?: number; pageSize?: number }) {
    const organizationId = await resolvePilotOrganizationId();
    const scope = await actorScope(input.actor);
    const page = Math.max(1, input.page ?? 1);
    const pageSize = Math.min(50, Math.max(1, input.pageSize ?? 25));
    const listed = await investmentCaseRepository.list({
      organizationId,
      ownerIds: scope.ownerIds,
      search: input.search,
      page,
      pageSize,
    });
    const investors = new Map<string, { id: string; name: string; mobilePrimary: string }>();
    for (const row of listed.items) {
      if (!row.contact) continue;
      investors.set(row.contact.id, {
        id: row.contact.id,
        name: row.contact.name,
        mobilePrimary: row.contact.mobilePrimary,
      });
    }
    return { ...listed, cases: listed.items, investors: [...investors.values()] };
  },

  async get(input: { actor: InvestmentActor; id: string }) {
    const organizationId = await resolvePilotOrganizationId();
    const scope = await actorScope(input.actor);
    const row = await investmentCaseRepository.getById(organizationId, input.id);
    if (!row) return null;
    assertCaseAccess({ ...scope, caseOwnerId: row.ownerId, write: false });
    return row;
  },

  /**
   * Match or create the Contact, add investor without dropping other roles,
   * then open one case. The same submission key returns the existing case.
   */
  async ensureFromJourney(input: {
    mobile: string;
    name: string;
    submissionKey: string;
    answers: MutualFundJourneyAnswers;
    actor: InvestmentActor;
    ownerName?: string;
  }) {
    if (!input.submissionKey.trim()) throw new Error("A journey submission key is required.");
    const historical = mutualFundJourneyVersion(input.answers) === 1;
    if (historical) {
      const missing = validateMutualFundJourney(input.answers);
      if (missing.length > 0) throw new Error(`Missing journey answers: ${missing.join(", ")}`);
    }

    const organizationId = await resolvePilotOrganizationId();
    const governed = await ensureMutualFundDiscoveryDraft(organizationId, input.actor.userId);
    if (!historical) {
      const missing = missingRequiredJourneyAnswers(governed.draft.fields, input.answers);
      if (missing.length > 0) throw new Error(`Missing journey answers: ${missing.join(", ")}`);
    }
    const existingCase = await investmentCaseRepository.findBySubmission(
      organizationId,
      input.submissionKey.trim(),
    );
    if (existingCase) {
      const scope = await actorScope(input.actor);
      assertCaseAccess({ ...scope, caseOwnerId: existingCase.ownerId, write: false });
      return { case: existingCase, idempotentReplay: true };
    }

    const identity = await ecmContactService.resolveIdentityByMobile(input.mobile);
    if (identity.status === "soft_deleted") {
      if (!identity.snapshot) throw new Error("A deleted Contact matches this mobile.");
      throw new EcmContactSoftDeletedError(identity.snapshot);
    }

    const profile = {
      investmentHorizon: input.answers.horizon ?? "",
      riskAppetite: input.answers.riskProfile ?? "",
    };
    let contactId: string;
    if (identity.status === "active" && identity.contact) {
      contactId = identity.contact.id;
      await ecmContactService.assignInvestorRole({
        contactId,
        actorUserId: input.actor.userId,
        profile,
      });
    } else {
      try {
        const created = await ecmContactService.register({
          name: input.name,
          mobilePrimary: input.mobile,
          createdBy: input.actor.userId,
          roles: ["investor"],
          roleProfiles: { investor: profile },
          status: "provisional",
        });
        contactId = created.id;
      } catch (error) {
        if (!isEcmContactActiveExistsError(error) || !error.snapshot.contactId) throw error;
        contactId = error.snapshot.contactId;
        await ecmContactService.assignInvestorRole({
          contactId,
          actorUserId: input.actor.userId,
          profile,
        });
      }
    }

    try {
      const createdCase = await investmentCaseRepository.create({
        organizationId,
        contactId,
        submissionKey: input.submissionKey.trim(),
        requirementSummary: input.answers.objective,
        objective: input.answers.objective,
        amount: input.answers.amount,
        contributionMode: input.answers.contributionMode,
        horizon: input.answers.horizon,
        riskProfile: input.answers.riskProfile,
        liquidityNeeds: input.answers.liquidityNeeds,
        discoveryAnswers: input.answers,
        journeyOrigin: "mutual_fund_discovery",
        journeyVersion: mutualFundJourneyVersion(input.answers),
        ownerId: input.actor.userId,
        ownerName: input.ownerName,
        createdBy: input.actor.userId,
      });
      return { case: createdCase, idempotentReplay: false };
    } catch (error) {
      const unique = error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
      if (!unique) throw error;
      const replay = await investmentCaseRepository.findBySubmission(organizationId, input.submissionKey.trim());
      if (!replay) throw error;
      const scope = await actorScope(input.actor);
      assertCaseAccess({ ...scope, caseOwnerId: replay.ownerId, write: false });
      return { case: replay, idempotentReplay: true };
    }
  },

  async addDraftRecommendation(input: {
    caseId: string;
    actor: InvestmentActor;
    rationale: string;
    suitabilityEvidence?: string;
    suitabilityAssessmentId?: string;
    lines: Array<{
      schemeReference: string;
      schemeLabel: string;
      allocationAmount: string;
      allocationPercent?: string;
      investmentMode?: string;
      rationale: string;
    }>;
  }) {
    const organizationId = await resolvePilotOrganizationId();
    const scope = await actorScope(input.actor);
    const existing = await investmentCaseRepository.getById(organizationId, input.caseId);
    if (!existing) throw new Error("Investment case not found.");
    assertCaseAccess({ ...scope, caseOwnerId: existing.ownerId, write: true });
    const answers = existing.discoveryAnswers as Record<string, string> | null;
    assertDraftAllocation({
      requirementAmount: existing.amount?.toString(),
      sipAmount: answers?.sipAmount,
      lines: input.lines,
    });
    return {
      recommendation: await investmentCaseRepository.addDraftRecommendation({
        ...input,
        actorUserId: input.actor.userId,
      }),
      approval: "draft" as const,
      blockedReason: RECOMMENDATION_APPROVAL_BLOCK,
    };
  },

  async updateTransaction(input: {
    caseId: string;
    transactionId: string;
    status: string;
    confirmationEvidence?: string;
    evidence?: unknown;
    actor: InvestmentActor;
  }) {
    const organizationId = await resolvePilotOrganizationId();
    const scope = await actorScope(input.actor);
    const existing = await investmentCaseRepository.getById(organizationId, input.caseId);
    if (!existing) throw new Error("Investment case not found.");
    assertCaseAccess({ ...scope, caseOwnerId: existing.ownerId, write: true });
    const current = await investmentCaseRepository.findTransaction({
      organizationId,
      caseId: input.caseId,
      transactionId: input.transactionId,
    });
    if (!current) throw new Error("Investment transaction not found.");
    const status = assertTransactionTransition({
      current: current.status,
      next: input.status,
      confirmationEvidence: input.confirmationEvidence,
      evidence: input.evidence,
    });
    const evidence = status === "confirmed_executed" ? assertStructuredExecutionEvidence(input.evidence) : null;
    const updated = await investmentCaseRepository.updateTransaction({
      organizationId,
      caseId: input.caseId,
      transactionId: input.transactionId,
      status,
      confirmationEvidence: evidence
        ? `supplied:${evidence.transactionReference}`
        : input.confirmationEvidence,
      evidenceStatus: evidence?.evidenceStatus,
      evidenceReference: evidence?.transactionReference,
      evidenceChannel: evidence?.channel,
      evidenceConfirmedOn: evidence?.confirmationDate,
      confirmingEmployeeId: evidence?.confirmingEmployeeId,
      actorUserId: input.actor.userId,
    });
    if (!updated) throw new Error("Investment transaction not found.");
    return updated;
  },

  async preparePresentation(input: { caseId: string; actor: InvestmentActor }) {
    const organizationId = await resolvePilotOrganizationId();
    const scope = await actorScope(input.actor);
    const existing = await investmentCaseRepository.getById(organizationId, input.caseId);
    if (!existing) throw new Error("Investment case not found.");
    assertCaseAccess({ ...scope, caseOwnerId: existing.ownerId, write: true });
    const latest = existing.recommendations[0];
    const outline = buildDraftPresentationOutline({
      customerName: existing.contact.name,
      caseReference: existing.caseReference,
      requirement: existing.requirementSummary,
      horizon: existing.horizon,
      amount: existing.amount?.toString(),
      lines: latest?.lines.map((line) => ({
        schemeLabel: line.schemeLabel,
        allocationAmount: line.allocationAmount.toString(),
        allocationPercent: line.allocationPercent?.toString(),
      })),
    });
    const nextVersion = (existing.presentations[0]?.version ?? 0) + 1;
    const answers = existing.discoveryAnswers as Record<string, string> | null;
    const suitability = existing.suitabilityAssessments[0];
    const storageRef = await writeDraftInvestmentPresentation({
      customerName: existing.contact.name,
      caseReference: existing.caseReference,
      objective: existing.objective ?? existing.requirementSummary,
      requirement: existing.requirementSummary,
      amount: existing.amount?.toString(),
      sipAmount: answers?.sipAmount,
      contributionMode: existing.contributionMode,
      horizon: existing.horizon,
      suitabilityStatus: suitability?.status ?? "assessment_pending_policy",
      lines: (latest?.lines ?? []).map((line) => ({
        schemeLabel: line.schemeLabel,
        allocationAmount: line.allocationAmount.toString(),
        allocationPercent: line.allocationPercent?.toString(),
        investmentMode: line.investmentMode,
        rationale: line.rationale,
      })),
      rationale: latest?.rationale ?? "No recommendation rationale has been recorded.",
      recommendationVersion: latest?.version ?? 0,
      presentationVersion: nextVersion,
      presentationDate: new Date(),
      approvalStatus: "draft",
    });
    const presentation = await investmentCaseRepository.addPresentation({
      caseId: input.caseId,
      recommendationId: latest?.id,
      outline: { ...outline, templateVersion: INVESTMENT_PRESENTATION_TEMPLATE_VERSION, approvalStatus: "draft" },
      storageRef,
      templateVersion: INVESTMENT_PRESENTATION_TEMPLATE_VERSION,
      actorUserId: input.actor.userId,
    });
    return { presentation, outline };
  },

  async readPresentationDownload(input: { caseId: string; presentationId: string; actor: InvestmentActor }) {
    const existing = await this.get({ actor: input.actor, id: input.caseId });
    if (!existing) return null;
    const presentation = existing.presentations.find((item) => item.id === input.presentationId);
    if (!presentation?.storageRef) return null;
    const filePath = resolveStoredPresentation(presentation.storageRef);
    if (!filePath) return null;
    const safeReference = existing.caseReference.replace(/[^A-Za-z0-9._-]/g, "");
    return {
      filePath,
      fileName: `${safeReference || "investment-proposal"}-v${presentation.version}-draft.pptx`,
      approvalStatus: presentation.approvalStatus,
    };
  },

  async recordSuitability(input: {
    caseId: string;
    actor: InvestmentActor;
    objective?: string;
    horizon?: string;
    riskProfile?: string;
    liquidityNeeds?: string;
    financialCapacity?: string;
    investmentExperience?: string;
    rationale?: string;
    answers?: Record<string, string>;
  }) {
    const missing = ["objective", "horizon", "riskProfile", "liquidityNeeds", "investmentExperience", "rationale"].filter(
      (key) => !String(input[key as keyof typeof input] ?? "").trim(),
    );
    if (missing.length > 0) throw new Error(`Missing suitability inputs: ${missing.join(", ")}`);
    const organizationId = await resolvePilotOrganizationId();
    const scope = await actorScope(input.actor);
    const existing = await investmentCaseRepository.getById(organizationId, input.caseId);
    if (!existing) throw new Error("Investment case not found.");
    assertCaseAccess({ ...scope, caseOwnerId: existing.ownerId, write: true });
    const governed = await ensureMutualFundDiscoveryDraft(organizationId, input.actor.userId);
    const recorded = {
      objective: input.objective!.trim(),
      horizon: input.horizon!.trim(),
      riskProfile: input.riskProfile!.trim(),
      liquidityNeeds: input.liquidityNeeds!.trim(),
      financialCapacity: input.financialCapacity?.trim() ?? "",
      investmentExperience: input.investmentExperience!.trim(),
      rationale: input.rationale!.trim(),
    };
    return investmentCaseRepository.recordSuitability({
      caseId: input.caseId,
      objective: recorded.objective,
      horizon: recorded.horizon,
      riskAnswers: { riskProfile: recorded.riskProfile },
      answers: { ...recorded, ...(input.answers ?? {}) },
      sourceJourneyVersion: governed.bookRevision,
      sourceJourneyHash: governed.configurationHash,
      liquidityNeeds: recorded.liquidityNeeds,
      financialCapacity: input.financialCapacity?.trim(),
      investmentExperience: recorded.investmentExperience,
      rationale: recorded.rationale,
      authorUserId: input.actor.userId,
    });
  },

  async registerInactiveScheme(input: { actor: InvestmentActor } & SchemeFactInput) {
    if (!isInvestmentAdministrator(input.actor.role)) throw new InvestmentAccessError();
    const facts = parseSchemeFacts(input);
    const organizationId = await resolvePilotOrganizationId();
    return investmentCaseRepository.registerInactiveScheme({
      organizationId,
      ...facts,
      actorUserId: input.actor.userId,
    });
  },

  async updateDraftScheme(input: { actor: InvestmentActor } & SchemeFactInput) {
    if (!isInvestmentAdministrator(input.actor.role)) throw new InvestmentAccessError();
    const facts = parseSchemeFacts(input);
    const organizationId = await resolvePilotOrganizationId();
    const updated = await investmentCaseRepository.updateDraftSchemeFacts({
      organizationId,
      ...facts,
      actorUserId: input.actor.userId,
    });
    if (!updated) throw new Error("Investment scheme not found.");
    return updated;
  },

  async requestSchemeReview(input: { actor: InvestmentActor; schemeCode: string }) {
    if (!isInvestmentAdministrator(input.actor.role)) throw new InvestmentAccessError();
    const organizationId = await resolvePilotOrganizationId();
    const updated = await investmentCaseRepository.requestSchemeReview({
      organizationId,
      schemeCode: input.schemeCode.trim(),
      actorUserId: input.actor.userId,
    });
    if (!updated) throw new Error("Investment scheme not found.");
    return updated;
  },

  async decideSchemeGovernance(input: {
    actor: InvestmentActor;
    schemeCode: string;
    attempted: "approve" | "reject" | "activate" | "revoke";
  }) {
    if (!isInvestmentAdministrator(input.actor.role)) throw new InvestmentAccessError();
    const organizationId = await resolvePilotOrganizationId();
    const existing = await investmentCaseRepository.recordSchemeGovernanceDenial({
      organizationId,
      schemeCode: input.schemeCode.trim(),
      actorUserId: input.actor.userId,
      attempted: input.attempted,
    });
    if (!existing) throw new Error("Investment scheme not found.");
    const schemeGrant = await investmentCaseRepository.findActiveSchemeApproverGrant(organizationId, input.actor.userId);
    if (schemeGrant) {
      await investmentCaseRepository.recordGrantAttempt({
        organizationId,
        userId: input.actor.userId,
        capability: INVESTMENT_SCHEME_APPROVER,
        action: "scheme_approval_denied",
        actorUserId: input.actor.userId,
        detail: { schemeCode: existing.schemeCode, result: "denied" },
      });
    }
    assertSchemeGovernancePermitted();
  },

  async ensureDistributionPolicyDraft(input: { actor: InvestmentActor }) {
    if (!isInvestmentAdministrator(input.actor.role)) throw new InvestmentAccessError();
    const organizationId = await resolvePilotOrganizationId();
    return epdePrismaStore.ensureDistributionDraft(organizationId, input.actor.userId);
  },

  async publishDistributionPolicy(input: { actor: InvestmentActor }) {
    const organizationId = await resolvePilotOrganizationId();
    await epdePrismaStore.recordPublicationDenial(organizationId, input.actor.userId);
    throw new Error(INVESTMENT_POLICY_PUBLICATION_BLOCK);
  },

  async grantSchemeApprover(input: { actor: InvestmentActor; userId: string }) {
    if (!canAdministerInvestmentApprovers(input.actor.role)) throw new InvestmentAccessError();
    const organizationId = await resolvePilotOrganizationId();
    if (input.userId === input.actor.userId) {
      await investmentCaseRepository.recordGrantAttempt({
        organizationId,
        userId: input.userId,
        capability: INVESTMENT_SCHEME_APPROVER,
        action: "self_grant_denied",
        actorUserId: input.actor.userId,
        detail: { result: "denied" },
      });
      throw new Error("An administrator cannot grant investment scheme approval to themselves.");
    }
    await investmentCaseRepository.recordGrantAttempt({
      organizationId,
      userId: input.userId,
      capability: INVESTMENT_SCHEME_APPROVER,
      action: "grant_denied_membership",
      actorUserId: input.actor.userId,
      detail: { result: "denied", reason: "membership_unverified" },
    });
    throw new Error(SCHEME_APPROVER_MEMBERSHIP_BLOCK);
  },

  async previewGovernedJourney(actor: InvestmentActor) {
    const organizationId = await resolvePilotOrganizationId();
    const governed = await ensureMutualFundDiscoveryDraft(organizationId, actor.userId);
    return {
      journey: {
        ...MUTUAL_FUND_JOURNEY,
        stages: governed.draft.stages,
        fields: governed.draft.fields,
        publiclyEnabled: false,
      },
      published: false as const,
      publiclyEnabled: false as const,
      documentCollection: governed.draft.documentCollection ?? null,
      bookRevision: governed.bookRevision,
      configurationHash: governed.configurationHash,
      renderer: "catalyst_one_product_journey" as const,
    };
  },

  async approveRecommendation(): Promise<never> {
    throw new Error(RECOMMENDATION_APPROVAL_BLOCK);
  },

  async grantRecommendationApprover(input: { actor: InvestmentActor; userId: string; organizationId: string }) {
    if (!canAdministerInvestmentApprovers(input.actor.role)) {
      throw new InvestmentAccessError();
    }
    if (input.userId === input.actor.userId) {
      throw new Error("An administrator cannot grant investment recommendation approval to themselves.");
    }
    return investmentCaseRepository.grantApprover({
      organizationId: input.organizationId,
      userId: input.userId,
      actorUserId: input.actor.userId,
    });
  },

  async revokeRecommendationApprover(input: { actor: InvestmentActor; userId: string; organizationId: string }) {
    if (!canAdministerInvestmentApprovers(input.actor.role)) throw new InvestmentAccessError();
    return investmentCaseRepository.revokeApprover({
      organizationId: input.organizationId,
      userId: input.userId,
      actorUserId: input.actor.userId,
    });
  },

  async submitRecommendation(input: { caseId: string; recommendationId: string; actor: InvestmentActor }) {
    const organizationId = await resolvePilotOrganizationId();
    const scope = await actorScope(input.actor);
    const existing = await investmentCaseRepository.getById(organizationId, input.caseId);
    if (!existing) throw new Error("Investment case not found.");
    assertCaseAccess({ ...scope, caseOwnerId: existing.ownerId, write: true });
    assertSubmittedByAssignedRm({ actorUserId: input.actor.userId, caseOwnerId: existing.ownerId });
    const recommendation = existing.recommendations.find((row) => row.id === input.recommendationId);
    if (!recommendation) throw new Error("Investment recommendation not found.");
    if (recommendation.status !== "draft") {
      throw new Error("Only a draft recommendation can be submitted. A material change requires a new version.");
    }
    const codes = recommendation.lines.map((line) => line.schemeReference.trim());
    if (codes.some((code) => !code)) {
      throw new Error("Every recommendation line must reference a registered scheme code.");
    }
    const registered = new Set(await investmentCaseRepository.findRegisteredSchemeCodes(organizationId, codes));
    const unknown = [...new Set(codes.filter((code) => !registered.has(code)))];
    if (unknown.length > 0) {
      throw new Error(`Recommendation lines must reference a registered scheme code. Unknown: ${unknown.join(", ")}`);
    }
    return investmentCaseRepository.submitRecommendation({
      caseId: input.caseId,
      recommendationId: recommendation.id,
      actorUserId: input.actor.userId,
    });
  },

  async decideRecommendation(input: {
    caseId: string;
    recommendationId: string;
    decision: "approved" | "returned" | "rejected";
    note?: string;
    actor: InvestmentActor;
  }) {
    const organizationId = await resolvePilotOrganizationId();
    const existing = await investmentCaseRepository.getById(organizationId, input.caseId);
    if (!existing) throw new Error("Investment case not found.");
    const recommendation = existing.recommendations.find((row) => row.id === input.recommendationId);
    if (!recommendation) throw new Error("Investment recommendation not found.");
    const grant = await investmentCaseRepository.findActiveApproverGrant(organizationId, input.actor.userId);
    if (!hasInvestmentRecommendationApprover(Boolean(grant))) throw new InvestmentAccessError();
    assertRecommendationDecisionStatus(recommendation.status);
    assertNotSelfApproval({ actorUserId: input.actor.userId, submittedBy: recommendation.submittedBy });
    if (input.decision === "approved") {
      const suitability = existing.suitabilityAssessments[0];
      const recommendable = await investmentCaseRepository.listRecommendableSchemes(organizationId);
      const approvedCodes = new Set(recommendable.map((scheme) => scheme.schemeCode));
      const publishedMethodology = await epdePrismaStore.readPublishedPolicy(organizationId, MF_SUITABILITY_POLICY_CODE);
      const publishedDistribution = await epdePrismaStore.readPublishedPolicy(organizationId, MF_DISTRIBUTION_POLICY_CODE);
      if (publishedMethodology != null || publishedDistribution != null || SCHEME_SOURCE_APPROVED) {
        throw new Error(RECOMMENDATION_APPROVAL_BLOCK);
      }
      const block = liveRecommendationApprovalBlock({
        suitabilityStatus: suitability?.status,
        methodologyApproved: false,
        schemeApproved: recommendation.lines.every((line) => approvedCodes.has(line.schemeReference)),
        distributionPolicyApproved: false,
        schemeSourceCurrent: false,
      });
      throw new Error(block || RECOMMENDATION_APPROVAL_BLOCK);
    }
    return investmentCaseRepository.decideRecommendation({
      caseId: input.caseId,
      recommendationId: recommendation.id,
      decision: input.decision,
      note: input.note?.trim() || "",
      actorUserId: input.actor.userId,
    });
  },

  async listApprovalQueue(input: { actor: InvestmentActor }) {
    const organizationIds = await investmentCaseRepository.listActiveApproverOrganizations(input.actor.userId);
    const rows = await investmentCaseRepository.listSubmittedRecommendations(organizationIds);
    return rows.map((row) => ({
      recommendationId: row.id,
      version: row.version,
      status: row.status,
      submittedBy: row.submittedBy,
      caseId: row.investmentCase.id,
      caseReference: row.investmentCase.caseReference,
      organizationId: row.investmentCase.organizationId,
    }));
  },

  async listRecommendableSchemes() {
    const organizationId = await resolvePilotOrganizationId();
    return investmentCaseRepository.listRecommendableSchemes(organizationId);
  },

  async requestPresentationDelivery(input: { recipientEmail: string; presentationVersion: number }) {
    return requestInvestmentPresentationDelivery(input);
  },
};
