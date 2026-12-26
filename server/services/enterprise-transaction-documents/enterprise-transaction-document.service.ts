/**
 * CO-DOC-002 / CO-CHANAKYA-DOCUMENT-STORAGE-009 — Durable Opportunity Document Registry.
 * Small files: optional inline contentBytes (≤4MB).
 * Large files: object store via storageKey (postgres blob or Supabase Storage).
 */
import { randomUUID } from "node:crypto";
import { prisma } from "@server/lib/prisma";
import { resolvePilotOrganizationId } from "@server/repositories/ecm/organization.repository";
import { markLodItemsReceivedForDocument } from "@server/services/document-requests/mark-lod-received";
import {
  ETD_INLINE_CONTENT_BYTES_MAX,
  ETD_OBJECT_STORAGE_MAX_BYTES,
} from "@/constants/enterprise-document-object-storage";
import {
  hashDocumentObjectBytes,
  resolveDocumentObjectStorage,
  assertStorageKeyMatchesOpportunity,
} from "@/lib/enterprise-document-object-storage";
import { validateDocumentWorkspaceUpload, isSafeDocumentStorageKey } from "@/lib/document-workspace/file-security";
import { DOCUMENT_WORKSPACE_GENERIC_FILE_REJECTED } from "@/constants/document-workspace-security";
import {
  DOCUMENT_WORKSPACE_INACTIVE_LIFECYCLE_STATUSES,
  DOCUMENT_WORKSPACE_STATUS_ACTIVE,
  DOCUMENT_WORKSPACE_STATUS_DELETED,
  DOCUMENT_WORKSPACE_STATUS_ELIGIBLE_FOR_PURGE,
  DOCUMENT_WORKSPACE_STATUS_SUPERSEDED,
  DOCUMENT_WORKSPACE_STATUS_UPLOAD_PENDING,
} from "@/constants/document-workspace-lifecycle";
import { readWorkspaceGovernance } from "./document-governance";
import {
  diagnoseMissingDocumentBinaries,
  replaceCurrentDocumentBinary,
} from "./replace-current-binary";
import { DOCUMENT_WORKSPACE_MALWARE_STATUS_NOT_CONFIGURED } from "@/constants/document-workspace-lifecycle";
import { DOCUMENT_WORKSPACE_AUDIT_ACTIONS } from "@/constants/document-workspace-audit";
import { DOCUMENT_WORKSPACE_AUDIT_ACTOR_EMPLOYEE } from "@/constants/document-workspace-audit";
import { appendDocumentWorkspaceAuditRequired } from "@server/services/document-workspace/document-workspace-audit.service";
import { moveDocumentToDeletedDocuments } from "@server/services/document-workspace/document-workspace-lifecycle.service";

const ACTIVE_STATUS_FILTER = {
  notIn: [...DOCUMENT_WORKSPACE_INACTIVE_LIFECYCLE_STATUSES],
};

const MAX_CONTENT_BYTES = ETD_INLINE_CONTENT_BYTES_MAX;

function createId() {
  return randomUUID().replace(/-/g, "");
}

export type DurableDocumentInput = {
  opportunityId: string;
  opportunityNumber?: string | null;
  clientRecordId: string;
  loanFileId?: string | null;
  contactId?: string | null;
  customerId?: string | null;
  participantId?: string | null;
  participantRole?: string | null;
  ownerEntityId?: string | null;
  dealId?: string | null;
  inboundEmailId?: string | null;
  inboundAttachmentId?: string | null;
  lenderId?: string | null;
  documentScope?: string | null;
  typeRef: string;
  categoryLabel: string;
  originalFilename: string;
  displayName: string;
  mimeType: string;
  fileSizeBytes: number;
  status?: string;
  uploadSource?: string | null;
  uploadedBy: string;
  verifiedAt?: string | null;
  verifiedBy?: string | null;
  inboundClassificationJson?: Record<string, unknown> | null;
  /** Optimistic concurrency token. Required when replacing a stored binary. */
  expectedContentVersion?: number | null;
  /** base64 content — inlined when under MAX_CONTENT_BYTES; larger → object store */
  contentBase64?: string | null;
};

export type DurableDocumentDto = {
  id: string;
  opportunityId: string;
  opportunityNumber?: string | null;
  clientRecordId?: string | null;
  loanFileId?: string | null;
  contactId?: string | null;
  customerId?: string | null;
  participantId?: string | null;
  participantRole?: string | null;
  ownerEntityId?: string | null;
  dealId?: string | null;
  inboundEmailId?: string | null;
  inboundAttachmentId?: string | null;
  lenderId?: string | null;
  documentScope: string;
  typeRef: string;
  categoryLabel: string;
  originalFilename: string;
  displayName: string;
  mimeType: string;
  fileSizeBytes: number;
  status: string;
  uploadSource?: string | null;
  uploadedBy: string;
  verifiedAt?: string | null;
  verifiedBy?: string | null;
  hasContent: boolean;
  storageKey?: string | null;
  storageProvider?: string | null;
  contentHash?: string | null;
  contentVersion: number;
  contentBase64?: string | null;
  reviewStatus?: string | null;
  reviewRemarks?: string | null;
  availability: "available" | "pending" | "missing";
  cleanup?: {
    previousObjectDeleted: boolean;
    previousObjectRetained: boolean;
    cleanupFailure: boolean;
    cleanupLimitation: string | null;
    idempotent: boolean;
  };
  createdAt: string;
  updatedAt: string;
};

type EtdRow = {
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
  inboundClassificationJson?: unknown;
  createdAt: Date;
  updatedAt: Date;
};

function decodeBase64ToBytes(contentBase64: string): Uint8Array | null {
  const raw = contentBase64.includes(",")
    ? contentBase64.split(",").pop() || ""
    : contentBase64;
  if (!raw) return null;
  const buf = Buffer.from(raw, "base64");
  if (buf.length === 0) return null;
  return Uint8Array.from(buf);
}

function serialize(row: EtdRow): DurableDocumentDto {
  const hasInline = Boolean(row.contentBytes && row.contentBytes.length > 0);
  const hasObject = Boolean(row.storageKey);
  const governance = readWorkspaceGovernance(row.inboundClassificationJson);
  const pending = row.status === DOCUMENT_WORKSPACE_STATUS_UPLOAD_PENDING;
  const availability = pending ? "pending" : hasInline || hasObject ? "available" : "missing";
  return {
    id: row.id,
    opportunityId: row.opportunityId,
    opportunityNumber: row.opportunityNumber,
    clientRecordId: row.clientRecordId,
    loanFileId: row.loanFileId,
    contactId: row.contactId,
    customerId: row.customerId,
    participantId: row.participantId,
    participantRole: row.participantRole,
    ownerEntityId: row.ownerEntityId,
    dealId: row.dealId,
    inboundEmailId: row.inboundEmailId,
    inboundAttachmentId: row.inboundAttachmentId,
    lenderId: row.lenderId,
    documentScope: row.documentScope,
    typeRef: row.typeRef,
    categoryLabel: row.categoryLabel,
    originalFilename: row.originalFilename,
    displayName: row.displayName,
    mimeType: row.mimeType,
    fileSizeBytes: row.fileSizeBytes,
    status: row.status,
    uploadSource: row.uploadSource,
    uploadedBy: row.uploadedBy,
    verifiedAt: row.verifiedAt?.toISOString() ?? null,
    verifiedBy: row.verifiedBy,
    hasContent: hasInline || hasObject,
    contentVersion: row.contentVersion ?? 1,
    contentBase64: null,
    reviewStatus: governance.reviewStatus,
    reviewRemarks: governance.reviewRemarks,
    availability,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toPublicDurableDocumentDto(item: DurableDocumentDto): DurableDocumentDto {
  return {
    ...item,
    storageKey: undefined,
    storageProvider: undefined,
    contentHash: undefined,
    contentBase64: null,
  };
}

function nextContentVersion(row: {
  contentVersion?: number | null;
  contentBytes?: Buffer | Uint8Array | null;
  storageKey?: string | null;
} | null): number {
  if (!row) return 1;
  const hasPriorBinary = Boolean(
    (row.contentBytes && row.contentBytes.length > 0) || row.storageKey,
  );
  const current = Math.max(1, row.contentVersion || 1);
  return hasPriorBinary ? current + 1 : current;
}

async function persistBinaryForDocument(input: {
  organizationId: string;
  documentId: string;
  opportunityId: string;
  mimeType: string;
  bytes: Uint8Array;
  contentVersion: number;
}): Promise<{
  contentBytes?: Uint8Array;
  storageKey?: string;
  storageProvider?: string;
  contentHash: string;
  contentVersion: number;
  clearInline?: boolean;
}> {
  const contentHash = hashDocumentObjectBytes(input.bytes);
  const contentVersion = Math.max(1, input.contentVersion);

  if (input.bytes.byteLength <= MAX_CONTENT_BYTES) {
    return {
      contentBytes: input.bytes,
      contentHash,
      contentVersion,
      clearInline: false,
    };
  }

  if (input.bytes.byteLength > ETD_OBJECT_STORAGE_MAX_BYTES) {
    throw Object.assign(
      new Error(
        `Document exceeds durable object-storage max (${ETD_OBJECT_STORAGE_MAX_BYTES} bytes)`,
      ),
      { code: "OBJECT_TOO_LARGE", statusCode: 413 },
    );
  }

  const store = resolveDocumentObjectStorage();
  if (!store.isAvailable()) {
    throw Object.assign(new Error("Durable object storage is unavailable"), {
      code: "STORAGE_UNAVAILABLE",
      statusCode: 503,
    });
  }

  const put = await store.put({
    organizationId: input.organizationId,
    opportunityId: input.opportunityId,
    documentId: input.documentId,
    version: contentVersion,
    contentHash,
    mimeType: input.mimeType,
    bytes: input.bytes,
  });

  return {
    storageKey: put.storageKey,
    storageProvider: put.storageProvider,
    contentHash,
    contentVersion,
    clearInline: true,
  };
}

export const enterpriseTransactionDocumentService = {
  async upsert(input: DurableDocumentInput): Promise<DurableDocumentDto> {
    const organizationId = await resolvePilotOrganizationId();
    return this.upsertForOrganization(organizationId, input);
  },

  /** CO-WP-INT-002 / multi-org — write against a known organization. */
  async upsertForOrganization(
    organizationId: string,
    input: DurableDocumentInput,
  ): Promise<DurableDocumentDto> {
    let incomingBytes: Uint8Array | null = null;
    if (input.contentBase64) {
      incomingBytes = decodeBase64ToBytes(input.contentBase64);
    }

    const existing = await prisma.enterpriseTransactionDocument.findFirst({
      where: {
        organizationId,
        opportunityId: input.opportunityId,
        OR: [
          { clientRecordId: input.clientRecordId },
          {
            typeRef: input.typeRef,
            originalFilename: input.originalFilename,
            status: { in: [DOCUMENT_WORKSPACE_STATUS_ACTIVE, DOCUMENT_WORKSPACE_STATUS_UPLOAD_PENDING] },
            ...(input.participantId
              ? { participantId: input.participantId }
              : { participantId: null }),
          },
        ],
      },
    });

    const documentId = existing?.id ?? createId();

    if (existing && incomingBytes && incomingBytes.byteLength > 0) {
      const replaced = await replaceCurrentDocumentBinary({
        organizationId,
        opportunityId: input.opportunityId,
        documentId: existing.id,
        bytes: incomingBytes,
        mimeType: input.mimeType,
        filename: input.originalFilename,
        actorId: input.uploadedBy,
        expectedContentVersion: input.expectedContentVersion ?? null,
        uploadSource: input.uploadSource,
        displayName: input.displayName,
        serialize,
      });
      await prisma.enterpriseTransactionDocument.update({
        where: { id: existing.id },
        data: {
          typeRef: input.typeRef,
          categoryLabel: input.categoryLabel,
          participantId: input.participantId ?? existing.participantId,
          participantRole: input.participantRole ?? existing.participantRole,
          ownerEntityId: input.ownerEntityId ?? existing.ownerEntityId,
          dealId: input.dealId ?? existing.dealId,
          documentScope: input.documentScope || existing.documentScope,
          contactId: input.contactId ?? existing.contactId,
          customerId: input.customerId ?? existing.customerId,
          lenderId: input.lenderId ?? existing.lenderId,
        },
      });
      const fresh = await prisma.enterpriseTransactionDocument.findFirst({ where: { id: existing.id } });
      const replacedRow = (fresh ?? existing) as EtdRow;
      await markLodItemsReceivedForDocument({
        organizationId,
        opportunityId: input.opportunityId,
        documentId: replacedRow.id,
        typeRef: replacedRow.typeRef,
        participantId: replacedRow.participantId,
        verifiedAt: replacedRow.verifiedAt,
      });
      return { ...serialize(replacedRow), cleanup: replaced.cleanup };
    }

    let binaryFields: {
      contentBytes?: Uint8Array | null;
      storageKey?: string | null;
      storageProvider?: string | null;
      contentHash?: string | null;
      contentVersion?: number;
    } = {};

    if (incomingBytes && incomingBytes.byteLength > 0) {
      const validation = validateDocumentWorkspaceUpload({
        filename: input.originalFilename,
        declaredMime: input.mimeType,
        byteLength: incomingBytes.byteLength,
        bytes: incomingBytes,
      });
      if (!validation.ok) {
        throw Object.assign(new Error(validation.message || DOCUMENT_WORKSPACE_GENERIC_FILE_REJECTED), {
          statusCode: 422,
          code: "INVALID_FILE",
        });
      }
      input.originalFilename = validation.safeFilename;
      input.mimeType = validation.mimeType;
      const persisted = await persistBinaryForDocument({
        organizationId,
        documentId,
        opportunityId: input.opportunityId,
        mimeType: input.mimeType,
        bytes: incomingBytes,
        contentVersion: nextContentVersion(existing),
      });
      binaryFields = {
        contentHash: persisted.contentHash,
        contentVersion: persisted.contentVersion,
        ...(persisted.clearInline
          ? {
              contentBytes: null,
              storageKey: persisted.storageKey ?? null,
              storageProvider: persisted.storageProvider ?? null,
            }
          : {
              contentBytes: persisted.contentBytes,
            }),
      };
    }

    if (!existing && !String(input.categoryLabel || "").trim()) {
      throw Object.assign(new Error("A document category is required."), {
        statusCode: 400,
        code: "VALIDATION",
      });
    }

    const data = {
      opportunityId: input.opportunityId,
      opportunityNumber: input.opportunityNumber ?? null,
      clientRecordId: input.clientRecordId,
      loanFileId: input.loanFileId ?? null,
      contactId: input.contactId ?? null,
      customerId: input.customerId ?? null,
      participantId: input.participantId ?? null,
      participantRole: input.participantRole ?? null,
      ownerEntityId: input.ownerEntityId ?? null,
      dealId: input.dealId ?? null,
      inboundEmailId: input.inboundEmailId ?? null,
      inboundAttachmentId: input.inboundAttachmentId ?? null,
      lenderId: input.lenderId ?? null,
      documentScope: input.documentScope || "applicant",
      typeRef: input.typeRef,
      categoryLabel: input.categoryLabel,
      originalFilename: input.originalFilename || "document",
      displayName: input.displayName || input.originalFilename || "document",
      mimeType: input.mimeType || "application/octet-stream",
      fileSizeBytes: input.fileSizeBytes ?? incomingBytes?.byteLength ?? 0,
      status: existing
        ? existing.status === DOCUMENT_WORKSPACE_STATUS_UPLOAD_PENDING
          ? DOCUMENT_WORKSPACE_STATUS_UPLOAD_PENDING
          : existing.status
        : incomingBytes && incomingBytes.byteLength > 0
          ? DOCUMENT_WORKSPACE_STATUS_ACTIVE
          : DOCUMENT_WORKSPACE_STATUS_UPLOAD_PENDING,
      uploadSource: input.uploadSource ?? null,
      uploadedBy: input.uploadedBy,
      verifiedAt: existing ? undefined : null,
      verifiedBy: existing ? undefined : null,
      malwareScanStatus: DOCUMENT_WORKSPACE_MALWARE_STATUS_NOT_CONFIGURED,
      inboundClassificationJson: input.inboundClassificationJson ?? undefined,
      ...binaryFields,
    };

    const row = existing
      ? await prisma.$transaction(async (tx) => {
          const updated = await tx.enterpriseTransactionDocument.update({
            where: { id: existing.id },
            data: data as Parameters<
              typeof prisma.enterpriseTransactionDocument.update
            >[0]["data"],
          });
          if (incomingBytes && incomingBytes.byteLength > 0) {
            await appendDocumentWorkspaceAuditRequired(
              {
                organizationId,
                actorType: DOCUMENT_WORKSPACE_AUDIT_ACTOR_EMPLOYEE,
                actorId: input.uploadedBy,
                action: DOCUMENT_WORKSPACE_AUDIT_ACTIONS.DOCUMENT_REPLACED,
                documentId: updated.id,
                contentVersion: updated.contentVersion,
                contactId: updated.contactId,
                opportunityId: updated.opportunityId,
                dealId: updated.dealId,
                sourceChannel: input.uploadSource || "employee_upload",
                metadata: { priorContentVersion: existing.contentVersion },
              },
              tx,
            );
          }
          return updated;
        })
      : await prisma.$transaction(async (tx) => {
          const created = await tx.enterpriseTransactionDocument.create({
            data: {
              id: documentId,
              organizationId,
              ...data,
            } as Parameters<typeof prisma.enterpriseTransactionDocument.create>[0]["data"],
          });
          if (created.status === DOCUMENT_WORKSPACE_STATUS_ACTIVE) {
            await appendDocumentWorkspaceAuditRequired(
              {
                organizationId,
                actorType: DOCUMENT_WORKSPACE_AUDIT_ACTOR_EMPLOYEE,
                actorId: input.uploadedBy,
                action:
                  input.uploadSource === "customer_portal"
                    ? DOCUMENT_WORKSPACE_AUDIT_ACTIONS.CUSTOMER_PORTAL_UPLOAD
                    : input.uploadSource === "email"
                      ? DOCUMENT_WORKSPACE_AUDIT_ACTIONS.INBOUND_EMAIL_ACCEPTED
                      : DOCUMENT_WORKSPACE_AUDIT_ACTIONS.DOCUMENT_UPLOADED,
                documentId: created.id,
                contentVersion: created.contentVersion,
                contactId: created.contactId,
                opportunityId: created.opportunityId,
                dealId: created.dealId,
                sourceChannel: input.uploadSource || "employee_upload",
              },
              tx,
            );
          }
          return created;
        });

    const saved = serialize(row as EtdRow);
    if (saved.status === DOCUMENT_WORKSPACE_STATUS_ACTIVE) {
      await markLodItemsReceivedForDocument({
        organizationId,
        opportunityId: saved.opportunityId,
        documentId: saved.id,
        typeRef: saved.typeRef,
        participantId: saved.participantId,
        verifiedAt: saved.verifiedAt ? new Date(saved.verifiedAt) : null,
      });
    }
    return saved;
  },

  /**
   * Attach / replace durable binary for an existing Opportunity document.
   * Used by multipart large-file upload (avoids giant JSON base64 bodies).
   */
  async putBinaryForOrganization(input: {
    organizationId: string;
    opportunityId: string;
    clientRecordId?: string | null;
    documentId?: string | null;
    mimeType?: string | null;
    filename?: string | null;
    bytes: Uint8Array;
    actorId?: string | null;
    expectedContentVersion?: number | null;
    simulateCleanupFailure?: boolean;
    failBeforeCommit?: boolean;
    failStorageWrite?: boolean;
    corruptReadBack?: boolean;
  }): Promise<DurableDocumentDto> {
    const row = await prisma.enterpriseTransactionDocument.findFirst({
      where: {
        organizationId: input.organizationId,
        opportunityId: input.opportunityId,
        status: {
          notIn: [
            DOCUMENT_WORKSPACE_STATUS_DELETED,
            DOCUMENT_WORKSPACE_STATUS_ELIGIBLE_FOR_PURGE,
            DOCUMENT_WORKSPACE_STATUS_SUPERSEDED,
          ],
        },
        ...(input.documentId
          ? { id: input.documentId }
          : input.clientRecordId
            ? { clientRecordId: input.clientRecordId }
            : { id: "__missing__" }),
      },
    });
    if (!row) {
      throw Object.assign(new Error("Document not found for opportunity"), {
        code: "DOCUMENT_NOT_FOUND",
        statusCode: 404,
      });
    }
    const replaced = await replaceCurrentDocumentBinary({
      organizationId: input.organizationId,
      opportunityId: input.opportunityId,
      documentId: row.id,
      bytes: input.bytes,
      mimeType: input.mimeType || row.mimeType,
      filename: input.filename || row.originalFilename,
      actorId: input.actorId || row.uploadedBy,
      expectedContentVersion: input.expectedContentVersion ?? null,
      uploadSource: row.uploadSource,
      displayName: row.displayName,
      simulateCleanupFailure: input.simulateCleanupFailure,
      failBeforeCommit: input.failBeforeCommit,
      failStorageWrite: input.failStorageWrite,
      corruptReadBack: input.corruptReadBack,
      serialize,
    });
    await markLodItemsReceivedForDocument({
      organizationId: input.organizationId,
      opportunityId: input.opportunityId,
      documentId: replaced.document.id,
      typeRef: replaced.document.typeRef,
      participantId: replaced.document.participantId,
      verifiedAt: replaced.document.verifiedAt ? new Date(replaced.document.verifiedAt) : null,
    });
    return { ...replaced.document, cleanup: replaced.cleanup };
  },

  async listRecoveryForOrganization(organizationId: string, opportunityId: string) {
    const pending = await prisma.enterpriseTransactionDocument.findMany({
      where: {
        organizationId,
        opportunityId,
        status: DOCUMENT_WORKSPACE_STATUS_UPLOAD_PENDING,
      },
      select: { id: true, displayName: true, originalFilename: true },
      take: 100,
    });
    const missing = await diagnoseMissingDocumentBinaries({ organizationId, opportunityId });
    return {
      pending: pending.map((row) => ({
        documentId: row.id,
        displayName: row.displayName || row.originalFilename,
        reason: "pending" as const,
      })),
      missing,
    };
  },

  async listByOpportunity(
    opportunityId: string,
    opts?: { includeContent?: boolean },
  ): Promise<DurableDocumentDto[]> {
    const organizationId = await resolvePilotOrganizationId();
    return this.listByOpportunityForOrganization(organizationId, opportunityId, opts);
  },

  async listByOpportunityForOrganization(
    organizationId: string,
    opportunityId: string,
    opts?: { includeContent?: boolean },
  ): Promise<DurableDocumentDto[]> {
    void opts;
    const rows = await prisma.enterpriseTransactionDocument.findMany({
      where: {
        organizationId,
        opportunityId,
        status: ACTIVE_STATUS_FILTER,
      },
      orderBy: { updatedAt: "desc" },
      take: 500,
    });
    return rows.map((r) => serialize(r as EtdRow));
  },

  /**
   * Resolve durable bytes for one authorized Opportunity document.
   * Inline contentBytes first; else object store via storageKey.
   */
  async resolveBinaryForOrganization(input: {
    organizationId: string;
    opportunityId: string;
    documentId: string;
  }): Promise<{
    bytes: Uint8Array | null;
    mimeType: string;
    contentHash: string | null;
    contentVersion: number;
    source: "inline" | "object_store" | "none";
  }> {
    const row = await prisma.enterpriseTransactionDocument.findFirst({
      where: {
        organizationId: input.organizationId,
        opportunityId: input.opportunityId,
        id: input.documentId,
        status: ACTIVE_STATUS_FILTER,
      },
    });
    if (!row) {
      return {
        bytes: null,
        mimeType: "application/octet-stream",
        contentHash: null,
        contentVersion: 1,
        source: "none",
      };
    }

    if (row.contentBytes && row.contentBytes.length > 0) {
      return {
        bytes: Uint8Array.from(row.contentBytes),
        mimeType: row.mimeType,
        contentHash: row.contentHash,
        contentVersion: row.contentVersion ?? 1,
        source: "inline",
      };
    }

    if (row.storageKey) {
      if (
        !isSafeDocumentStorageKey(row.storageKey) ||
        !assertStorageKeyMatchesOpportunity(
          row.storageKey,
          input.organizationId,
          input.opportunityId,
        )
      ) {
        return {
          bytes: null,
          mimeType: row.mimeType,
          contentHash: row.contentHash,
          contentVersion: row.contentVersion ?? 1,
          source: "none",
        };
      }
      const store = resolveDocumentObjectStorage();
      const obj = await store.get({
        organizationId: input.organizationId,
        opportunityId: input.opportunityId,
        storageKey: row.storageKey,
      });
      if (obj?.bytes?.byteLength) {
        return {
          bytes: obj.bytes,
          mimeType: obj.mimeType || row.mimeType,
          contentHash: obj.contentHash || row.contentHash,
          contentVersion: row.contentVersion ?? 1,
          source: "object_store",
        };
      }
    }

    return {
      bytes: null,
      mimeType: row.mimeType,
      contentHash: row.contentHash,
      contentVersion: row.contentVersion ?? 1,
      source: "none",
    };
  },

  /** Recoverable deletion — binaries retained. Prefer employee lifecycle with a reason. */
  async softDeleteForOrganization(input: {
    organizationId: string;
    opportunityId: string;
    documentId: string;
    reason?: string;
    actorUserId?: string;
  }): Promise<boolean> {
    try {
      await moveDocumentToDeletedDocuments({
        organizationId: input.organizationId,
        opportunityId: input.opportunityId,
        documentId: input.documentId,
        actorUserId: input.actorUserId || "system",
        actorRole: "MANAGER",
        reason: input.reason?.trim() || "System recoverable deletion",
        actorType: DOCUMENT_WORKSPACE_AUDIT_ACTOR_EMPLOYEE,
        trustedInternal: true,
      });
      return true;
    } catch (err) {
      const status = Number((err as { statusCode?: number }).statusCode) || 0;
      if (status === 404) return false;
      throw err;
    }
  },
};
