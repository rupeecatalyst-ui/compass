import { prisma } from "@server/lib/prisma";
import { investmentCaseReference } from "@/lib/enterprise-investments/case-rules";

const caseInclude = {
  recommendations: { include: { lines: true }, orderBy: { version: "desc" as const } },
  transactions: { orderBy: { createdAt: "asc" as const } },
  presentations: { orderBy: { version: "desc" as const } },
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

  async list(organizationId: string, search?: string) {
    return prisma.enterpriseInvestmentCase.findMany({
      where: {
        organizationId,
        ...(search
          ? {
              OR: [
                { caseReference: { contains: search, mode: "insensitive" } },
                { requirementSummary: { contains: search, mode: "insensitive" } },
                { contact: { name: { contains: search, mode: "insensitive" } } },
                { contact: { mobilePrimary: { contains: search } } },
              ],
            }
          : {}),
      },
      include: caseInclude,
      orderBy: { updatedAt: "desc" },
      take: 50,
    });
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
    const count = await prisma.enterpriseInvestmentCase.count({
      where: { organizationId: input.organizationId },
    });
    return prisma.enterpriseInvestmentCase.create({
      data: {
        organizationId: input.organizationId,
        contactId: input.contactId,
        caseReference: investmentCaseReference(count + 1),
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
    lines: Array<{
      schemeReference: string;
      schemeLabel: string;
      allocationAmount: string;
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
        createdBy: input.actorUserId,
        lines: {
          create: input.lines.map((line, index) => ({
            schemeReference: line.schemeReference,
            schemeLabel: line.schemeLabel,
            allocationAmount: line.allocationAmount,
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
        updatedBy: input.actorUserId,
      },
    });
    await prisma.enterpriseInvestmentAudit.create({
      data: {
        caseId: input.caseId,
        action: "transaction_status_changed",
        actorUserId: input.actorUserId,
        detail: { transactionId: row.id, status: input.status },
      },
    });
    return updated;
  },

  async addPresentation(input: {
    caseId: string;
    recommendationId?: string;
    outline: unknown;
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
};
