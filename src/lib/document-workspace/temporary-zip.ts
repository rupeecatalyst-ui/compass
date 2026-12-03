/**
 * Browser-only temporary ZIP download.
 * The ZIP is never written to the Enterprise Document Registry.
 */

import { buildAuthorisedDocumentBinaryUrl } from "@/lib/document-registry/authorised-binary";
import { getAccessToken } from "@/lib/api-client";
import { buildStoreZipBlob, triggerBlobDownload } from "@/lib/document-package/zip";
import {
  assertCompleteZipSelection,
  planDocumentWorkspaceZip,
  type ZipPackageFile,
} from "@/lib/document-workspace/zip-package";
import type { DocumentRegistryRecord } from "@/types/document-registry";

export async function downloadTemporaryDocumentWorkspaceZip(input: {
  records: DocumentRegistryRecord[];
  partyFolder: string;
  filename: string;
}): Promise<
  | { ok: true; manifest: { files: Array<{ documentId: string; versionId: string; version: number; path: string }> } }
  | { ok: false; code: string; missing?: string[] }
> {
  const files: ZipPackageFile[] = [];
  const requestedNames: string[] = [];
  const missing: string[] = [];
  const token = getAccessToken();
  for (const record of input.records) {
    const version = record.versions.find((item) => item.isCurrent) ?? record.versions[0];
    const name = version?.originalFilename || record.originalFilename || record.displayName || "document";
    requestedNames.push(name);
    const opportunityId = record.links.opportunityId?.trim() || "";
    const documentId = record.durableDocumentId || record.id;
    if (!version || !opportunityId || !token) {
      missing.push(name);
      continue;
    }
    const res = await fetch(
      buildAuthorisedDocumentBinaryUrl({
        documentId,
        opportunityId,
        dealId: record.links.dealId,
        disposition: "attachment",
      }),
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (!res.ok) {
      missing.push(name);
      continue;
    }
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (!bytes.byteLength) {
      missing.push(name);
      continue;
    }
    files.push({
      documentId: record.id,
      versionId: version.id,
      versionNumber: version.version,
      partyFolder: input.partyFolder,
      categoryFolder: record.categoryLabel || "Documents",
      filename: name,
      bytes,
    });
  }
  const complete = assertCompleteZipSelection({
    requestedNames,
    retrievedNames: files.map((file) => file.filename),
  });
  if (!complete.ok || missing.length) {
    return { ok: false, code: "INCOMPLETE_ZIP", missing: missing.length ? missing : complete.ok ? [] : complete.missing };
  }
  const planned = planDocumentWorkspaceZip(files);
  if (!planned.ok) return planned;
  const blob = buildStoreZipBlob(planned.entries);
  triggerBlobDownload(blob, input.filename);
  return { ok: true, manifest: planned.manifest };
}
