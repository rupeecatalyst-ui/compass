/**
 * R07 — Replace the current document binary without a historical version table.
 * contentVersion is the optimistic concurrency token already stored on the row.
 */
import { prisma } from "@server/lib/prisma";
import type { Prisma } from "@prisma/client";
import {
  DOCUMENT_WORKSPACE_AUDIT_ACTIONS,
  DOCUMENT_WORKSPACE_AUDIT_ACTOR_EMPLOYEE,
} from "@/constants/document-workspace-audit";
import {
  DOCUMENT_WORKSPACE_STATUS_ACTIVE,
  DOCUMENT_WORKSPACE_STATUS_DELETED,
  DOCUMENT_WORKSPACE_STATUS_ELIGIBLE_FOR_PURGE,
  DOCUMENT_WORKSPACE_STATUS_SUPERSEDED,
  DOCUMENT_WORKSPACE_STATUS_UPLOAD_PENDING,
} from "@/constants/document-workspace-lifecycle";
import { ETD_INLINE_CONTENT_BYTES_MAX } from "@/constants/enterprise-document-object-storage";
import { validateDocumentWorkspaceUpload } from "@/lib/document-workspace/file-security";
import { DOCUMENT_WORKSPACE_GENERIC_FILE_REJECTED } from "@/constants/document-workspace-security";
import {
  assertStorageKeyMatchesDocument,
  hashDocumentObjectBytes,
  resolveDocumentObjectStorage,
} from "@/lib/enterprise-document-object-storage";
import { appendDocumentWorkspaceAuditRequired } from "@server/services/document-workspace/document-workspace-audit.service";
import type { DurableDocumentDto } from "./enterprise-transaction-document.service";

const CLOSED = new Set([
  DOCUMENT_WORKSPACE_STATUS_DELETED,
  DOCUMENT_WORKSPACE_STATUS_ELIGIBLE_FOR_PURGE,
  DOCUMENT_WORKSPACE_STATUS_SUPERSEDED,
]);

export type BinaryCleanupReport = {
  previousObjectDeleted: boolean;
  previousObjectRetained: boolean;
  cleanupFailure: boolean;
  cleanupLimitation: string | null;
  idempotent: boolean;
};

export type ReplaceCurrentBinaryResult = {
  document: DurableDocumentDto;
  cleanup: BinaryCleanupReport;
};

type LockedRow = {
  id: string;
  content_version: number;
  storage_key: string | null;
  content_hash: string | null;
  status: string;
  inline_length: number;
};

function httpError(statusCode: number, code: string, message: string): Error {
  return Object.assign(new Error(message), { statusCode, code });
}

function emptyCleanup(idempotent = false): BinaryCleanupReport {
  return {
    previousObjectDeleted: false,
    previousObjectRetained: false,
    cleanupFailure: false,
    cleanupLimitation: null,
    idempotent,
  };
}

async function lockDocument(tx: {
  $queryRaw: typeof prisma.$queryRaw;
}, organizationId: string, documentId: string): Promise<LockedRow | null> {
  const rows = await tx.$queryRaw<LockedRow[]>`
    SELECT id,
           content_version,
           storage_key,
           content_hash,
           status,
           COALESCE(octet_length(content_bytes), 0)::int AS inline_length
    FROM enterprise_transaction_documents
    WHERE id = ${documentId} AND organization_id = ${organizationId}
    FOR UPDATE
  `;
  return rows[0] ?? null;
}

export async function releaseSupersededDocumentObject(input: {
  organizationId: string;
  opportunityId: string;
  documentId: string;
  previousKey: string | null;
  actorId: string;
  simulateCleanupFailure?: boolean;
}): Promise<BinaryCleanupReport> {
  const previousKey = input.previousKey?.trim() || "";
  if (!previousKey) return emptyCleanup();
  if (
    !assertStorageKeyMatchesDocument(
      previousKey,
      input.organizationId,
      input.opportunityId,
      input.documentId,
    )
  ) {
    await recordCleanup(input, "KEY_CONTEXT", false);
    return {
      previousObjectDeleted: false,
      previousObjectRetained: true,
      cleanupFailure: false,
      cleanupLimitation: "KEY_CONTEXT",
      idempotent: false,
    };
  }

  const providerDeleteCertified = process.env.DOCUMENT_OBJECT_PROVIDER_DELETE === "true";
  if (input.simulateCleanupFailure) {
    await recordCleanup(input, "CLEANUP_FAILED", true);
    return {
      previousObjectDeleted: false,
      previousObjectRetained: true,
      cleanupFailure: true,
      cleanupLimitation: "CLEANUP_FAILED",
      idempotent: false,
    };
  }

  const decision = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${previousKey}))`;
    const current = await tx.enterpriseTransactionDocument.findFirst({
      where: { id: input.documentId, organizationId: input.organizationId },
      select: { storageKey: true },
    });
    if (!current || current.storageKey === previousKey) {
      return { action: "retain" as const, limitation: "STILL_CURRENT" };
    }
    const [documents, dealLinks, attachments] = await Promise.all([
      tx.enterpriseTransactionDocument.count({ where: { storageKey: previousKey } }),
      tx.enterpriseDealDocumentLink.count({ where: { storageKey: previousKey } }),
      tx.enterpriseRegistryAttachment.count({ where: { storageKey: previousKey } }),
    ]);
    if (documents + dealLinks + attachments > 0) {
      return { action: "retain" as const, limitation: "REFERENCED" };
    }
    const blob = await tx.enterpriseDocumentObjectBlob.findFirst({
      where: {
        storageKey: previousKey,
        organizationId: input.organizationId,
        opportunityId: input.opportunityId,
        documentId: input.documentId,
      },
      select: { id: true },
    });
    if (blob) {
      await tx.enterpriseDocumentObjectBlob.delete({ where: { id: blob.id } });
      return { action: "deleted" as const, limitation: null };
    }
    return { action: "provider" as const, limitation: null };
  });

  if (decision.action === "retain") {
    await recordCleanup(input, decision.limitation || "RETAINED", false);
    return {
      previousObjectDeleted: false,
      previousObjectRetained: true,
      cleanupFailure: false,
      cleanupLimitation: decision.limitation,
      idempotent: false,
    };
  }
  if (decision.action === "deleted") {
    return {
      previousObjectDeleted: true,
      previousObjectRetained: false,
      cleanupFailure: false,
      cleanupLimitation: null,
      idempotent: false,
    };
  }

  if (!providerDeleteCertified) {
    await recordCleanup(input, "PROVIDER_DELETE_NOT_CERTIFIED", false);
    return {
      previousObjectDeleted: false,
      previousObjectRetained: true,
      cleanupFailure: false,
      cleanupLimitation: "PROVIDER_DELETE_NOT_CERTIFIED",
      idempotent: false,
    };
  }
  const store = resolveDocumentObjectStorage();
  if (!store.isAvailable()) {
    await recordCleanup(input, "STORAGE_UNAVAILABLE", true);
    return {
      previousObjectDeleted: false,
      previousObjectRetained: true,
      cleanupFailure: true,
      cleanupLimitation: "STORAGE_UNAVAILABLE",
      idempotent: false,
    };
  }
  try {
    const removed = await store.deleteExact({
      organizationId: input.organizationId,
      opportunityId: input.opportunityId,
      documentId: input.documentId,
      storageKey: previousKey,
    });
    if (!removed.deleted) {
      await recordCleanup(input, removed.reason || "CLEANUP_FAILED", true);
      return {
        previousObjectDeleted: false,
        previousObjectRetained: true,
        cleanupFailure: true,
        cleanupLimitation: removed.reason || "CLEANUP_FAILED",
        idempotent: false,
      };
    }
    return {
      previousObjectDeleted: true,
      previousObjectRetained: false,
      cleanupFailure: false,
      cleanupLimitation: null,
      idempotent: false,
    };
  } catch {
    await recordCleanup(input, "CLEANUP_FAILED", true);
    return {
      previousObjectDeleted: false,
      previousObjectRetained: true,
      cleanupFailure: true,
      cleanupLimitation: "CLEANUP_FAILED",
      idempotent: false,
    };
  }
}

async function recordCleanup(
  input: { organizationId: string; documentId: string; actorId: string; opportunityId: string },
  limitation: string,
  failed: boolean,
) {
  await appendDocumentWorkspaceAuditRequired({
    organizationId: input.organizationId,
    actorType: DOCUMENT_WORKSPACE_AUDIT_ACTOR_EMPLOYEE,
    actorId: input.actorId,
    action: failed
      ? DOCUMENT_WORKSPACE_AUDIT_ACTIONS.DOCUMENT_REPLACEMENT_CLEANUP_FAILED
      : DOCUMENT_WORKSPACE_AUDIT_ACTIONS.DOCUMENT_REPLACEMENT_CLEANUP_RETAINED,
    documentId: input.documentId,
    opportunityId: input.opportunityId,
    outcome: failed ? "failure" : "success",
    metadata: { limitation },
  });
}

export async function replaceCurrentDocumentBinary(input: {
  organizationId: string;
  opportunityId: string;
  documentId: string;
  bytes: Uint8Array;
  mimeType: string;
  filename: string;
  actorId: string;
  expectedContentVersion: number | null;
  uploadSource?: string | null;
  displayName?: string | null;
  failBeforeCommit?: boolean;
  simulateCleanupFailure?: boolean;
  failStorageWrite?: boolean;
  corruptReadBack?: boolean;
  serialize: (row: {
    id: string;
    opportunityId: string;
    opportunityNumber: string | null;
    clientRecordId: string | null;
    loanFileId: string | null;
    contactId: string | null;
    customerId: string | null;
    participantId: string | null;
    participantRole: string | null;
    ownerEntityId: string | null;
    dealId: string | null;
    inboundEmailId: string | null;
    inboundAttachmentId: string | null;
    lenderId: string | null;
    documentScope: string;
    typeRef: string;
    categoryLabel: string;
    originalFilename: string;
    displayName: string;
    mimeType: string;
    fileSizeBytes: number;
    status: string;
    uploadSource: string | null;
    uploadedBy: string;
    verifiedAt: Date | null;
    verifiedBy: string | null;
    contentBytes: Buffer | Uint8Array | null;
    storageKey: string | null;
    storageProvider: string | null;
    contentHash: string | null;
    contentVersion: number;
    createdAt: Date;
    updatedAt: Date;
    inboundClassificationJson?: unknown;
  }) => DurableDocumentDto;
}): Promise<ReplaceCurrentBinaryResult> {
  const existing = await prisma.enterpriseTransactionDocument.findFirst({
    where: {
      id: input.documentId,
      organizationId: input.organizationId,
      opportunityId: input.opportunityId,
    },
  });
  if (!existing) throw httpError(404, "DOCUMENT_NOT_FOUND", "Document not found for opportunity");
  if (CLOSED.has(String(existing.status || "").toLowerCase())) {
    throw httpError(409, "NOT_REPLACEABLE", "This document cannot be replaced.");
  }

  const validation = validateDocumentWorkspaceUpload({
    filename: input.filename || existing.originalFilename,
    declaredMime: input.mimeType || existing.mimeType,
    byteLength: input.bytes.byteLength,
    bytes: input.bytes,
  });
  if (!validation.ok) {
    throw httpError(422, "INVALID_FILE", validation.message || DOCUMENT_WORKSPACE_GENERIC_FILE_REJECTED);
  }

  const incomingHash = hashDocumentObjectBytes(input.bytes);
  const hasPriorBinary = Boolean(
    (existing.contentBytes && existing.contentBytes.length > 0) || existing.storageKey,
  );
  if (hasPriorBinary && existing.contentHash && existing.contentHash === incomingHash) {
    return { document: input.serialize(existing), cleanup: emptyCleanup(true) };
  }
  if (hasPriorBinary) {
    if (input.expectedContentVersion == null) {
      throw httpError(409, "VERSION_REQUIRED", "Refresh this document before replacing it.");
    }
    if (input.expectedContentVersion !== (existing.contentVersion ?? 1)) {
      throw httpError(409, "STALE_VERSION", "This document changed. Refresh and try again.");
    }
  }

  const nextVersion = hasPriorBinary ? Math.max(1, existing.contentVersion || 1) + 1 : Math.max(1, existing.contentVersion || 1);
  const inline = input.bytes.byteLength <= ETD_INLINE_CONTENT_BYTES_MAX;
  let staged: { storageKey: string; storageProvider: string } | null = null;
  if (!inline) {
    if (input.failStorageWrite) {
      throw httpError(503, "STORAGE_UNAVAILABLE", "Document storage is unavailable.");
    }
    const store = resolveDocumentObjectStorage();
    if (!store.isAvailable()) {
      throw httpError(503, "STORAGE_UNAVAILABLE", "Document storage is unavailable.");
    }
    const put = await store.put({
      organizationId: input.organizationId,
      opportunityId: input.opportunityId,
      documentId: existing.id,
      version: nextVersion,
      contentHash: incomingHash,
      mimeType: validation.mimeType,
      bytes: input.bytes,
    });
    const readBack = await store.get({
      organizationId: input.organizationId,
      opportunityId: input.opportunityId,
      storageKey: put.storageKey,
    });
    const readHash = readBack?.bytes ? hashDocumentObjectBytes(readBack.bytes) : "";
    if (input.corruptReadBack || !readBack?.bytes?.byteLength || readHash !== incomingHash) {
      throw httpError(422, "HASH_MISMATCH", "The stored file did not match the upload.");
    }
    staged = { storageKey: put.storageKey, storageProvider: put.storageProvider };
  }

  const previousKey = existing.storageKey;
  let committedId = existing.id;
  try {
    await prisma.$transaction(async (tx) => {
      const locked = await lockDocument(tx, input.organizationId, existing.id);
      if (!locked) throw httpError(404, "DOCUMENT_NOT_FOUND", "Document not found for opportunity");
      if (CLOSED.has(String(locked.status || "").toLowerCase())) {
        throw httpError(409, "NOT_REPLACEABLE", "This document cannot be replaced.");
      }
      const lockedHasBinary = locked.inline_length > 0 || Boolean(locked.storage_key);
      if (lockedHasBinary && locked.content_hash === incomingHash) {
        committedId = locked.id;
        return;
      }
      if (lockedHasBinary && input.expectedContentVersion !== locked.content_version) {
        throw httpError(409, "STALE_VERSION", "This document changed. Refresh and try again.");
      }
      if (input.failBeforeCommit) {
        throw httpError(500, "FORCED_ROLLBACK", "Replacement was not committed.");
      }
      const version = lockedHasBinary ? Math.max(1, locked.content_version || 1) + 1 : Math.max(1, locked.content_version || 1);
      const firstStore = !lockedHasBinary;
      const currentJson = lockedHasBinary
        ? await tx.enterpriseTransactionDocument.findFirst({
            where: { id: existing.id },
            select: { inboundClassificationJson: true },
          })
        : null;
      const governance = currentJson?.inboundClassificationJson;
      const base =
        governance && typeof governance === "object" && !Array.isArray(governance)
          ? { ...(governance as Record<string, unknown>) }
          : {};
      const previousGovernance =
        base.workspaceGovernance && typeof base.workspaceGovernance === "object" && !Array.isArray(base.workspaceGovernance)
          ? { ...(base.workspaceGovernance as Record<string, unknown>) }
          : {};
      if (lockedHasBinary) {
        base.workspaceGovernance = { ...previousGovernance, reviewStatus: "received", reviewRemarks: null };
      }
      await tx.enterpriseTransactionDocument.update({
        where: { id: existing.id },
        data: {
          originalFilename: validation.safeFilename,
          displayName: input.displayName?.trim() || validation.safeFilename,
          mimeType: validation.mimeType,
          fileSizeBytes: input.bytes.byteLength,
          status: DOCUMENT_WORKSPACE_STATUS_ACTIVE,
          contentHash: incomingHash,
          contentVersion: version,
          verifiedAt: null,
          verifiedBy: null,
          ...(lockedHasBinary ? { inboundClassificationJson: base as Prisma.InputJsonValue } : {}),
          ...(inline
            ? { contentBytes: Buffer.from(input.bytes), storageKey: null, storageProvider: null }
            : {
                contentBytes: null,
                storageKey: staged?.storageKey ?? null,
                storageProvider: staged?.storageProvider ?? null,
              }),
        },
      });
      if (inline) {
        const saved = await tx.enterpriseTransactionDocument.findFirst({
          where: { id: existing.id },
          select: { contentBytes: true },
        });
        const savedHash = saved?.contentBytes ? hashDocumentObjectBytes(Uint8Array.from(saved.contentBytes)) : "";
        if (input.corruptReadBack || savedHash !== incomingHash) {
          throw httpError(422, "HASH_MISMATCH", "The stored file did not match the upload.");
        }
      }
      await appendDocumentWorkspaceAuditRequired(
        {
          organizationId: input.organizationId,
          actorType: DOCUMENT_WORKSPACE_AUDIT_ACTOR_EMPLOYEE,
          actorId: input.actorId,
          action: firstStore
            ? DOCUMENT_WORKSPACE_AUDIT_ACTIONS.DOCUMENT_UPLOADED
            : DOCUMENT_WORKSPACE_AUDIT_ACTIONS.DOCUMENT_REPLACED,
          documentId: existing.id,
          contentVersion: version,
          opportunityId: input.opportunityId,
          sourceChannel: input.uploadSource || "employee_upload",
          metadata: { priorContentVersion: locked.content_version, clearedVerification: lockedHasBinary },
        },
        tx,
      );
    });
  } catch (err) {
    throw err;
  }

  const saved = await prisma.enterpriseTransactionDocument.findFirst({ where: { id: committedId } });
  if (!saved) throw httpError(404, "DOCUMENT_NOT_FOUND", "Document not found for opportunity");
  if (saved.contentHash === incomingHash && previousKey && previousKey !== saved.storageKey) {
    const cleanup = await releaseSupersededDocumentObject({
      organizationId: input.organizationId,
      opportunityId: input.opportunityId,
      documentId: saved.id,
      previousKey,
      actorId: input.actorId,
      simulateCleanupFailure: input.simulateCleanupFailure,
    });
    return { document: input.serialize(saved), cleanup };
  }
  return { document: input.serialize(saved), cleanup: emptyCleanup(false) };
}

export async function diagnoseMissingDocumentBinaries(input: {
  organizationId: string;
  opportunityId: string;
}): Promise<Array<{ documentId: string; displayName: string; reason: "missing_inline" | "object_unavailable" }>> {
  const rows = await prisma.enterpriseTransactionDocument.findMany({
    where: {
      organizationId: input.organizationId,
      opportunityId: input.opportunityId,
      status: DOCUMENT_WORKSPACE_STATUS_ACTIVE,
    },
    select: {
      id: true,
      displayName: true,
      storageKey: true,
      contentBytes: true,
    },
  });
  const store = resolveDocumentObjectStorage();
  const findings: Array<{ documentId: string; displayName: string; reason: "missing_inline" | "object_unavailable" }> = [];
  for (const row of rows) {
    const inline = Boolean(row.contentBytes && row.contentBytes.length > 0);
    if (!inline && !row.storageKey) {
      findings.push({ documentId: row.id, displayName: row.displayName, reason: "missing_inline" });
      continue;
    }
    if (!inline && row.storageKey) {
      if (!store.isAvailable()) {
        findings.push({ documentId: row.id, displayName: row.displayName, reason: "object_unavailable" });
        continue;
      }
      const obj = await store.get({
        organizationId: input.organizationId,
        opportunityId: input.opportunityId,
        storageKey: row.storageKey,
      });
      if (!obj?.bytes?.byteLength) {
        findings.push({ documentId: row.id, displayName: row.displayName, reason: "object_unavailable" });
      }
    }
  }
  return findings;
}

export { DOCUMENT_WORKSPACE_STATUS_UPLOAD_PENDING };
