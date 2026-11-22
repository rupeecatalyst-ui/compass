import { Prisma } from "@prisma/client";
import { decideInvestmentAccess, isInvestmentAdministrator, type InvestmentActor } from "@/lib/enterprise-investments/access";
import { RECOMMENDATION_APPROVAL_BLOCK, assertDraftAllocation } from "@/lib/enterprise-investments/case-rules";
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
        journeyVersion: MUTUAL_FUND_JOURNEY.journeyVersion,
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
    lines: Array<{
      schemeReference: string;
      schemeLabel: string;
      allocationAmount: string;
      allocationPercent?: string;
      rationale: string;
    }>;
  }) {
    const organizationId = await resolvePilotOrganizationId();
    const scope = await actorScope(input.actor);
    const existing = await investmentCaseRepository.getById(organizationId, input.caseId);
    if (!existing) throw new Error("Investment case not found.");
    assertCaseAccess({ ...scope, caseOwnerId: existing.ownerId, write: true });
    assertDraftAllocation({ requirementAmount: existing.amount?.toString(), lines: input.lines });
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
    actor: InvestmentActor;
  }) {
    const status = assertTransactionTransition({
      next: input.status,
      confirmationEvidence: input.confirmationEvidence,
    });
    const organizationId = await resolvePilotOrganizationId();
    const scope = await actorScope(input.actor);
    const existing = await investmentCaseRepository.getById(organizationId, input.caseId);
    if (!existing) throw new Error("Investment case not found.");
    assertCaseAccess({ ...scope, caseOwnerId: existing.ownerId, write: true });
    const updated = await investmentCaseRepository.updateTransaction({
      organizationId,
      caseId: input.caseId,
      transactionId: input.transactionId,
      status,
      confirmationEvidence: input.confirmationEvidence,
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
    const presentation = await investmentCaseRepository.addPresentation({
      caseId: input.caseId,
      recommendationId: latest?.id,
      outline,
      actorUserId: input.actor.userId,
    });
    return { presentation, outline };
  },
};
