import { Prisma } from "@prisma/client";
import { prisma } from "@server/lib/prisma";
import { allocateInvestmentCaseReference } from "@server/services/enterprise-investments/case-number.service";

const caseInclude = {
  recommendations: { include: { lines: true }, orderBy: { version: "desc" as const } },
  transactions: { orderBy: { createdAt: "asc" as const } },
  presentations: { orderBy: { version: "desc" as const } },
  suitabilityAssessments: { orderBy: { version: "desc" as const }, take: 5 },
  audits: { orderBy: { createdAt: "desc" as const }, take: 20 },
  contact: { select: { id: true, name: true, mobilePrimary: true, roles: true } },
};

export const investmentCaseRepository = {
  async findBySubmission(organizationId: string, submissionKey: string) {
    return prisma.enterpriseInvestmentCase.findUnique({
      where: { organizationId_submissionKey: { organizationId, submissionKey } },
      include: caseInclude,
    });
  },

  async list(input: {
    organizationId: string;
    ownerIds: string[] | null;
    search?: string;
    page: number;
    pageSize: number;
  }) {
    const where = {
      organizationId: input.organizationId,
      ...(input.ownerIds ? { ownerId: { in: input.ownerIds } } : {}),
      ...(input.search
        ? {
            OR: [
              { caseReference: { contains: input.search, mode: "insensitive" as const } },
              { requirementSummary: { contains: input.search, mode: "insensitive" as const } },
              { contact: { name: { contains: input.search, mode: "insensitive" as const } } },
              { contact: { mobilePrimary: { contains: input.search } } },
            ],
          }
        : {}),
    };
    const [total, items] = await Promise.all([
      prisma.enterpriseInvestmentCase.count({ where }),
      prisma.enterpriseInvestmentCase.findMany({
        where,
        include: caseInclude,
        orderBy: { updatedAt: "desc" },
        skip: (input.page - 1) * input.pageSize,
        take: input.pageSize,
      }),
    ]);
    return { items, total, page: input.page, pageSize: input.pageSize };
  },

  async getById(organizationId: string, id: string) {
    return prisma.enterpriseInvestmentCase.findFirst({
      where: { id, organizationId },
      include: caseInclude,
    });
  },

  async create(input: {
    organizationId: string;
    contactId: string;
    submissionKey?: string;
    requirementSummary: string;
    objective?: string;
    amount?: string;
    contributionMode?: string;
    horizon?: string;
    riskProfile?: string;
    liquidityNeeds?: string;
    discoveryAnswers: Record<string, string>;
    journeyOrigin: string;
    journeyVersion: number;
    ownerId?: string;
    ownerName?: string;
    createdBy: string;
  }) {
    const caseReference = await allocateInvestmentCaseReference(input.organizationId);
    return prisma.enterpriseInvestmentCase.create({
      data: {
        organizationId: input.organizationId,
        contactId: input.contactId,
        caseReference,
        submissionKey: input.submissionKey,
        requirementSummary: input.requirementSummary,
        objective: input.objective,
        amount: input.amount,
        contributionMode: input.contributionMode,
        horizon: input.horizon,
        riskProfile: input.riskProfile,
        liquidityNeeds: input.liquidityNeeds,
        discoveryAnswers: input.discoveryAnswers,
        journeyOrigin: input.journeyOrigin,
        journeyVersion: input.journeyVersion,
        ownerId: input.ownerId,
        ownerName: input.ownerName,
        status: "discovery_complete",
        createdBy: input.createdBy,
        audits: {
          create: {
            action: "case_created",
            actorUserId: input.createdBy,
            detail: { submissionKey: input.submissionKey ?? null },
          },
        },
      },
      include: caseInclude,
    });
  },

  async addDraftRecommendation(input: {
    caseId: string;
    actorUserId: string;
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
    const latest = await prisma.enterpriseInvestmentRecommendation.findFirst({
      where: { caseId: input.caseId },
      orderBy: { version: "desc" },
    });
    const version = (latest?.version ?? 0) + 1;
    const recommendation = await prisma.enterpriseInvestmentRecommendation.create({
      data: {
        caseId: input.caseId,
        version,
        status: "draft",
        rationale: input.rationale,
        suitabilityEvidence: input.suitabilityEvidence,
        suitabilityAssessmentId: input.suitabilityAssessmentId,
        createdBy: input.actorUserId,
        lines: {
          create: input.lines.map((line, index) => ({
            schemeReference: line.schemeReference,
            schemeLabel: line.schemeLabel,
            allocationAmount: line.allocationAmount,
            allocationPercent: line.allocationPercent,
            investmentMode: line.investmentMode,
            rationale: line.rationale,
            sortOrder: index,
          })),
        },
      },
      include: { lines: true },
    });
    await prisma.enterpriseInvestmentTransaction.createMany({
      data: recommendation.lines.map((line) => ({
        caseId: input.caseId,
        recommendationLineId: line.id,
        schemeReference: line.schemeReference,
        status: "proposed",
        updatedBy: input.actorUserId,
      })),
    });
    await prisma.enterpriseInvestmentCase.update({
      where: { id: input.caseId },
      data: { recommendationStatus: "draft", status: "recommendation_draft" },
    });
    await prisma.enterpriseInvestmentAudit.create({
      data: {
        caseId: input.caseId,
        action: "recommendation_draft_recorded",
        actorUserId: input.actorUserId,
        detail: { version, lineCount: input.lines.length },
      },
    });
    return recommendation;
  },

  async updateTransaction(input: {
    organizationId: string;
    caseId: string;
    transactionId: string;
    status: string;
    confirmationEvidence?: string;
    evidenceStatus?: string;
    evidenceReference?: string;
    evidenceChannel?: string;
    evidenceConfirmedOn?: string;
    confirmingEmployeeId?: string;
    actorUserId: string;
  }) {
    const row = await prisma.enterpriseInvestmentTransaction.findFirst({
      where: { id: input.transactionId, caseId: input.caseId, investmentCase: { organizationId: input.organizationId } },
    });
    if (!row) return null;
    const updated = await prisma.enterpriseInvestmentTransaction.update({
      where: { id: row.id },
      data: {
        status: input.status,
        confirmationEvidence: input.confirmationEvidence ?? row.confirmationEvidence,
        evidenceStatus: input.evidenceStatus ?? row.evidenceStatus,
        evidenceReference: input.evidenceReference ?? row.evidenceReference,
        evidenceChannel: input.evidenceChannel ?? row.evidenceChannel,
        evidenceConfirmedOn: input.evidenceConfirmedOn ?? row.evidenceConfirmedOn,
        confirmingEmployeeId: input.confirmingEmployeeId ?? row.confirmingEmployeeId,
        updatedBy: input.actorUserId,
      },
    });
    await prisma.enterpriseInvestmentAudit.create({
      data: {
        caseId: input.caseId,
        action: "transaction_status_changed",
        actorUserId: input.actorUserId,
        detail: {
          transactionId: row.id,
          fromStatus: row.status,
          status: input.status,
          evidenceStatus: input.evidenceStatus ?? null,
        },
      },
    });
    return updated;
  },

  async addPresentation(input: {
    caseId: string;
    recommendationId?: string;
    outline: unknown;
    storageRef?: string;
    templateVersion?: string;
    actorUserId: string;
  }) {
    const latest = await prisma.enterpriseInvestmentPresentation.findFirst({
      where: { caseId: input.caseId },
      orderBy: { version: "desc" },
    });
    const created = await prisma.enterpriseInvestmentPresentation.create({
      data: {
        caseId: input.caseId,
        recommendationId: input.recommendationId,
        version: (latest?.version ?? 0) + 1,
        outline: input.outline as object,
        approvalStatus: "draft",
        storageRef: input.storageRef,
        templateVersion: input.templateVersion,
        deliveryStatus: "not_sent",
        createdBy: input.actorUserId,
      },
    });
    await prisma.enterpriseInvestmentCase.update({
      where: { id: input.caseId },
      data: { status: "presentation_prepared" },
    });
    await prisma.enterpriseInvestmentAudit.create({
      data: {
        caseId: input.caseId,
        action: "presentation_outline_prepared",
        actorUserId: input.actorUserId,
        detail: { version: created.version, deliveryStatus: "not_sent" },
      },
    });
    return created;
  },

  async findTransaction(input: { organizationId: string; caseId: string; transactionId: string }) {
    return prisma.enterpriseInvestmentTransaction.findFirst({
      where: { id: input.transactionId, caseId: input.caseId, investmentCase: { organizationId: input.organizationId } },
    });
  },

  async recordSuitability(input: {
    caseId: string;
    objective: string;
    horizon: string;
    riskAnswers: Record<string, string>;
    answers: Record<string, string>;
    sourceJourneyVersion: number;
    sourceJourneyHash: string;
    liquidityNeeds: string;
    financialCapacity?: string;
    investmentExperience: string;
    rationale: string;
    authorUserId: string;
  }) {
    const latest = await prisma.enterpriseInvestmentSuitabilityAssessment.findFirst({
      where: { caseId: input.caseId },
      orderBy: { version: "desc" },
    });
    const created = await prisma.enterpriseInvestmentSuitabilityAssessment.create({
      data: {
        caseId: input.caseId,
        version: (latest?.version ?? 0) + 1,
        status: "assessment_pending_policy",
        objective: input.objective,
        horizon: input.horizon,
        riskAnswers: input.riskAnswers,
        answers: input.answers,
        sourceJourneyVersion: input.sourceJourneyVersion,
        sourceJourneyHash: input.sourceJourneyHash,
        liquidityNeeds: input.liquidityNeeds,
        financialCapacity: input.financialCapacity,
        investmentExperience: input.investmentExperience,
        rationale: input.rationale,
        authorUserId: input.authorUserId,
        reviewStatus: "not_reviewed",
      },
    });
    await prisma.enterpriseInvestmentAudit.create({
      data: {
        caseId: input.caseId,
        action: "suitability_recorded",
        actorUserId: input.authorUserId,
        detail: {
          version: created.version,
          status: created.status,
          sourceJourneyVersion: created.sourceJourneyVersion,
        },
      },
    });
    return created;
  },

  async findScheme(organizationId: string, schemeCode: string) {
    return prisma.enterpriseInvestmentScheme.findUnique({
      where: { organizationId_schemeCode: { organizationId, schemeCode } },
    });
  },

  async registerInactiveScheme(input: {
    organizationId: string;
    schemeCode: string;
    schemeName: string;
    amcName?: string | null;
    category?: string | null;
    directOrRegular?: string | null;
    optionType?: string | null;
    isin?: string | null;
    amfiSchemeCode?: string | null;
    effectiveFrom?: Date | null;
    actorUserId: string;
  }) {
    const schemeCode = input.schemeCode.trim();
    const existing = await prisma.enterpriseInvestmentScheme.findUnique({
      where: { organizationId_schemeCode: { organizationId: input.organizationId, schemeCode } },
    });
    if (existing) return existing;
    try {
      const created = await prisma.enterpriseInvestmentScheme.create({
        data: {
          organizationId: input.organizationId,
          schemeCode,
          schemeName: input.schemeName.trim(),
          amcName: input.amcName?.trim() || null,
          category: input.category ?? null,
          directOrRegular: input.directOrRegular ?? null,
          optionType: input.optionType ?? null,
          isin: input.isin ?? null,
          amfiSchemeCode: input.amfiSchemeCode ?? null,
          effectiveFrom: input.effectiveFrom ?? null,
          schemeStatus: "inactive",
          governanceStatus: "draft",
          approvalStatus: "unapproved",
          source: "internal_registration",
          catalogueVersion: 1,
          riskometer: null,
          lastVerifiedAt: null,
          createdBy: input.actorUserId,
        },
      });
      await prisma.enterpriseInvestmentSchemeAudit.create({
        data: {
          organizationId: input.organizationId,
          schemeId: created.id,
          action: "scheme_registered",
          actorUserId: input.actorUserId,
          detail: {
            schemeCode: created.schemeCode,
            catalogueVersion: created.catalogueVersion,
            governanceStatus: created.governanceStatus,
            approvalStatus: created.approvalStatus,
            schemeStatus: created.schemeStatus,
          },
        },
      });
      return created;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new Error("This scheme identifier is already registered in the organisation.");
      }
      throw error;
    }
  },

  async updateDraftSchemeFacts(input: {
    organizationId: string;
    schemeCode: string;
    schemeName: string;
    amcName: string | null;
    category: string | null;
    directOrRegular: string | null;
    optionType: string | null;
    isin: string | null;
    amfiSchemeCode: string | null;
    effectiveFrom: Date | null;
    actorUserId: string;
  }) {
    const existing = await prisma.enterpriseInvestmentScheme.findUnique({
      where: { organizationId_schemeCode: { organizationId: input.organizationId, schemeCode: input.schemeCode } },
    });
    if (!existing) return null;
    if (existing.governanceStatus !== "draft" || existing.approvalStatus !== "unapproved" || existing.schemeStatus !== "inactive") {
      throw new Error("Only an unapproved inactive draft can be changed.");
    }
    try {
      const updated = await prisma.enterpriseInvestmentScheme.update({
        where: { id: existing.id },
        data: {
          schemeName: input.schemeName,
          amcName: input.amcName,
          category: input.category,
          directOrRegular: input.directOrRegular,
          optionType: input.optionType,
          isin: input.isin,
          amfiSchemeCode: input.amfiSchemeCode,
          effectiveFrom: input.effectiveFrom,
          catalogueVersion: existing.catalogueVersion + 1,
        },
      });
      await prisma.enterpriseInvestmentSchemeAudit.create({
        data: {
          organizationId: input.organizationId,
          schemeId: updated.id,
          action: "scheme_facts_updated",
          actorUserId: input.actorUserId,
          detail: {
            catalogueVersion: updated.catalogueVersion,
            previous: {
              schemeName: existing.schemeName,
              directOrRegular: existing.directOrRegular,
              optionType: existing.optionType,
              isin: existing.isin,
              amfiSchemeCode: existing.amfiSchemeCode,
            },
            next: {
              schemeName: updated.schemeName,
              directOrRegular: updated.directOrRegular,
              optionType: updated.optionType,
              isin: updated.isin,
              amfiSchemeCode: updated.amfiSchemeCode,
            },
          },
        },
      });
      return updated;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new Error("This scheme identifier is already registered in the organisation.");
      }
      throw error;
    }
  },

  async requestSchemeReview(input: { organizationId: string; schemeCode: string; actorUserId: string }) {
    const existing = await prisma.enterpriseInvestmentScheme.findUnique({
      where: { organizationId_schemeCode: { organizationId: input.organizationId, schemeCode: input.schemeCode } },
    });
    if (!existing) return null;
    if (existing.governanceStatus !== "draft" || existing.approvalStatus !== "unapproved" || existing.schemeStatus !== "inactive") {
      throw new Error("Only an unapproved inactive draft can be submitted for review.");
    }
    const updated = await prisma.enterpriseInvestmentScheme.update({
      where: { id: existing.id },
      data: { governanceStatus: "pending_review" },
    });
    await prisma.enterpriseInvestmentSchemeAudit.create({
      data: {
        organizationId: input.organizationId,
        schemeId: updated.id,
        action: "scheme_review_requested",
        actorUserId: input.actorUserId,
        detail: {
          governanceStatus: updated.governanceStatus,
          approvalStatus: updated.approvalStatus,
          schemeStatus: updated.schemeStatus,
          catalogueVersion: updated.catalogueVersion,
        },
      },
    });
    return updated;
  },

  async recordSchemeGovernanceDenial(input: {
    organizationId: string;
    schemeCode: string;
    actorUserId: string;
    attempted: "approve" | "reject" | "activate" | "revoke";
  }) {
    const existing = await prisma.enterpriseInvestmentScheme.findUnique({
      where: { organizationId_schemeCode: { organizationId: input.organizationId, schemeCode: input.schemeCode } },
    });
    if (!existing) return null;
    await prisma.enterpriseInvestmentSchemeAudit.create({
      data: {
        organizationId: input.organizationId,
        schemeId: existing.id,
        action: "scheme_governance_denied",
        actorUserId: input.actorUserId,
        detail: { attempted: input.attempted, result: "denied" },
      },
    });
    return existing;
  },

  async findRegisteredSchemeCodes(organizationId: string, schemeCodes: string[]) {
    if (schemeCodes.length === 0) return [];
    const rows = await prisma.enterpriseInvestmentScheme.findMany({
      where: { organizationId, schemeCode: { in: schemeCodes } },
      select: { schemeCode: true },
    });
    return rows.map((row) => row.schemeCode);
  },

  async listRecommendableSchemes(organizationId: string) {
    return prisma.enterpriseInvestmentScheme.findMany({
      where: { organizationId, approvalStatus: "approved", schemeStatus: "active" },
      orderBy: { schemeName: "asc" },
    });
  },

  async findActiveApproverGrant(organizationId: string, userId: string) {
    return this.findActiveCapabilityGrant(organizationId, userId, "investment_recommendation_approver");
  },

  async findActiveSchemeApproverGrant(organizationId: string, userId: string) {
    return this.findActiveCapabilityGrant(organizationId, userId, "investment_scheme_approver");
  },

  async findActiveCapabilityGrant(organizationId: string, userId: string, capability: string) {
    return prisma.enterpriseInvestmentApproverGrant.findFirst({
      where: { organizationId, userId, capability, revokedAt: null },
    });
  },

  async recordGrantAttempt(input: {
    organizationId: string;
    userId: string;
    capability: string;
    action: string;
    actorUserId: string;
    detail?: Record<string, unknown>;
  }) {
    return prisma.enterpriseInvestmentGrantAudit.create({
      data: {
        organizationId: input.organizationId,
        userId: input.userId,
        capability: input.capability,
        action: input.action,
        actorUserId: input.actorUserId,
        detail: input.detail as Prisma.InputJsonValue | undefined,
      },
    });
  },

  async listActiveApproverOrganizations(userId: string) {
    const grants = await prisma.enterpriseInvestmentApproverGrant.findMany({
      where: { userId, capability: "investment_recommendation_approver", revokedAt: null },
      select: { organizationId: true },
    });
    return grants.map((grant) => grant.organizationId);
  },

  async grantApprover(input: { organizationId: string; userId: string; actorUserId: string }) {
    return prisma.enterpriseInvestmentApproverGrant.upsert({
      where: {
        organizationId_userId_capability: {
          organizationId: input.organizationId,
          userId: input.userId,
          capability: "investment_recommendation_approver",
        },
      },
      create: {
        organizationId: input.organizationId,
        userId: input.userId,
        capability: "investment_recommendation_approver",
        grantedBy: input.actorUserId,
      },
      update: { revokedAt: null, revokedBy: null, grantedBy: input.actorUserId, grantedAt: new Date() },
    });
  },

  async revokeApprover(input: { organizationId: string; userId: string; actorUserId: string }) {
    const existing = await prisma.enterpriseInvestmentApproverGrant.findUnique({
      where: {
        organizationId_userId_capability: {
          organizationId: input.organizationId,
          userId: input.userId,
          capability: "investment_recommendation_approver",
        },
      },
    });
    if (!existing || existing.revokedAt) return existing;
    return prisma.enterpriseInvestmentApproverGrant.update({
      where: { id: existing.id },
      data: { revokedAt: new Date(), revokedBy: input.actorUserId },
    });
  },

  async submitRecommendation(input: { caseId: string; recommendationId: string; actorUserId: string }) {
    const recommendation = await prisma.enterpriseInvestmentRecommendation.findFirst({
      where: { id: input.recommendationId, caseId: input.caseId },
    });
    if (!recommendation) return null;
    const updated = await prisma.enterpriseInvestmentRecommendation.update({
      where: { id: recommendation.id },
      data: {
        status: "submitted_for_approval",
        submittedBy: input.actorUserId,
        submittedAt: new Date(),
      },
    });
    await prisma.enterpriseInvestmentAudit.create({
      data: {
        caseId: input.caseId,
        action: "recommendation_submitted",
        actorUserId: input.actorUserId,
        detail: { version: recommendation.version, recommendationId: recommendation.id },
      },
    });
    return updated;
  },

  async decideRecommendation(input: {
    caseId: string;
    recommendationId: string;
    decision: "returned" | "rejected";
    note: string;
    actorUserId: string;
  }) {
    const recommendation = await prisma.enterpriseInvestmentRecommendation.findFirst({
      where: { id: input.recommendationId, caseId: input.caseId },
    });
    if (!recommendation) return null;
    const decidedAt = new Date();
    const updated = await prisma.enterpriseInvestmentRecommendation.update({
      where: { id: recommendation.id },
      data: {
        status: input.decision,
        decisionNote: input.note,
        decidedBy: input.actorUserId,
        decidedAt,
      },
    });
    await prisma.enterpriseInvestmentAudit.create({
      data: {
        caseId: input.caseId,
        action: "recommendation_decision",
        actorUserId: input.actorUserId,
        detail: {
          version: recommendation.version,
          recommendationId: recommendation.id,
          decision: input.decision,
          decidedAt: decidedAt.toISOString(),
        },
      },
    });
    return updated;
  },

  async listSubmittedRecommendations(organizationIds: string[]) {
    if (organizationIds.length === 0) return [];
    return prisma.enterpriseInvestmentRecommendation.findMany({
      where: {
        status: "submitted_for_approval",
        investmentCase: { organizationId: { in: organizationIds } },
      },
      include: {
        investmentCase: { select: { id: true, organizationId: true, caseReference: true, ownerId: true } },
      },
      orderBy: { submittedAt: "asc" },
    });
  },
};
