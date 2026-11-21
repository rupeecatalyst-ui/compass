import { RECOMMENDATION_APPROVAL_BLOCK } from "@/lib/enterprise-investments/case-rules";
import { assertTransactionTransition } from "@/lib/enterprise-investments/case-rules";
import {
  MUTUAL_FUND_JOURNEY,
  validateMutualFundJourney,
  type MutualFundJourneyAnswers,
} from "@/lib/enterprise-investments/journey";
import { buildDraftPresentationOutline } from "@/lib/enterprise-investments/presentation";
import { ecmContactService } from "@server/services/ecm/contact.service";
import { resolvePilotOrganizationId } from "@server/repositories/ecm/organization.repository";
import { investmentCaseRepository } from "@server/repositories/enterprise-investments/investment-case.repository";
import { EcmContactSoftDeletedError } from "@server/services/ecm/contact-identity-errors";

export const investmentCaseService = {
  journey: MUTUAL_FUND_JOURNEY,

  async searchInvestors(search?: string) {
    return ecmContactService.query({
      search,
      roles: ["investor"],
      page: 1,
      pageSize: 20,
    });
  },

  async list(search?: string) {
    const organizationId = await resolvePilotOrganizationId();
    return investmentCaseRepository.list(organizationId, search);
  },

  async get(id: string) {
    const organizationId = await resolvePilotOrganizationId();
    return investmentCaseRepository.getById(organizationId, id);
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
    actorUserId: string;
    ownerName?: string;
  }) {
    const missing = validateMutualFundJourney(input.answers);
    if (missing.length > 0) {
      throw new Error(`Missing journey answers: ${missing.join(", ")}`);
    }
    if (!input.submissionKey.trim()) throw new Error("A journey submission key is required.");

    const organizationId = await resolvePilotOrganizationId();
    const existingCase = await investmentCaseRepository.findBySubmission(
      organizationId,
      input.submissionKey.trim(),
    );
    if (existingCase) return { case: existingCase, idempotentReplay: true };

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
        actorUserId: input.actorUserId,
        profile,
      });
    } else {
      const created = await ecmContactService.register({
        name: input.name,
        mobilePrimary: input.mobile,
        createdBy: input.actorUserId,
        roles: ["investor"],
        roleProfiles: { investor: profile },
        status: "provisional",
      });
      contactId = created.id;
    }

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
      journeyVersion: MUTUAL_FUND_JOURNEY.journeyVersion,
      ownerId: input.actorUserId,
      ownerName: input.ownerName,
      createdBy: input.actorUserId,
    });
    return { case: createdCase, idempotentReplay: false };
  },

  async addDraftRecommendation(input: {
    caseId: string;
    actorUserId: string;
    rationale: string;
    suitabilityEvidence?: string;
    lines: Array<{
      schemeReference: string;
      schemeLabel: string;
      allocationAmount: string;
      rationale: string;
    }>;
  }) {
    const organizationId = await resolvePilotOrganizationId();
    const existing = await investmentCaseRepository.getById(organizationId, input.caseId);
    if (!existing) throw new Error("Investment case not found.");
    if (input.lines.length === 0) throw new Error("A draft recommendation needs at least one scheme line.");
    return {
      recommendation: await investmentCaseRepository.addDraftRecommendation(input),
      approval: "draft" as const,
      blockedReason: RECOMMENDATION_APPROVAL_BLOCK,
    };
  },

  async updateTransaction(input: {
    caseId: string;
    transactionId: string;
    status: string;
    confirmationEvidence?: string;
    actorUserId: string;
  }) {
    const status = assertTransactionTransition({
      next: input.status,
      confirmationEvidence: input.confirmationEvidence,
    });
    const organizationId = await resolvePilotOrganizationId();
    const updated = await investmentCaseRepository.updateTransaction({
      ...input,
      organizationId,
      status,
    });
    if (!updated) throw new Error("Investment transaction not found.");
    return updated;
  },

  async preparePresentation(input: { caseId: string; actorUserId: string }) {
    const organizationId = await resolvePilotOrganizationId();
    const existing = await investmentCaseRepository.getById(organizationId, input.caseId);
    if (!existing) throw new Error("Investment case not found.");
    const outline = buildDraftPresentationOutline({
      customerName: existing.contact.name,
      caseReference: existing.caseReference,
      requirement: existing.requirementSummary,
    });
    const presentation = await investmentCaseRepository.addPresentation({
      caseId: input.caseId,
      recommendationId: existing.recommendations[0]?.id,
      outline,
      actorUserId: input.actorUserId,
    });
    return { presentation, outline };
  },
};
