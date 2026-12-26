/**
 * CO-C1-COMMUNICATION-002 — Universal inbound email ingestion orchestrator.
 */
import "server-only";

import { createHash } from "node:crypto";
import { ROUTES } from "@/constants/routes";
import { createUnclassifiedDocumentTypeRef } from "@/constants/document-intake";
import {
  INBOUND_EMAIL_SOURCE_SYSTEM,
} from "@/constants/enterprise-inbound-email";
import { matchInboundEmailTransaction } from "@/lib/enterprise-inbound-email/transaction-matcher";
import type { ParsedInboundEmail } from "@/types/enterprise-inbound-email";
import { enterpriseActivityService } from "@server/services/enterprise-activity/enterprise-activity.service";
import { buildInboundMatchContext } from "@server/services/enterprise-inbound-email/inbound-match-context.service";
import {
  fetchUnreadInboundEmails,
  INBOUND_EMAIL_POLL_MESSAGE_LIMIT,
} from "@server/services/enterprise-inbound-email/imap-mailbox.service";
import { inboundEmailServerConfigService } from "@server/services/enterprise-inbound-email/inbound-email-server-config.service";
import { enterpriseNotificationService } from "@server/services/enterprise-notification/enterprise-notification.service";
import { enterpriseTransactionDocumentService } from "@server/services/enterprise-transaction-documents/enterprise-transaction-document.service";
import { validateDocumentWorkspaceUpload } from "@/lib/document-workspace/file-security";
import { classifyInboundAttachment } from "@/lib/document-workspace/inbound-classification";
import { DOCUMENT_WORKSPACE_STATUS_QUARANTINED } from "@/constants/document-workspace-lifecycle";
import { DOCUMENT_WORKSPACE_AUDIT_ACTIONS } from "@/constants/document-workspace-audit";
import { DOCUMENT_WORKSPACE_AUDIT_ACTOR_SYSTEM } from "@/constants/document-workspace-audit";
import { appendDocumentWorkspaceAuditBestEffort } from "@server/services/document-workspace/document-workspace-audit.service";
import { enterpriseInboundEmailRepository } from "@server/repositories/enterprise-inbound-email/enterprise-inbound-email.repository";
import { prisma } from "@server/lib/prisma";

function buildActivityDialogueHref(args: {
  inboundEmailId: string;
  opportunityId?: string | null;
  dealId?: string | null;
}): string {
  const params = new URLSearchParams();
  params.set("inboundEmailId", args.inboundEmailId);
  if (args.opportunityId) params.set("opportunityId", args.opportunityId);
  if (args.dealId) params.set("dealId", args.dealId);
  return `${ROUTES.ACTIVITY}?${params.toString()}`;
}

async function stampInboundDocumentClassification(args: {
  organizationId: string;
  documentId: string;
  inboundEmailId: string;
  inboundAttachmentId?: string | null;
  matchReason: string;
  opportunityId: string;
  dealId: string | null;
  contactId: string | null;
  filename: string;
  mimeType: string;
  fileSecurityRejected?: boolean;
  duplicateOfDocumentId?: string | null;
}): Promise<void> {
  const snapshot = classifyInboundAttachment({
    matchReason: args.matchReason,
    opportunityId: args.opportunityId,
    dealId: args.dealId,
    contactId: args.contactId,
    filename: args.filename,
    mimeType: args.mimeType,
    fileSecurityRejected: args.fileSecurityRejected,
    duplicateOfDocumentId: args.duplicateOfDocumentId,
  });
  await prisma.enterpriseTransactionDocument.update({
    where: { id: args.documentId },
    data: {
      inboundEmailId: args.inboundEmailId,
      inboundAttachmentId: args.inboundAttachmentId ?? undefined,
      inboundClassificationJson: { ...snapshot },
    },
  });
  await appendDocumentWorkspaceAuditBestEffort({
    organizationId: args.organizationId,
    actorType: DOCUMENT_WORKSPACE_AUDIT_ACTOR_SYSTEM,
    action: DOCUMENT_WORKSPACE_AUDIT_ACTIONS.INBOUND_ATTACHMENT_DETECTED,
    documentId: args.documentId,
    opportunityId: args.opportunityId,
    dealId: args.dealId,
    sourceChannel: "inbound_email",
    metadata: { evidenceCount: snapshot.evidenceCodes.length, outcome: snapshot.outcome },
  });
  await appendDocumentWorkspaceAuditBestEffort({
    organizationId: args.organizationId,
    actorType: DOCUMENT_WORKSPACE_AUDIT_ACTOR_SYSTEM,
    action: DOCUMENT_WORKSPACE_AUDIT_ACTIONS.INBOUND_CLASSIFICATION_SUGGESTED,
    documentId: args.documentId,
    opportunityId: args.opportunityId,
    dealId: args.dealId,
    sourceChannel: "inbound_email",
    metadata: { outcome: snapshot.outcome, method: snapshot.method, confidenceBand: snapshot.confidenceBand },
  });
}

function inboundEarSourceEventId(messageId: string): string {
  return messageId.replace(/^<|>$/g, "");
}

/**
 * EAR dual-write for every ingested inbound message (matched or not).
 * Idempotent on (org, inbound_email, sourceEventId) — processMatchedInbound upserts the same key.
 */
async function emitInboundEarEvent(args: {
  email: ParsedInboundEmail;
  ledgerId: string;
  matchStatus: string;
  matchReason: string | null;
  senderRole: string | null;
  opportunityId: string | null;
  dealId: string | null;
  contactId: string | null;
}): Promise<string> {
  const earSourceEventId = inboundEarSourceEventId(args.email.messageId);
  const needsAttention =
    args.matchStatus === "needs_review" ||
    args.matchStatus === "unmatched" ||
    args.matchStatus === "received";
  const attachmentNames = args.email.attachments.map((a) => a.filename);
  const summaryParts = [
    args.email.fromEmail,
    args.email.subject,
    args.email.attachments.length
      ? `${args.email.attachments.length} attachment(s)`
      : null,
    needsAttention ? "Needs Attention" : null,
  ].filter(Boolean);

  const title =
    args.senderRole === "customer"
      ? needsAttention
        ? "Incoming email — Needs Attention"
        : "Customer replied"
      : args.senderRole === "lender"
        ? "Lender email received"
        : args.senderRole === "wealth_partner"
          ? "Wealth Partner email received"
          : needsAttention
            ? "Incoming email — Needs Attention"
            : "Email received";

  await enterpriseActivityService.emitBestEffort({
    eventKind: "communications",
    sourceSystem: INBOUND_EMAIL_SOURCE_SYSTEM,
    sourceEventId: earSourceEventId,
    title,
    summary: summaryParts.join(" · "),
    payload: {
      kind: "email_received",
      eventType: "email_received",
      messageId: args.email.messageId,
      inboundEmailId: args.ledgerId,
      inReplyTo: args.email.inReplyTo,
      references: args.email.referencesHeader,
      fromEmail: args.email.fromEmail,
      fromName: args.email.fromName,
      to: args.email.toEmails,
      cc: args.email.ccEmails,
      subject: args.email.subject,
      attachmentCount: args.email.attachments.length,
      attachmentNames,
      senderRole: args.senderRole,
      matchStatus: args.matchStatus,
      matchReason: args.matchReason,
      needsAttention,
      deliveryStatus: "received",
    },
    opportunityId: args.opportunityId,
    dealId: args.dealId,
    contactId: args.contactId,
    actorName: args.email.fromName || args.email.fromEmail,
    occurredAt: args.email.receivedAt.toISOString(),
  });

  return earSourceEventId;
}

async function resolveOrganizationId(): Promise<string> {
  const org = await prisma.organization.findFirst({
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  if (!org) throw new Error("No organization found");
  return org.id;
}

async function resolveRmUserId(args: {
  organizationId: string;
  opportunityId: string | null;
  dealId: string | null;
}): Promise<string | null> {
  if (args.dealId) {
    const deal = await prisma.enterpriseDeal.findFirst({
      where: { id: args.dealId, organizationId: args.organizationId, isDeleted: false },
      select: { relationshipManagerUserId: true, primaryOwnerUserId: true },
    });
    return deal?.relationshipManagerUserId ?? deal?.primaryOwnerUserId ?? null;
  }
  if (args.opportunityId) {
    const opp = await prisma.enterpriseOpportunity.findFirst({
      where: { id: args.opportunityId, organizationId: args.organizationId, isDeleted: false },
      select: { relationshipManagerUserId: true, primaryOwnerUserId: true },
    });
    return opp?.relationshipManagerUserId ?? opp?.primaryOwnerUserId ?? null;
  }
  return null;
}

async function ingestOneEmail(args: {
  organizationId: string;
  email: ParsedInboundEmail;
  sourceMailbox: string;
  internalDomains: string[];
}): Promise<{ status: string; messageId: string }> {
  const existing = await enterpriseInboundEmailRepository.findByMessageId(
    args.organizationId,
    args.email.messageId,
  );
  if (existing) {
    return { status: "duplicate_skipped", messageId: args.email.messageId };
  }

  const matchContext = await buildInboundMatchContext({
    organizationId: args.organizationId,
    fromEmail: args.email.fromEmail,
    subject: args.email.subject,
    textBody: args.email.textBody,
    inReplyTo: args.email.inReplyTo,
    referencesHeader: args.email.referencesHeader,
    internalDomains: args.internalDomains,
  });
  const match = matchInboundEmailTransaction(matchContext);

  const matchStatus =
    match.status === "matched"
      ? "matched"
      : match.status === "processed"
        ? "processed"
        : match.status;

  const ledger = await enterpriseInboundEmailRepository.create({
    organizationId: args.organizationId,
    messageId: args.email.messageId,
    inReplyTo: args.email.inReplyTo,
    referencesHeader: args.email.referencesHeader,
    fromEmail: args.email.fromEmail,
    fromName: args.email.fromName,
    toEmailsJson: args.email.toEmails,
    ccEmailsJson: args.email.ccEmails,
    replyToEmail: args.email.replyToEmail,
    subject: args.email.subject,
    textBody: args.email.textBody,
    receivedAt: args.email.receivedAt,
    senderRole: match.senderRole,
    matchStatus,
    matchReason: match.reason,
    opportunityId: match.opportunityId,
    dealId: match.dealId,
    contactId: match.contactId,
    outboundSourceEventId: match.outboundSourceEventId,
    attachmentCount: args.email.attachments.length,
    sourceMailbox: args.sourceMailbox,
    imapUid: args.email.imapUid,
  });

  // Always surface in Activity & Dialogue (EAR) — including unmatched / needs_review.
  const earSourceEventId = await emitInboundEarEvent({
    email: args.email,
    ledgerId: ledger.id,
    matchStatus: ledger.matchStatus,
    matchReason: match.reason,
    senderRole: match.senderRole,
    opportunityId: match.opportunityId,
    dealId: match.dealId,
    contactId: match.contactId,
  });

  if (!match.opportunityId) {
    // Unmatched with no Opportunity: notify; attachments cannot enter ETD (opportunityId required).
    await enterpriseNotificationService.fanOutBestEffort({
      organizationId: args.organizationId,
      eventType: "CUSTOMER_EMAIL_RECEIVED",
      sourceEventId: earSourceEventId,
      sourceSystem: INBOUND_EMAIL_SOURCE_SYSTEM,
      title: "Incoming email — Needs Attention",
      body: args.email.subject,
      description: args.email.fromName || args.email.fromEmail,
      opportunityId: match.opportunityId,
      dealId: match.dealId,
      contactId: match.contactId,
      customerName: args.email.fromName,
      href: buildActivityDialogueHref({ inboundEmailId: ledger.id }),
      occurredAt: args.email.receivedAt.toISOString(),
    });
    return { status: ledger.matchStatus, messageId: args.email.messageId };
  }

  return processMatchedInbound({
    organizationId: args.organizationId,
    ledgerId: ledger.id,
    email: args.email,
    match: {
      opportunityId: match.opportunityId,
      dealId: match.dealId,
      contactId: match.contactId,
      senderRole: match.senderRole,
      reason: match.reason,
    },
    unclassified: match.status !== "matched",
  });
}

async function processMatchedInbound(args: {
  organizationId: string;
  ledgerId: string;
  email: ParsedInboundEmail;
  match: {
    opportunityId: string;
    dealId: string | null;
    contactId: string | null;
    senderRole: string;
    reason: string;
  };
  unclassified?: boolean;
}): Promise<{ status: string; messageId: string }> {
  const { match, email, ledgerId, organizationId } = args;

  const opp = await prisma.enterpriseOpportunity.findFirst({
    where: { id: match.opportunityId, organizationId, isDeleted: false },
    select: {
      id: true,
      opportunityNumber: true,
      primaryContactName: true,
    },
  });
  if (!opp) {
    await enterpriseInboundEmailRepository.updateStatus(ledgerId, {
      matchStatus: "failed",
      failureReason: "Matched opportunity no longer exists",
    });
    return { status: "failed", messageId: email.messageId };
  }

  // Upsert same EAR key emitted at ledger create — enrich with matched entity links.
  const earSourceEventId = await emitInboundEarEvent({
    email,
    ledgerId,
    matchStatus: "matched",
    matchReason: match.reason,
    senderRole: match.senderRole,
    opportunityId: match.opportunityId,
    dealId: match.dealId,
    contactId: match.contactId,
  });

  const rmUserId = await resolveRmUserId({
    organizationId,
    opportunityId: match.opportunityId,
    dealId: match.dealId,
  });

  const eventType =
    email.attachments.length > 0
      ? "CUSTOMER_EMAIL_ATTACHMENT_RECEIVED"
      : "CUSTOMER_EMAIL_RECEIVED";

  // ENE dedupe is per (eventType, sourceEventId, recipient) — RM gets attention;
  // Activity & Dialogue href opens the inbound email in context.
  await enterpriseNotificationService.fanOutBestEffort({
    organizationId,
    eventType,
    sourceEventId: earSourceEventId,
    sourceSystem: INBOUND_EMAIL_SOURCE_SYSTEM,
    title:
      args.unclassified
        ? "Unclassified received documents — review pending"
        : email.attachments.length > 0
          ? "Customer attached documents"
          : "Customer replied",
    body: email.subject,
    description: opp.primaryContactName ?? email.fromName ?? email.fromEmail,
    opportunityId: match.opportunityId,
    dealId: match.dealId,
    contactId: match.contactId,
    customerName: opp.primaryContactName,
    href: buildActivityDialogueHref({
      inboundEmailId: ledgerId,
      opportunityId: match.opportunityId,
      dealId: match.dealId,
    }),
    explicitRecipientUserIds: rmUserId ? [rmUserId] : undefined,
    occurredAt: email.receivedAt.toISOString(),
  });

  for (const attachment of email.attachments) {
    const bytes = attachment.content ? Uint8Array.from(attachment.content) : new Uint8Array();
    const validation = validateDocumentWorkspaceUpload({
      filename: attachment.filename,
      declaredMime: attachment.mimeType,
      byteLength: attachment.sizeBytes || bytes.byteLength,
      bytes,
    });
    if (!validation.ok) {
      const snapshot = classifyInboundAttachment({
        matchReason: match.reason,
        opportunityId: match.opportunityId,
        dealId: match.dealId,
        contactId: match.contactId,
        filename: attachment.filename,
        mimeType: attachment.mimeType,
        fileSecurityRejected: true,
      });
      const rejected = await prisma.enterpriseTransactionDocument.create({
        data: {
          organizationId,
          opportunityId: match.opportunityId,
          opportunityNumber: opp.opportunityNumber ?? null,
          clientRecordId: `inbound-email-rejected:${earSourceEventId}:${attachment.contentHash.slice(0, 16)}`,
          loanFileId: match.dealId ?? null,
          contactId: match.contactId ?? null,
          inboundEmailId: ledgerId,
          documentScope: "shared",
          typeRef: createUnclassifiedDocumentTypeRef(
            `inbound-rejected:${attachment.contentHash.slice(0, 16)}`,
          ),
          categoryLabel: "Inbound Email Attachment",
          originalFilename: attachment.filename,
          displayName: attachment.filename,
          mimeType: attachment.mimeType,
          fileSizeBytes: attachment.sizeBytes,
          status: DOCUMENT_WORKSPACE_STATUS_QUARANTINED,
          uploadSource: "email",
          uploadedBy: `inbound:${email.fromEmail}`,
          inboundClassificationJson: { ...snapshot },
        },
      });
      const rejectedAtt = await enterpriseInboundEmailRepository.createAttachment({
        organizationId,
        inboundEmailId: ledgerId,
        filename: attachment.filename,
        mimeType: attachment.mimeType,
        sizeBytes: attachment.sizeBytes,
        contentHash: attachment.contentHash,
        documentId: rejected.id,
      });
      await prisma.enterpriseTransactionDocument.update({
        where: { id: rejected.id },
        data: { inboundAttachmentId: rejectedAtt.id },
      });
      await appendDocumentWorkspaceAuditBestEffort({
        organizationId,
        actorType: DOCUMENT_WORKSPACE_AUDIT_ACTOR_SYSTEM,
        action: DOCUMENT_WORKSPACE_AUDIT_ACTIONS.INBOUND_ATTACHMENT_DETECTED,
        documentId: rejected.id,
        opportunityId: match.opportunityId,
        dealId: match.dealId,
        sourceChannel: "inbound_email",
        metadata: { outcome: snapshot.outcome },
      });
      continue;
    }

    const existingAtt = await enterpriseInboundEmailRepository.findAttachmentByHash(
      organizationId,
      ledgerId,
      attachment.contentHash,
    );
    if (existingAtt?.documentId) continue;

    const orgDup = await prisma.enterpriseTransactionDocument.findFirst({
      where: {
        organizationId,
        contentHash: attachment.contentHash,
        status: { not: "deleted" },
      },
    });
    if (orgDup) {
      const sameOpportunity = orgDup.opportunityId === match.opportunityId;
      const sameDeal =
        !match.dealId || !orgDup.loanFileId || orgDup.loanFileId === match.dealId;
      const documentId =
        sameOpportunity && sameDeal
          ? orgDup.id
          : (
              await (async () => {
                const { withOwnedStorageKey, retiredStorageKeyError } = await import(
                  "@server/services/enterprise-transaction-documents/storage-key-lock"
                );
                const data = {
                  organizationId,
                  opportunityId: match.opportunityId,
                  opportunityNumber: opp.opportunityNumber ?? null,
                  clientRecordId: `inbound-email:${earSourceEventId}:${attachment.contentHash}`,
                  loanFileId: match.dealId ?? null,
                  contactId: match.contactId ?? null,
                  inboundEmailId: ledgerId,
                  documentScope: "shared",
                  typeRef: createUnclassifiedDocumentTypeRef(
                    `inbound-email:${earSourceEventId}:${attachment.contentHash.slice(0, 16)}`,
                  ),
                  categoryLabel: "Inbound Email Attachment",
                  originalFilename: attachment.filename,
                  displayName: attachment.filename,
                  mimeType: attachment.mimeType,
                  fileSizeBytes: attachment.sizeBytes,
                  status: orgDup.storageKey ? "active" : "active",
                  uploadSource: "email",
                  uploadedBy: `inbound:${email.fromEmail}`,
                  storageKey: orgDup.storageKey,
                  storageProvider: orgDup.storageProvider,
                  contentHash: orgDup.contentHash ?? attachment.contentHash,
                  contentVersion: 1,
                  contentBytes: orgDup.storageKey ? null : orgDup.contentBytes,
                };
                try {
                  return await withOwnedStorageKey(orgDup.storageKey, (tx) =>
                    tx.enterpriseTransactionDocument.create({ data }),
                  );
                } catch (error) {
                  if ((error as { code?: string }).code !== retiredStorageKeyError().code) throw error;
                  return prisma.enterpriseTransactionDocument.create({
                    data: {
                      ...data,
                      status: "upload_pending",
                      storageKey: null,
                      storageProvider: null,
                      contentBytes: null,
                    },
                  });
                }
              })()
            ).id;
      const att = await enterpriseInboundEmailRepository.createAttachment({
        organizationId,
        inboundEmailId: ledgerId,
        filename: attachment.filename,
        mimeType: attachment.mimeType,
        sizeBytes: attachment.sizeBytes,
        contentHash: attachment.contentHash,
        documentId,
      });
      await stampInboundDocumentClassification({
        organizationId,
        documentId,
        inboundEmailId: ledgerId,
        inboundAttachmentId: att.id,
        matchReason: match.reason,
        opportunityId: match.opportunityId,
        dealId: match.dealId,
        contactId: match.contactId,
        filename: attachment.filename,
        mimeType: attachment.mimeType,
        duplicateOfDocumentId: sameOpportunity && sameDeal ? orgDup.id : orgDup.id,
      });
      continue;
    }

    const clientRecordId = `inbound-email:${earSourceEventId}:${attachment.contentHash.slice(0, 16)}`;
    const doc = await enterpriseTransactionDocumentService.upsertForOrganization(
      organizationId,
      {
        opportunityId: match.opportunityId,
        opportunityNumber: opp.opportunityNumber,
        clientRecordId,
        loanFileId: match.dealId,
        contactId: match.contactId,
        inboundEmailId: ledgerId,
        documentScope: "shared",
        typeRef: createUnclassifiedDocumentTypeRef(clientRecordId),
        categoryLabel: "Inbound Email Attachment",
        originalFilename: attachment.filename,
        displayName: attachment.filename,
        mimeType: attachment.mimeType,
        fileSizeBytes: attachment.sizeBytes,
        uploadSource: "email",
        uploadedBy: `inbound:${email.fromEmail}`,
        contentBase64: attachment.content.toString("base64"),
      },
    );

    const att = await enterpriseInboundEmailRepository.createAttachment({
      organizationId,
      inboundEmailId: ledgerId,
      filename: attachment.filename,
      mimeType: attachment.mimeType,
      sizeBytes: attachment.sizeBytes,
      contentHash: attachment.contentHash,
      documentId: doc.id,
    });
    await stampInboundDocumentClassification({
      organizationId,
      documentId: doc.id,
      inboundEmailId: ledgerId,
      inboundAttachmentId: att.id,
      matchReason: match.reason,
      opportunityId: match.opportunityId,
      dealId: match.dealId,
      contactId: match.contactId,
      filename: attachment.filename,
      mimeType: attachment.mimeType,
    });
  }

  await enterpriseInboundEmailRepository.updateStatus(ledgerId, {
    matchStatus: "processed",
    processedAt: new Date(),
  });

  return { status: "processed", messageId: email.messageId };
}

export const inboundEmailIngestionService = {
  async ingestSyntheticEmail(email: ParsedInboundEmail): Promise<{ status: string; messageId: string }> {
    const url = process.env.DATABASE_URL || "";
    if (!url.includes("127.0.0.1:51081") || !url.includes("c1_journey_cert")) {
      throw Object.assign(new Error("Synthetic inbound email is restricted to the isolated certification database."), {
        statusCode: 403,
        code: "ISOLATED_RUNTIME_REQUIRED",
      });
    }
    const organizationId = await resolveOrganizationId();
    return ingestOneEmail({
      organizationId,
      email,
      sourceMailbox: "isolated-credit-intelligence",
      internalDomains: ["isolated.local"],
    });
  },

  async isEnabled(): Promise<boolean> {
    const runtime = await inboundEmailServerConfigService.resolveRuntimeImapConfig();
    return runtime.enabled;
  },

  async pollAndIngest(): Promise<{
    enabled: boolean;
    configured: boolean;
    fetched: number;
    results: Array<{ status: string; messageId: string }>;
    /** True when the cooperative cron budget stopped IMAP work early (additive). */
    stoppedEarly?: boolean;
  }> {
    // cron-job.org max HTTP wait is 30s — bound IMAP under that; finish ingest of the small batch.
    const IMAP_BUDGET_MS = 16_000;
    const startedAt = Date.now();
    const imapDeadlineAt = startedAt + IMAP_BUDGET_MS;

    const runtime = await inboundEmailServerConfigService.resolveRuntimeImapConfig();
    if (!runtime.enabled) {
      return { enabled: false, configured: false, fetched: 0, results: [] };
    }
    if (!runtime.imap) {
      return { enabled: true, configured: false, fetched: 0, results: [] };
    }

    const organizationId = await resolveOrganizationId();
    const { emails, stoppedEarly: imapStoppedEarly } = await fetchUnreadInboundEmails(
      runtime.imap,
      INBOUND_EMAIL_POLL_MESSAGE_LIMIT,
      { deadlineAt: imapDeadlineAt },
    );
    const results: Array<{ status: string; messageId: string }> = [];

    // Always ingest every message already fetched/marked \\Seen in this tick (max 3).
    // Do not abandon mid-batch — that would leave Seen messages without ledger rows.
    for (const email of emails) {
      try {
        results.push(
          await ingestOneEmail({
            organizationId,
            email,
            sourceMailbox: runtime.imap.mailbox,
            internalDomains: runtime.internalDomains,
          }),
        );
      } catch (err) {
        const fallbackId =
          email.messageId ||
          `<failed.${createHash("sha256").update(email.subject).digest("hex").slice(0, 16)}@local>`;
        results.push({
          status: "failed",
          messageId: fallbackId,
        });
        await enterpriseInboundEmailRepository.create({
          organizationId,
          messageId: fallbackId,
          fromEmail: email.fromEmail,
          fromName: email.fromName,
          toEmailsJson: email.toEmails,
          ccEmailsJson: email.ccEmails,
          subject: email.subject,
          textBody: email.textBody,
          receivedAt: email.receivedAt,
          matchStatus: "failed",
          matchReason: "ingestion_error",
          failureReason: err instanceof Error ? err.message : "Ingestion failed",
          attachmentCount: email.attachments.length,
          sourceMailbox: runtime.imap.mailbox,
          imapUid: email.imapUid,
        }).catch(() => undefined);
      }
    }

    const stoppedEarly = imapStoppedEarly;

    return {
      enabled: true,
      configured: true,
      fetched: emails.length,
      results,
      ...(stoppedEarly ? { stoppedEarly: true } : {}),
    };
  },

  async manuallyMatchEmail(args: {
    organizationId: string;
    inboundEmailId: string;
    opportunityId: string;
    dealId?: string | null;
    actorUserId: string;
    actorName: string;
  }) {
    const row = await prisma.enterpriseInboundEmailMessage.findFirst({
      where: { id: args.inboundEmailId, organizationId: args.organizationId },
    });
    if (!row) throw Object.assign(new Error("Inbound email not found"), { statusCode: 404 });

    await enterpriseInboundEmailRepository.updateStatus(row.id, {
      matchStatus: "matched",
      matchReason: "manual_admin_match",
      opportunityId: args.opportunityId,
      dealId: args.dealId ?? null,
    });

    const parsed: ParsedInboundEmail = {
      messageId: row.messageId,
      inReplyTo: row.inReplyTo,
      referencesHeader: row.referencesHeader,
      fromEmail: row.fromEmail,
      fromName: row.fromName,
      toEmails: Array.isArray(row.toEmailsJson) ? (row.toEmailsJson as string[]) : [],
      ccEmails: Array.isArray(row.ccEmailsJson) ? (row.ccEmailsJson as string[]) : [],
      replyToEmail: row.replyToEmail,
      subject: row.subject,
      textBody: row.textBody,
      receivedAt: row.receivedAt,
      imapUid: row.imapUid,
      attachments: [],
    };

    if (row.matchStatus === "processed") {
      return { status: "already_processed", messageId: row.messageId };
    }

    return processMatchedInbound({
      organizationId: args.organizationId,
      ledgerId: row.id,
      email: parsed,
      match: {
        opportunityId: args.opportunityId,
        dealId: args.dealId ?? null,
        contactId: row.contactId,
        senderRole: row.senderRole ?? "customer",
        reason: "manual_admin_match",
      },
    });
  },
};
