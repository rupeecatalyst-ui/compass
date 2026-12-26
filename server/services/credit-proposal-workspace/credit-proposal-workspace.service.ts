/**
 * Workstream 5 — Credit Proposal workspace service.
 * Reuses Opportunity snapshot, Deal Engine, EAR, ETE, lender contacts, and inbound email.
 */

import "server-only";

import { randomUUID } from "node:crypto";
import { prisma } from "@server/lib/prisma";
import { resolvePilotOrganizationId } from "@server/repositories/ecm/organization.repository";
import { enterpriseOpportunityService } from "@server/services/enterprise-opportunity";
import { enterpriseDealService } from "@server/services/enterprise-deal/enterprise-deal.service";
import { enterpriseActivityService } from "@server/services/enterprise-activity/enterprise-activity.service";
import { persistEnterpriseTasks } from "@server/services/enterprise-task-engine/ete-durable.store";
import { resolveChanakyaOpportunityTokenBudget } from "@/lib/chanakya-conversation-intelligence/model-port";
import { enterpriseNotificationService } from "@server/services/enterprise-notification/enterprise-notification.service";
import { lenderRegistryService } from "@server/services/lender-registry/lender-registry.service";
import { inboundEmailIngestionService } from "@server/services/enterprise-inbound-email/inbound-email-ingestion.service";
import {
  assertDocumentsInAuthorisedContext,
  resolveDocumentWorkspaceAccess,
} from "@server/services/document-workspace/document-workspace-access.service";
import { analyzeOpportunityDocumentsForProposal } from "@/lib/credit-proposal-workspace/analyze-documents";
import { interpretLenderReply } from "@/lib/credit-proposal-workspace/interpret-lender-reply";
import {
  assertIsolatedCreditIntelligenceRuntime,
  isLiveOpenAiCredentialPresent,
} from "@/lib/credit-proposal-workspace/isolation";
import { resolveCreditIntelligenceMailbox } from "@/lib/credit-proposal-workspace/mailbox";
import { sanitizeUntrustedContent } from "@/lib/credit-proposal-workspace/untrusted-text";
import type { CaseReadAccess } from "@server/services/enterprise-case-visibility/read-access";
import type { ParsedInboundAttachment, ParsedInboundEmail } from "@/types/enterprise-inbound-email";
import type { EteTask } from "@/types/enterprise-task-engine";
import {
  CREDIT_PROPOSAL_WORKSPACE_SNAPSHOT_KEY,
  type CreditProposalDeliveryStatus,
  type CreditProposalFollowUpState,
  type CreditProposalIsolatedOutboxItem,
  type CreditProposalAiTrace,
  type CreditProposalAiUsageState,
  type CreditProposalWorkspaceState,
  type CreditProposalWorkspaceVersion,
} from "@/types/credit-proposal-workspace";

const OVERDUE_AFTER_HOURS = 48;

function fail(message: string, statusCode: number, code = "CREDIT_PROPOSAL_ERROR"): never {
  throw Object.assign(new Error(message), { statusCode, code });
}

function emptyWorkspace(): CreditProposalWorkspaceState {
  return {
    currentVersionId: null,
    versions: [],
    submissions: [],
    declines: [],
    lifecycleRecommendations: [],
  };
}

function readWorkspace(snapshot: unknown): CreditProposalWorkspaceState {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return emptyWorkspace();
  const raw = (snapshot as Record<string, unknown>)[CREDIT_PROPOSAL_WORKSPACE_SNAPSHOT_KEY];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return emptyWorkspace();
  const state = raw as CreditProposalWorkspaceState;
  return {
    currentVersionId: state.currentVersionId ?? null,
    versions: Array.isArray(state.versions) ? state.versions : [],
    submissions: Array.isArray(state.submissions) ? state.submissions : [],
    declines: Array.isArray(state.declines) ? state.declines : [],
    lifecycleRecommendations: Array.isArray(state.lifecycleRecommendations)
      ? state.lifecycleRecommendations
      : [],
    aiUsage: state.aiUsage,
  };
}

function emptyAiUsage(): CreditProposalAiUsageState {
  const budgetTokens = resolveChanakyaOpportunityTokenBudget();
  return {
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    callCount: 0,
    budgetTokens,
    budgetExceeded: false,
  };
}

function applyAiUsage(
  workspace: CreditProposalWorkspaceState,
  trace: CreditProposalAiTrace | null | undefined,
): CreditProposalAiUsageState {
  const current = workspace.aiUsage ?? emptyAiUsage();
  const budgetTokens = resolveChanakyaOpportunityTokenBudget();
  if (!trace || trace.failureClass === "token_budget_exceeded") {
    const next = {
      ...current,
      budgetTokens,
      budgetExceeded: current.totalTokens >= budgetTokens,
    };
    workspace.aiUsage = next;
    return next;
  }
  const next: CreditProposalAiUsageState = {
    promptTokens: current.promptTokens + (trace.promptTokens || 0),
    completionTokens: current.completionTokens + (trace.completionTokens || 0),
    totalTokens: current.totalTokens + (trace.totalTokens || 0),
    callCount: current.callCount + (trace.totalTokens > 0 || !trace.failureClass ? 1 : 0),
    budgetTokens,
    budgetExceeded: current.totalTokens + (trace.totalTokens || 0) >= budgetTokens,
  };
  workspace.aiUsage = next;
  return next;
}

function remainingTokenBudget(workspace: CreditProposalWorkspaceState): number {
  const usage = workspace.aiUsage ?? emptyAiUsage();
  return Math.max(0, resolveChanakyaOpportunityTokenBudget() - usage.totalTokens);
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  if (value && typeof value === "object" && "toNumber" in value) {
    const parsed = Number((value as { toNumber: () => number }).toNumber());
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

async function loadOpportunity(opportunityId: string, readAccess?: CaseReadAccess) {
  const projected = (await enterpriseOpportunityService.getOpportunity(
    opportunityId,
    readAccess,
  )) as Record<string, unknown>;
  const organizationId = await resolvePilotOrganizationId();
  const persisted = await prisma.enterpriseOpportunity.findFirst({
    where: { id: opportunityId, organizationId, isDeleted: false },
    select: {
      snapshot: true,
      opportunityNumber: true,
      lifecycleStatus: true,
      productCode: true,
      productLabel: true,
      requestedAmount: true,
      primaryContactId: true,
      primaryContactName: true,
      relationshipManagerUserId: true,
    },
  });
  if (!persisted) fail("Opportunity not found", 404, "OPPORTUNITY_NOT_FOUND");
  return {
    ...projected,
    snapshot: persisted.snapshot,
    opportunityNumber: persisted.opportunityNumber ?? projected.opportunityNumber ?? null,
    lifecycleStatus: persisted.lifecycleStatus ?? projected.lifecycleStatus ?? null,
    productCode: persisted.productCode ?? projected.productCode ?? null,
    productLabel: persisted.productLabel ?? projected.productLabel ?? null,
    requestedAmount: persisted.requestedAmount ?? projected.requestedAmount ?? null,
    primaryContactId: persisted.primaryContactId ?? projected.primaryContactId ?? null,
    primaryContactName: persisted.primaryContactName ?? projected.primaryContactName ?? null,
    relationshipManagerUserId:
      persisted.relationshipManagerUserId ?? projected.relationshipManagerUserId ?? null,
  };
}

async function saveWorkspace(
  opportunityId: string,
  actorUserId: string,
  workspace: CreditProposalWorkspaceState,
) {
  await enterpriseOpportunityService.updateOpportunity(
    opportunityId,
    { snapshot: { [CREDIT_PROPOSAL_WORKSPACE_SNAPSHOT_KEY]: workspace } },
    actorUserId,
  );
}

async function emitEar(input: {
  actorUserId: string;
  opportunityId: string;
  dealId?: string | null;
  title: string;
  summary: string;
  sourceEventId: string;
  eventKind?: "chanakya" | "communications";
  sourceSystem?: string;
  payload?: Record<string, unknown>;
}) {
  await enterpriseActivityService.emitBestEffort({
    eventKind: input.eventKind ?? "chanakya",
    sourceSystem: input.sourceSystem ?? "chanakya",
    sourceEventId: input.sourceEventId,
    title: input.title,
    summary: input.summary,
    opportunityId: input.opportunityId,
    dealId: input.dealId ?? undefined,
    actorUserId: input.actorUserId,
    payload: input.payload ?? null,
  });
}

function currentVersion(workspace: CreditProposalWorkspaceState): CreditProposalWorkspaceVersion | null {
  return workspace.versions.find((row) => row.id === workspace.currentVersionId) ?? null;
}

function authorisedEmails(contacts: Array<{ email?: string | null; enabled?: boolean }>): Set<string> {
  return new Set(
    contacts
      .filter((row) => row.enabled !== false && row.email)
      .map((row) => normalizeEmail(String(row.email))),
  );
}

function successfulDelivery(item: CreditProposalIsolatedOutboxItem): boolean {
  return item.deliveryStatus !== "failed" && item.deliveryStatus !== "ambiguous" && Boolean(item.dealId);
}

function computeFollowUp(workspace: CreditProposalWorkspaceState): CreditProposalFollowUpState {
  const lastSubmission = workspace.submissions.filter(successfulDelivery).at(-1) ?? null;
  const lastSubmissionAt = lastSubmission?.createdAt ?? null;
  const hasReply = workspace.lifecycleRecommendations.some((row) => Boolean(row.inboundEmailId));
  const ageMs = lastSubmissionAt ? Date.now() - new Date(lastSubmissionAt).getTime() : 0;
  return {
    awaitingLenderResponse: Boolean(lastSubmission) && !hasReply,
    overdue: Boolean(lastSubmission) && !hasReply && ageMs >= OVERDUE_AFTER_HOURS * 60 * 60 * 1000,
    overdueAfterHours: OVERDUE_AFTER_HOURS,
    lastSubmissionAt,
    lastReplyAt: hasReply ? lastSubmissionAt : null,
  };
}

async function createOrReuseLenderDeal(input: {
  organizationId: string;
  opportunityId: string;
  lenderId: string;
  actorUserId: string;
  opp: Record<string, unknown>;
}): Promise<{ dealId: string; dealNumber: string | null; createdDeal: boolean }> {
  const existingDeals = await prisma.enterpriseDeal.findMany({
    where: {
      organizationId: input.organizationId,
      opportunityId: input.opportunityId,
      lenderId: input.lenderId,
      isDeleted: false,
    },
    select: { id: true, dealNumber: true },
  });
  if (existingDeals[0]?.id) {
    return {
      dealId: existingDeals[0].id,
      dealNumber: existingDeals[0].dealNumber ?? null,
      createdDeal: false,
    };
  }
  try {
    const created = (await enterpriseDealService.createDeal(
      {
        opportunityId: input.opportunityId,
        lenderId: input.lenderId,
        productFamily: "lending",
        grossStage: "identified",
        productCode: (input.opp.productCode as string | null) ?? null,
        productLabel: (input.opp.productLabel as string | null) ?? null,
        requestedAmount: asNumber(input.opp.requestedAmount),
        primaryContactId: (input.opp.primaryContactId as string | null) ?? null,
        primaryContactName: (input.opp.primaryContactName as string | null) ?? null,
      },
      input.actorUserId,
    )) as { id?: string; dealNumber?: string };
    const dealId = String(created.id || "");
    if (!dealId) fail("Deal Engine could not create the linked Deal.", 400, "DEAL_CREATE_FAILED");
    return {
      dealId,
      dealNumber: created.dealNumber ? String(created.dealNumber) : null,
      createdDeal: true,
    };
  } catch (err) {
    const reused = await prisma.enterpriseDeal.findFirst({
      where: {
        organizationId: input.organizationId,
        opportunityId: input.opportunityId,
        lenderId: input.lenderId,
        isDeleted: false,
      },
      select: { id: true, dealNumber: true },
    });
    if (!reused) {
      fail(
        err instanceof Error ? err.message : "Deal Engine could not create the linked Deal.",
        400,
        "DEAL_CREATE_FAILED",
      );
    }
    return { dealId: reused.id, dealNumber: reused.dealNumber, createdDeal: false };
  }
}

export const creditProposalWorkspaceService = {
  liveAiStatus() {
    return {
      credentialPresent: isLiveOpenAiCredentialPresent(),
      liveAiCertified: false,
      analysisDefault: isLiveOpenAiCredentialPresent()
        ? "live_openai_available"
        : "isolated_document_read",
    };
  },

  async getWorkspace(opportunityId: string, readAccess?: CaseReadAccess) {
    const opp = await loadOpportunity(opportunityId, readAccess);
    return {
      opportunityId,
      opportunityNumber: opp.opportunityNumber ?? null,
      lifecycleStatus: opp.lifecycleStatus ?? null,
      liveAi: this.liveAiStatus(),
      intelligenceMailbox: resolveCreditIntelligenceMailbox(),
      liveMailboxAccessed: false,
      liveEmailSent: false,
      workspace: {
        ...readWorkspace(opp.snapshot),
        followUp: computeFollowUp(readWorkspace(opp.snapshot)),
      },
    };
  },

  async analyze(input: {
    opportunityId: string;
    actorUserId: string;
    rmNote?: string | null;
    lenderName?: string | null;
    stated?: Record<string, unknown> | null;
    readAccess?: CaseReadAccess;
  }) {
    assertIsolatedCreditIntelligenceRuntime();
    await loadOpportunity(input.opportunityId, input.readAccess);
    const prior = await loadOpportunity(input.opportunityId, input.readAccess);
    const priorWorkspace = readWorkspace(prior.snapshot);
    const analysis = await analyzeOpportunityDocumentsForProposal({
      opportunityId: input.opportunityId,
      rmNote: input.rmNote,
      lenderName: input.lenderName,
      stated: input.stated ?? undefined,
      remainingTokenBudget: remainingTokenBudget(priorWorkspace),
    });
    const opp = await loadOpportunity(input.opportunityId, input.readAccess);
    const workspace = readWorkspace(opp.snapshot);
    const versionNumber = workspace.versions.length + 1;
    const version: CreditProposalWorkspaceVersion = {
      id: analysis.draft.draftId,
      versionNumber,
      status: "draft",
      analysisMode: analysis.analysisMode,
      liveAiCertified: analysis.liveAiCertified,
      draft: {
        ...analysis.draft,
        readOnly: true,
      },
      intelligence: analysis.intelligence,
      sourceDocuments: analysis.sourceDocuments,
      recommendationSummary: analysis.recommendationSummary,
      editedFullText: analysis.draft.fullText,
      createdAt: new Date().toISOString(),
      createdByUserId: input.actorUserId,
      approvedAt: null,
      approvedByUserId: null,
      aiTrace: analysis.aiTrace,
    };
    workspace.versions = workspace.versions.map((row) =>
      row.status === "draft" ? { ...row, status: "superseded" } : row,
    );
    workspace.versions.push(version);
    workspace.currentVersionId = version.id;
    const usage = applyAiUsage(workspace, analysis.aiTrace);
    await saveWorkspace(input.opportunityId, input.actorUserId, workspace);
    await emitEar({
      actorUserId: input.actorUserId,
      opportunityId: input.opportunityId,
      title: "Credit proposal analysed",
      summary: `Version ${versionNumber} saved from authorised uploaded documents. Analysis mode: ${version.analysisMode}. Tokens ${analysis.aiTrace?.totalTokens ?? 0}. Failure ${analysis.aiTrace?.failureClass ?? "none"}.`,
      sourceEventId: `credit-proposal-analyze:${input.opportunityId}:${version.id}`,
      payload: {
        analysisMode: version.analysisMode,
        promptTokens: analysis.aiTrace?.promptTokens ?? 0,
        completionTokens: analysis.aiTrace?.completionTokens ?? 0,
        totalTokens: analysis.aiTrace?.totalTokens ?? 0,
        failureClass: analysis.aiTrace?.failureClass ?? null,
        latencyMs: analysis.aiTrace?.latencyMs ?? 0,
        budgetExceeded: usage.budgetExceeded,
      },
    });
    return { workspace, version, liveAi: this.liveAiStatus() };
  },

  async saveEdit(input: {
    opportunityId: string;
    actorUserId: string;
    versionId: string;
    editedFullText: string;
    readAccess?: CaseReadAccess;
  }) {
    const opp = await loadOpportunity(input.opportunityId, input.readAccess);
    const workspace = readWorkspace(opp.snapshot);
    const version = workspace.versions.find((row) => row.id === input.versionId);
    if (!version) fail("Proposal version not found", 404, "PROPOSAL_VERSION_NOT_FOUND");
    if (version.status === "approved") {
      fail("Approved proposals cannot be edited. Re-analyse to create a new version.", 409, "PROPOSAL_APPROVED");
    }
    version.editedFullText = sanitizeUntrustedContent(input.editedFullText, 40000);
    version.status = "draft";
    workspace.currentVersionId = version.id;
    await saveWorkspace(input.opportunityId, input.actorUserId, workspace);
    return { workspace, version };
  },

  async approve(input: {
    opportunityId: string;
    actorUserId: string;
    versionId: string;
    readAccess?: CaseReadAccess;
  }) {
    const opp = await loadOpportunity(input.opportunityId, input.readAccess);
    const workspace = readWorkspace(opp.snapshot);
    const version = workspace.versions.find((row) => row.id === input.versionId);
    if (!version) fail("Proposal version not found", 404, "PROPOSAL_VERSION_NOT_FOUND");
    version.status = "approved";
    version.approvedAt = new Date().toISOString();
    version.approvedByUserId = input.actorUserId;
    workspace.currentVersionId = version.id;
    await saveWorkspace(input.opportunityId, input.actorUserId, workspace);
    await emitEar({
      actorUserId: input.actorUserId,
      opportunityId: input.opportunityId,
      title: "Credit proposal approved",
      summary: `Version ${version.versionNumber} approved for lender submission.`,
      sourceEventId: `credit-proposal-approve:${input.opportunityId}:${version.id}`,
    });
    return { workspace, version };
  },

  async listLenderRecipients(lenderId: string) {
    return lenderRegistryService.listContacts(lenderId);
  },

  async submitToLender(input: {
    opportunityId: string;
    actorUserId: string;
    lenderId: string;
    lenderName: string;
    to: string[];
    cc?: string[];
    bcc?: string[];
    subject: string;
    textBody: string;
    attachmentDocumentIds?: string[];
    confirmed: boolean;
    externalRecord?: boolean;
    isolatedDeliveryOutcome?: CreditProposalDeliveryStatus;
    isolatedAgeHours?: number;
    readAccess?: CaseReadAccess;
  }) {
    assertIsolatedCreditIntelligenceRuntime();
    if (!input.confirmed) {
      fail("Employee confirmation is required before lender submission.", 400, "CONFIRMATION_REQUIRED");
    }
    const authorised = await resolveDocumentWorkspaceAccess({
      userId: input.actorUserId,
      capability: "share",
      opportunityId: input.opportunityId,
    });
    const attachmentDocumentIds = input.attachmentDocumentIds ?? [];
    if (attachmentDocumentIds.length) {
      await assertDocumentsInAuthorisedContext({
        context: authorised,
        documentIds: attachmentDocumentIds,
      });
    }

    const contacts = (await lenderRegistryService.listContacts(input.lenderId)) as Array<{
      email?: string | null;
      enabled?: boolean;
    }>;
    const allowed = authorisedEmails(contacts);
    const to = input.to.map(normalizeEmail).filter(Boolean);
    const intelligenceMailbox = resolveCreditIntelligenceMailbox();
    if (!to.length) fail("Select at least one authorised lender Contact Registry recipient.", 400, "RECIPIENT_REQUIRED");
    for (const address of [...to, ...(input.cc ?? []).map(normalizeEmail), ...(input.bcc ?? []).map(normalizeEmail)]) {
      if (address === intelligenceMailbox) continue;
      if (!allowed.has(address)) {
        fail("Recipient is not an authorised lender Contact Registry address.", 403, "RECIPIENT_NOT_AUTHORISED");
      }
    }

    const opp = await loadOpportunity(input.opportunityId, input.readAccess);
    const workspace = readWorkspace(opp.snapshot);
    const version = currentVersion(workspace);
    if (!version || version.status !== "approved") {
      fail("An authorised employee must approve the proposal before submission.", 409, "APPROVAL_REQUIRED");
    }
    if (version.intelligence?.internalAssessment?.readyForLenderSubmission === false) {
      fail(
        "This proposal is not ready for lender submission until the internal CHANAKYA assessment is resolved.",
        409,
        "PROPOSAL_NOT_READY_FOR_LENDER",
      );
    }

    const kind = input.externalRecord ? ("external_record" as const) : ("lender_submission" as const);
    const idempotencyKey = `${input.opportunityId}:${input.lenderId}:${version.id}:${kind}`;
    const existingSuccess = [...workspace.submissions]
      .reverse()
      .find((row) => row.idempotencyKey === idempotencyKey && successfulDelivery(row));
    if (existingSuccess) {
      return {
        workspace: { ...workspace, followUp: computeFollowUp(workspace) },
        submission: { ...existingSuccess, reusedExisting: true, createdDeal: false },
        liveEmailSent: false,
        idempotentReplay: true,
      };
    }
    const ambiguous = workspace.submissions.find(
      (row) => row.idempotencyKey === idempotencyKey && row.deliveryStatus === "ambiguous",
    );
    if (ambiguous) {
      fail(
        "Delivery outcome is ambiguous. Reconcile the previous submission before retrying.",
        409,
        "DELIVERY_AMBIGUOUS",
      );
    }

    const deliveryStatus: CreditProposalDeliveryStatus = input.externalRecord
      ? "delivered"
      : input.isolatedDeliveryOutcome === "failed" || input.isolatedDeliveryOutcome === "ambiguous"
        ? input.isolatedDeliveryOutcome
        : "delivered";

    const outboundMessageId =
      deliveryStatus === "delivered"
        ? `<c1.credit-intel.${randomUUID().replace(/-/g, "")}@rupeecatalyst.com>`
        : null;
    const cc = [...new Set([...(input.cc ?? []).map(normalizeEmail), intelligenceMailbox])];
    const createdAt =
      typeof input.isolatedAgeHours === "number" && Number.isFinite(input.isolatedAgeHours)
        ? new Date(Date.now() - input.isolatedAgeHours * 60 * 60 * 1000).toISOString()
        : new Date().toISOString();

    let dealId: string | null = null;
    let dealNumber: string | null = null;
    let createdDeal = false;
    const organizationId = await resolvePilotOrganizationId();
    if (deliveryStatus === "delivered") {
      const deal = await createOrReuseLenderDeal({
        organizationId,
        opportunityId: input.opportunityId,
        lenderId: input.lenderId,
        actorUserId: input.actorUserId,
        opp,
      });
      dealId = deal.dealId;
      dealNumber = deal.dealNumber;
      createdDeal = deal.createdDeal;
    }

    const item: CreditProposalIsolatedOutboxItem = {
      id: `sub_${randomUUID().replace(/-/g, "").slice(0, 16)}`,
      kind,
      lenderId: input.lenderId,
      lenderName: input.lenderName,
      to,
      cc,
      bcc: (input.bcc ?? []).map(normalizeEmail),
      subject: sanitizeUntrustedContent(input.subject, 300),
      textBody: sanitizeUntrustedContent(input.textBody, 20000),
      attachmentDocumentIds,
      dealId,
      dealNumber,
      createdDeal,
      outboundMessageId,
      createdAt,
      createdByUserId: input.actorUserId,
      versionId: version.id,
      versionNumber: version.versionNumber,
      deliveryStatus,
      idempotencyKey,
    };
    workspace.submissions.push(item);
    await saveWorkspace(input.opportunityId, input.actorUserId, workspace);
    await emitEar({
      actorUserId: input.actorUserId,
      opportunityId: input.opportunityId,
      dealId,
      eventKind: "communications",
      sourceSystem: "operational_email",
      title:
        deliveryStatus === "delivered"
          ? input.externalRecord
            ? "External lender proposal recorded"
            : "Lender proposal submitted (isolated)"
          : `Lender proposal ${deliveryStatus} (isolated)`,
      summary: `${item.kind} to ${input.lenderName}. Isolated transport only. Delivery ${deliveryStatus}. Deal ${
        dealId ? (createdDeal ? "created" : "reused") : "not created"
      }. Version ${version.versionNumber}.`,
      sourceEventId: `credit-proposal-submit:${input.opportunityId}:${item.id}`,
      payload: {
        messageId: outboundMessageId,
        isolatedTransport: true,
        liveEmailSent: false,
        mailboxCc: intelligenceMailbox,
        versionId: version.id,
        versionNumber: version.versionNumber,
        deliveryStatus,
      },
    });
    if (deliveryStatus !== "delivered") {
      fail(
        deliveryStatus === "failed"
          ? "Lender submission failed. No Deal was created."
          : "Lender submission delivery is ambiguous. Reconcile before retrying.",
        deliveryStatus === "failed" ? 502 : 409,
        deliveryStatus === "failed" ? "DELIVERY_FAILED" : "DELIVERY_AMBIGUOUS",
      );
    }
    return {
      workspace: { ...workspace, followUp: computeFollowUp(workspace) },
      submission: item,
      liveEmailSent: false,
      idempotentReplay: false,
    };
  },

  async reconcileDelivery(input: {
    opportunityId: string;
    actorUserId: string;
    submissionId: string;
    outcome: "delivered" | "failed";
    readAccess?: CaseReadAccess;
  }) {
    assertIsolatedCreditIntelligenceRuntime();
    const opp = await loadOpportunity(input.opportunityId, input.readAccess);
    const workspace = readWorkspace(opp.snapshot);
    const item = workspace.submissions.find((row) => row.id === input.submissionId);
    if (!item) fail("Submission not found", 404, "SUBMISSION_NOT_FOUND");
    if (item.deliveryStatus !== "ambiguous") {
      fail("Only an ambiguous delivery can be reconciled.", 409, "RECONCILE_NOT_REQUIRED");
    }
    if (input.outcome === "failed") {
      item.deliveryStatus = "failed";
      item.dealId = null;
      item.dealNumber = null;
      item.createdDeal = false;
      await saveWorkspace(input.opportunityId, input.actorUserId, workspace);
      return { workspace: { ...workspace, followUp: computeFollowUp(workspace) }, submission: item };
    }
    const organizationId = await resolvePilotOrganizationId();
    const deal = await createOrReuseLenderDeal({
      organizationId,
      opportunityId: input.opportunityId,
      lenderId: item.lenderId,
      actorUserId: input.actorUserId,
      opp,
    });
    item.deliveryStatus = "delivered";
    item.dealId = deal.dealId;
    item.dealNumber = deal.dealNumber;
    item.createdDeal = deal.createdDeal;
    item.outboundMessageId =
      item.outboundMessageId || `<c1.credit-intel.${randomUUID().replace(/-/g, "")}@rupeecatalyst.com>`;
    await saveWorkspace(input.opportunityId, input.actorUserId, workspace);
    await emitEar({
      actorUserId: input.actorUserId,
      opportunityId: input.opportunityId,
      dealId: item.dealId,
      eventKind: "communications",
      sourceSystem: "operational_email",
      title: "Ambiguous lender delivery reconciled",
      summary: `Delivery confirmed for ${item.lenderName}. Deal ${deal.createdDeal ? "created" : "reused"}.`,
      sourceEventId: `credit-proposal-reconcile:${input.opportunityId}:${item.id}`,
      payload: {
        messageId: item.outboundMessageId,
        isolatedTransport: true,
        liveEmailSent: false,
      },
    });
    return {
      workspace: { ...workspace, followUp: computeFollowUp(workspace) },
      submission: item,
      liveEmailSent: false,
    };
  },

  async recordDecline(input: {
    opportunityId: string;
    actorUserId: string;
    lenderId: string;
    lenderName: string;
    reason: string;
    dealId?: string | null;
    readAccess?: CaseReadAccess;
  }) {
    const opp = await loadOpportunity(input.opportunityId, input.readAccess);
    const workspace = readWorkspace(opp.snapshot);
    const decline = {
      id: `dec_${randomUUID().replace(/-/g, "").slice(0, 16)}`,
      dealId: input.dealId ?? null,
      lenderId: input.lenderId,
      lenderName: input.lenderName,
      reason: sanitizeUntrustedContent(input.reason, 2000),
      recordedAt: new Date().toISOString(),
      recordedByUserId: input.actorUserId,
      opportunityClosed: false as const,
    };
    workspace.declines.push(decline);
    await saveWorkspace(input.opportunityId, input.actorUserId, workspace);
    await emitEar({
      actorUserId: input.actorUserId,
      opportunityId: input.opportunityId,
      dealId: input.dealId,
      title: "Lender decline recorded",
      summary: `${input.lenderName}: ${decline.reason}. Parent Opportunity was not closed.`,
      sourceEventId: `credit-proposal-decline:${input.opportunityId}:${decline.id}`,
    });
    const after = await loadOpportunity(input.opportunityId, input.readAccess);
    const closed = ["closed", "lost", "cancelled"].includes(String(after.lifecycleStatus || "").toLowerCase());
    return {
      workspace,
      decline,
      opportunityLifecycleStatus: after.lifecycleStatus ?? null,
      opportunityClosed: closed,
    };
  },

  async ingestIsolatedInbound(input: {
    actorUserId: string;
    messageId: string;
    fromEmail: string;
    fromName?: string | null;
    subject: string;
    textBody: string;
    inReplyTo?: string | null;
    toEmails?: string[];
    attachments?: Array<{ filename?: string; mimeType?: string; contentBase64?: string | null }>;
  }) {
    assertIsolatedCreditIntelligenceRuntime();
    const intelligenceMailbox = resolveCreditIntelligenceMailbox();
    const attachments: ParsedInboundAttachment[] = [];
    const missingAttachments: string[] = [];
    for (const attachment of input.attachments ?? []) {
      const filename = String(attachment.filename || "").trim();
      if (!filename) continue;
      const contentBase64 = String(attachment.contentBase64 || "").trim();
      if (!contentBase64) {
        missingAttachments.push(filename);
        continue;
      }
      const content = Buffer.from(contentBase64, "base64");
      attachments.push({
        filename,
        mimeType: String(attachment.mimeType || "application/octet-stream"),
        sizeBytes: content.length,
        content,
        contentHash: content.toString("base64").slice(0, 32),
      });
    }
    const email: ParsedInboundEmail = {
      messageId: input.messageId,
      inReplyTo: input.inReplyTo ?? null,
      referencesHeader: input.inReplyTo ?? null,
      fromEmail: input.fromEmail,
      fromName: input.fromName ?? null,
      toEmails: input.toEmails ?? [intelligenceMailbox],
      ccEmails: [intelligenceMailbox],
      replyToEmail: null,
      subject: input.subject,
      textBody: sanitizeUntrustedContent(input.textBody, 20000),
      receivedAt: new Date(),
      imapUid: null,
      attachments,
    };
    const ingested = await inboundEmailIngestionService.ingestSyntheticEmail(email);
    const organizationId = await resolvePilotOrganizationId();
    const ledger = await prisma.enterpriseInboundEmailMessage.findFirst({
      where: { organizationId, messageId: input.messageId },
    });

    let interpretation = null;
    let taskId: string | null = null;
    let notificationQueued = false;
    if (ledger?.opportunityId && ingested.status !== "duplicate_skipped") {
      const alreadyProcessed = readWorkspace((await loadOpportunity(ledger.opportunityId)).snapshot)
        .lifecycleRecommendations.some((row) => row.inboundEmailId === ledger.id);
      if (!alreadyProcessed) {
        const priorOpp = await loadOpportunity(ledger.opportunityId);
        const priorWorkspace = readWorkspace(priorOpp.snapshot);
        interpretation = await interpretLenderReply({
          subject: input.subject,
          textBody: input.textBody,
          attachmentNames: [
            ...(input.attachments ?? []).map((row) => String(row.filename || "")).filter(Boolean),
          ],
          remainingTokenBudget: remainingTokenBudget(priorWorkspace),
        });
        const opp = await loadOpportunity(ledger.opportunityId);
        const workspace = readWorkspace(opp.snapshot);
        const recommendation = {
          id: `rec_${randomUUID().replace(/-/g, "").slice(0, 16)}`,
          inboundEmailId: ledger.id,
          dealId: ledger.dealId,
          summary: interpretation.summary,
          recommendedAction: interpretation.recommendedAction,
          material: interpretation.material,
          confirmedAt: null,
          confirmedByUserId: null,
          suggestedFollowUpSubject: interpretation.suggestedFollowUpSubject,
          suggestedFollowUpBody: interpretation.suggestedFollowUpBody,
          usedLiveOpenAi: interpretation.usedLiveOpenAi,
          intent: interpretation.intent,
          aiTrace: interpretation.aiTrace ?? null,
        };
        workspace.lifecycleRecommendations.push(recommendation);
        applyAiUsage(workspace, interpretation.aiTrace);
        await saveWorkspace(ledger.opportunityId, input.actorUserId, workspace);

        const assigneeRef = String(opp.relationshipManagerUserId || input.actorUserId);
        const now = new Date().toISOString();
        const dueOn = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
        const task: EteTask = {
          id: `ete_${randomUUID().replace(/-/g, "").slice(0, 16)}`,
          taskType: "opportunity",
          assigneeRef,
          opportunityRef: ledger.opportunityId,
          predefinedDescription: "Follow-up Lender",
          description: interpretation.recommendedAction,
          coOwnerRefs: [],
          escalated: interpretation.material,
          colourStatus: interpretation.material ? "orange" : "blue",
          enabled: true,
          createdBy: input.actorUserId,
          createdOn: now,
          modifiedBy: input.actorUserId,
          modifiedOn: now,
          title: interpretation.outstandingDocuments.length
            ? "Collect lender-requested documents"
            : "Review lender reply",
          workType: "Lender Call",
          status: "open",
          dueOn,
          entityKind: ledger.dealId ? "EnterpriseDeal" : "Opportunity",
          entityId: ledger.dealId || ledger.opportunityId,
          dealId: ledger.dealId ?? undefined,
          autoRuleId: `credit-intel-reply:${input.messageId}`,
          systemGenerated: true,
        };
        const saved = await persistEnterpriseTasks({
          organizationId,
          tasks: [task],
          businessEvent: "lender_reply_received",
        });
        taskId = saved[0]?.id ?? task.id;
        await enterpriseNotificationService.fanOutBestEffort({
          organizationId,
          eventType: "CUSTOMER_EMAIL_RECEIVED",
          sourceEventId: `credit-proposal-reply:${input.messageId}`,
          sourceSystem: "chanakya",
          title: "Lender reply received",
          body: interpretation.summary,
          description: interpretation.recommendedAction,
          opportunityId: ledger.opportunityId,
          dealId: ledger.dealId,
          href: `/credit-workbench?opportunityId=${encodeURIComponent(ledger.opportunityId)}`,
          explicitRecipientUserIds: [assigneeRef],
          occurredAt: now,
        });
        notificationQueued = true;
        if (interpretation.material) {
          await enterpriseNotificationService.fanOutBestEffort({
            organizationId,
            eventType: "IMPORTANT_WORKFLOW_ACTION",
            sourceEventId: `credit-proposal-escalation:${input.messageId}`,
            sourceSystem: "chanakya",
            title: "Material lender exception",
            body: interpretation.summary,
            opportunityId: ledger.opportunityId,
            dealId: ledger.dealId,
            href: `/credit-workbench?opportunityId=${encodeURIComponent(ledger.opportunityId)}`,
            explicitRecipientUserIds: [assigneeRef],
            occurredAt: now,
          });
        }
        await emitEar({
          actorUserId: input.actorUserId,
          opportunityId: ledger.opportunityId,
          dealId: ledger.dealId,
          title: "Lender reply interpreted",
          summary: interpretation.summary,
          sourceEventId: `credit-proposal-reply:${input.messageId}`,
          payload: {
            usedLiveOpenAi: interpretation.usedLiveOpenAi,
            intent: interpretation.intent,
            totalTokens: interpretation.aiTrace?.totalTokens ?? 0,
            failureClass: interpretation.aiTrace?.failureClass ?? null,
          },
        });
      }
    }

    return {
      ingested,
      matchStatus: ledger?.matchStatus ?? ingested.status,
      opportunityId: ledger?.opportunityId ?? null,
      dealId: ledger?.dealId ?? null,
      interpretation,
      taskId,
      notificationQueued,
      missingAttachments,
      quarantined: ["unmatched", "needs_review"].includes(String(ledger?.matchStatus || ingested.status)),
      liveMailboxAccessed: false,
    };
  },

  async confirmLifecycleRecommendation(input: {
    opportunityId: string;
    actorUserId: string;
    recommendationId: string;
    readAccess?: CaseReadAccess;
  }) {
    const opp = await loadOpportunity(input.opportunityId, input.readAccess);
    const workspace = readWorkspace(opp.snapshot);
    const recommendation = workspace.lifecycleRecommendations.find(
      (row) => row.id === input.recommendationId,
    );
    if (!recommendation) fail("Recommendation not found", 404, "RECOMMENDATION_NOT_FOUND");
    recommendation.confirmedAt = new Date().toISOString();
    recommendation.confirmedByUserId = input.actorUserId;
    await saveWorkspace(input.opportunityId, input.actorUserId, workspace);
    const after = await loadOpportunity(input.opportunityId, input.readAccess);
    return {
      workspace,
      recommendation,
      opportunityLifecycleStatus: after.lifecycleStatus ?? null,
      opportunityClosed: false,
    };
  },
};
