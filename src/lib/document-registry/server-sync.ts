/**
 * CO-DOC-002 / CO-CHANAKYA-DOCUMENT-STORAGE-009 —
 * Sync Document Registry ↔ durable Postgres Opportunity documents.
 * Small files: inline contentBase64. Large files: metadata + multipart object store.
 */
import { authenticatedJsonFetch, getAccessToken } from "@/lib/api-client";
import { isEnterprisePersistencePrisma } from "@/constants/enterprise-persistence";
import { ETD_INLINE_CONTENT_BYTES_MAX } from "@/constants/enterprise-document-object-storage";
import type { DocumentRegistryRecord } from "@/types/document-registry";
import { clearLegacyIndexedDbDocumentBlobs, getDocumentBlob } from "@/lib/document-registry/blob-store";
import {
  getAllDocumentRegistryRecords,
  mergeDurableDocumentsIntoLocalRegistry,
} from "@/lib/document-registry/store";

type Envelope<T> = {
  success: boolean;
  data?: T;
  error?: { message?: string };
};

export type DocumentRecoveryNotice = {
  documentId: string;
  displayName: string;
  reason: "pending" | "missing_inline" | "object_unavailable";
};

let lastDocumentRecovery: DocumentRecoveryNotice[] = [];

export function consumeDocumentRecoveryNotices(): DocumentRecoveryNotice[] {
  return lastDocumentRecovery;
}

async function fileToBase64(file: Blob): Promise<string | null> {
  try {
    const buf = await file.arrayBuffer();
    if (buf.byteLength === 0 || buf.byteLength > ETD_INLINE_CONTENT_BYTES_MAX) {
      return null;
    }
    let binary = "";
    const bytes = new Uint8Array(buf);
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  } catch {
    return null;
  }
}

async function syncLargeBinaryToServer(input: {
  opportunityId: string;
  dealId?: string | null;
  clientRecordId: string;
  contentBlob: Blob;
  filename?: string;
  throwOnError?: boolean;
  expectedContentVersion?: number | null;
  documentId?: string | null;
}): Promise<{ ok: boolean; contentVersion?: number; id?: string }> {
  const token = getAccessToken();
  if (!token) return { ok: false };
  const form = new FormData();
  form.set("opportunityId", input.opportunityId);
  if (input.dealId) form.set("dealId", input.dealId);
  form.set("clientRecordId", input.clientRecordId);
  if (input.documentId) form.set("documentId", input.documentId);
  if (input.expectedContentVersion != null) {
    form.set("expectedContentVersion", String(input.expectedContentVersion));
  }
  form.set("file", input.contentBlob, input.filename || "document.pdf");
  try {
    const res = await fetch("/api/enterprise-transaction-documents/binary", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: form,
    });
    const body = (await res.json().catch(() => ({}))) as Envelope<{ hasContent?: boolean; contentVersion?: number; id?: string }>;
    if (!res.ok || !body.success || !body.data?.hasContent) {
      if (input.throwOnError) throw new Error(body.error?.message || "Document binary persistence was not confirmed (" + res.status + ").");
      return { ok: false };
    }
    return { ok: true, contentVersion: body.data.contentVersion, id: body.data.id };
  } catch (error) {
    if (input.throwOnError) throw error;
    return { ok: false };
  }
}

/** CO-CHANAKYA-CREDIT-CERTIFICATION-019A — recover pre-009 metadata-only large docs from local blob cache. */
async function backfillMetadataOnlyLargeDocumentsFromLocalBlob(input: {
  opportunityId: string;
  serverItems: Array<Record<string, unknown>>;
}): Promise<number> {
  let pushed = 0;
  for (const item of input.serverItems) {
    const fileSizeBytes =
      typeof item.fileSizeBytes === "number" ? item.fileSizeBytes : 0;
    const hasContent = item.hasContent === true;
    const clientRecordId =
      typeof item.clientRecordId === "string" ? item.clientRecordId : null;
    if (!clientRecordId || fileSizeBytes <= ETD_INLINE_CONTENT_BYTES_MAX) continue;
    if (hasContent) continue;

    const local = getAllDocumentRegistryRecords().find((r) => r.id === clientRecordId);
    if (!local) continue;
    const blobId = local.versions.find((v) => v.isCurrent)?.blobId;
    if (!blobId) continue;
    const blob = await getDocumentBlob(blobId);
    if (!blob || blob.size === 0) continue;

    const stored = await syncLargeBinaryToServer({
      opportunityId: input.opportunityId,
      clientRecordId,
      contentBlob: blob,
      filename: local.originalFilename,
    });
    if (stored.ok) pushed += 1;
  }
  return pushed;
}

/** Best-effort push of a local registry record to Postgres. */
export async function syncDocumentRecordToServer(
  record: DocumentRegistryRecord,
  opts?: {
    opportunityNumber?: string | null;
    contentBlob?: Blob | null;
    throwOnError?: boolean;
    expectedContentVersion?: number | null;
  },
): Promise<boolean> {
  if (typeof window === "undefined") return false;
  if (!isEnterprisePersistencePrisma()) return false;
  if (!getAccessToken()) return false;
  const opportunityId = record.links.opportunityId?.trim();
  if (!opportunityId) return false;

  const blob = opts?.contentBlob ?? null;
  const isLarge = Boolean(blob && blob.size > ETD_INLINE_CONTENT_BYTES_MAX);

  let contentBase64: string | null = null;
  if (blob && !isLarge) {
    contentBase64 = await fileToBase64(blob);
  }

  try {
    const response = await authenticatedJsonFetch("/api/enterprise-transaction-documents", {
      method: "POST",
      body: JSON.stringify({
        opportunityId,
        opportunityNumber: opts?.opportunityNumber ?? null,
        clientRecordId: record.id,
        loanFileId: record.links.loanFileId ?? null,
        contactId: record.links.contactId ?? null,
        customerId: record.links.customerId ?? null,
        participantId: record.links.participantId ?? null,
        participantRole: record.links.participantRole ?? null,
        ownerEntityId: record.links.ownerEntityId ?? record.links.contactId ?? null,
        dealId: record.links.dealId ?? null,
        inboundEmailId: record.links.inboundEmailId ?? null,
        inboundAttachmentId: record.links.inboundAttachmentId ?? null,
        lenderId: record.links.lenderId ?? null,
        documentScope: record.links.documentScope ?? "applicant",
        typeRef: record.typeRef,
        categoryLabel: record.categoryLabel,
        originalFilename: record.originalFilename,
        displayName: record.displayName,
        mimeType: record.mimeType,
        fileSizeBytes: record.fileSizeBytes,
        status: record.status,
        uploadSource: record.uploadSource ?? null,
        uploadedBy: record.uploadedBy,
        verifiedAt: record.verifiedAt ?? null,
        verifiedBy: record.verifiedBy ?? null,
        packageId: record.links.packageId ?? null,
        packageRelativePath: record.links.packageRelativePath ?? null,
        contentBase64,
        expectedContentVersion: opts?.expectedContentVersion ?? null,
      }),
    });
    const result = (await response.json().catch(() => ({}))) as Envelope<{
      id?: string;
      contentVersion?: number;
      hasContent?: boolean;
    }>;
    if (!response.ok || !result.success) {
      if (opts?.throwOnError) throw new Error(result.error?.message || "Document could not be persisted (" + response.status + ").");
      return false;
    }

    if (typeof result.data?.id === "string") record.durableDocumentId = result.data.id;
    if (typeof result.data?.contentVersion === "number") record.version = result.data.contentVersion;
    if (isLarge && blob) {
      const stored = await syncLargeBinaryToServer({
        opportunityId,
        dealId: record.links.dealId,
        clientRecordId: record.id,
        documentId: record.durableDocumentId,
        contentBlob: blob,
        filename: record.originalFilename,
        throwOnError: opts?.throwOnError,
        expectedContentVersion: opts?.expectedContentVersion ?? record.version,
      });
      if (stored.ok) {
        if (stored.id) record.durableDocumentId = stored.id;
        if (stored.contentVersion) record.version = stored.contentVersion;
      }
      return stored.ok;
    }
    return !blob || Boolean(result.data?.hasContent);
  } catch (error) {
    if (opts?.throwOnError) throw error;
    /* non-blocking — local registry remains authoring cache */
    return false;
  }
}

/** Pull durable docs for an Opportunity into local Document Registry (+ restore blobs). */
export async function hydrateDocumentRegistryFromServer(input: {
  opportunityId: string;
  opportunityNumber?: string | null;
}): Promise<number> {
  if (typeof window === "undefined") return 0;
  if (!isEnterprisePersistencePrisma()) return 0;
  if (!getAccessToken()) return 0;
  const opportunityId = input.opportunityId.trim();
  if (!opportunityId) return 0;

  try {
    const res = await authenticatedJsonFetch(
      `/api/enterprise-transaction-documents?opportunityId=${encodeURIComponent(opportunityId)}`,
    );
    const body = (await res.json()) as Envelope<{
      items: Array<Record<string, unknown>>;
      recovery?: { pending: DocumentRecoveryNotice[]; missing: DocumentRecoveryNotice[] };
    }>;
    if (!res.ok || !body.success || !body.data?.items) return 0;
    lastDocumentRecovery = [
      ...(body.data.recovery?.pending ?? []),
      ...(body.data.recovery?.missing ?? []),
    ];

    const restored = await mergeDurableDocumentsIntoLocalRegistry(
      body.data.items as never,
      {
        opportunityId,
        opportunityNumber: input.opportunityNumber,
      },
    );

    await clearLegacyIndexedDbDocumentBlobs();

    await backfillMetadataOnlyLargeDocumentsFromLocalBlob({
      opportunityId,
      serverItems: body.data.items,
    });

    return restored;
  } catch {
    return 0;
  }
}

export async function submitDocumentGovernance(input: {
  action: "rename" | "classify" | "reassign" | "map_lod" | "review";
  opportunityId: string;
  dealId?: string | null;
  documentId: string;
  expectedContentVersion: number;
  displayName?: string;
  typeRef?: string;
  participantId?: string | null;
  documentScope?: string | null;
  lodRequestRef?: string;
  reviewStatus?: string;
  reviewRemarks?: string;
}): Promise<void> {
  const res = await authenticatedJsonFetch("/api/enterprise-transaction-documents/governance", {
    method: "POST",
    body: JSON.stringify(input),
  });
  const body = (await res.json().catch(() => ({}))) as Envelope<unknown>;
  if (!res.ok || !body.success) {
    throw new Error(body.error?.message || "The document change was not saved.");
  }
}

export async function moveDocumentToDeletedOnServer(input: {
  opportunityId: string;
  documentId?: string | null;
  clientRecordId?: string | null;
  dealId?: string | null;
  reason: string;
}): Promise<void> {
  if (typeof window === "undefined") return;
  if (!isEnterprisePersistencePrisma()) return;
  if (!getAccessToken()) return;
  const opportunityId = input.opportunityId.trim();
  const reason = input.reason.trim();
  if (!opportunityId || !reason) return;
  try {
    await authenticatedJsonFetch("/api/document-workspace/refinement-014", {
      method: "POST",
      body: JSON.stringify({
        action: "move_to_deleted",
        opportunityId,
        documentId: input.documentId ?? null,
        clientRecordId: input.clientRecordId ?? null,
        dealId: input.dealId ?? null,
        reason,
      }),
    });
  } catch {
    /* local registry already marked deleted */
  }
}

export async function deleteDocumentRecordOnServer(input: {
  opportunityId: string;
  documentId?: string | null;
  clientRecordId?: string | null;
  dealId?: string | null;
  reason?: string | null;
}): Promise<void> {
  await moveDocumentToDeletedOnServer({
    ...input,
    reason: input.reason?.trim() || "Recoverable deletion",
  });
}
