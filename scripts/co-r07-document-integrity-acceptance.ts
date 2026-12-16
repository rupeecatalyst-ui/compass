/**
 * R07 disposable acceptance. Synthetic rows only. No customer documents and no email send.
 * DATABASE_URL is set to the local disposable database before Prisma loads.
 */
import { randomUUID } from "node:crypto";

process.env.DATABASE_URL = "postgresql://postgres@127.0.0.1:54329/r06_commercial_test";
process.env.DIRECT_URL = process.env.DATABASE_URL;
process.env.ENTERPRISE_PERSISTENCE_MODE = "prisma";
process.env.NEXT_PUBLIC_ENTERPRISE_PERSISTENCE_MODE = "prisma";
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  process.env.JWT_SECRET = "r07c-disposable-jwt-secret-value-32";
}
if (!process.env.JWT_REFRESH_SECRET || process.env.JWT_REFRESH_SECRET.length < 32) {
  process.env.JWT_REFRESH_SECRET = "r07c-disposable-refresh-secret-value";
}

type Result = { id: string; layer: string; status: "pass" | "fail" | "blocked"; detail: string };
const results: Result[] = [];

function record(id: string, layer: string, ok: boolean, detail: string) {
  results.push({ id, layer, status: ok ? "pass" : "fail", detail });
}

function note(id: string, layer: string, status: Result["status"], detail: string) {
  results.push({ id, layer, status, detail });
}

async function pureTests() {
  const { assertCompleteZipSelection, planDocumentWorkspaceZip } = await import(
    "../src/lib/document-workspace/zip-package"
  );
  const incomplete = assertCompleteZipSelection({
    requestedNames: ["a.pdf", "b.pdf"],
    retrievedNames: ["a.pdf"],
  });
  record("36", "function", !incomplete.ok && incomplete.missing.includes("b.pdf"), "missing file fails the ZIP closed");
  const planned = planDocumentWorkspaceZip([
    {
      documentId: "1",
      versionId: "v",
      versionNumber: 1,
      partyFolder: "../secret",
      categoryFolder: "KYC",
      filename: "a.pdf",
      bytes: Uint8Array.from([1]),
    },
    {
      documentId: "2",
      versionId: "v2",
      versionNumber: 1,
      partyFolder: "Borrower",
      categoryFolder: "KYC",
      filename: "a.pdf",
      bytes: Uint8Array.from([2]),
    },
  ]);
  record(
    "35-37",
    "function",
    planned.ok && planned.entries.every((entry) => !entry.path.includes("..")) && new Set(planned.entries.map((entry) => entry.path)).size === planned.entries.length,
    planned.ok ? planned.entries.map((entry) => entry.path).join(" | ") : "plan failed",
  );

  const { documentWorkspaceHttpError, capabilityAllowed } = await import(
    "../src/lib/document-workspace/access-decision"
  );
  const persistence = documentWorkspaceHttpError({ statusCode: 503, code: "PERSISTENCE_REQUIRED" });
  const conflict = documentWorkspaceHttpError({ statusCode: 409, code: "STALE_VERSION" });
  record("67-map", "function", persistence.status === 503 && persistence.code === "PERSISTENCE_REQUIRED", `${persistence.status} ${persistence.code}`);
  record("20-map", "function", conflict.status === 409 && conflict.code === "STALE_VERSION", conflict.message);
  record(
    "policy",
    "function",
    !capabilityAllowed("VIEWER", "upload") && capabilityAllowed("VIEWER", "download") && !capabilityAllowed("VIEWER", "replace") && capabilityAllowed("ANALYST", "upload") && capabilityAllowed("ANALYST", "replace") && !capabilityAllowed("ANALYST", "delete"),
    "viewer reads only; analyst uploads and replaces; analyst cannot delete",
  );

  const { shouldInlinePreview, validateDocumentWorkspaceUpload } = await import(
    "../src/lib/document-workspace/file-security"
  );
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const docx = Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0]);
  record("27", "function", shouldInlinePreview({ filename: "a.pdf", mimeType: "application/pdf" }), "pdf previewable");
  record("28", "function", shouldInlinePreview({ filename: "a.png", mimeType: "image/png" }), "png previewable");
  record("29", "function", !shouldInlinePreview({ filename: "a.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }), "docx download only");
  record("30", "function", !shouldInlinePreview({ filename: "a.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), "xlsx download only");
  const pngOk = validateDocumentWorkspaceUpload({ filename: "a.png", declaredMime: "image/png", byteLength: png.length, bytes: png });
  const docxOk = validateDocumentWorkspaceUpload({
    filename: "a.docx",
    declaredMime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    byteLength: docx.length,
    bytes: docx,
  });
  const exe = validateDocumentWorkspaceUpload({
    filename: "bad.exe",
    declaredMime: "application/octet-stream",
    byteLength: 4,
    bytes: Uint8Array.from([0x4d, 0x5a, 0, 0]),
  });
  record("3-4", "function", pngOk.ok && docxOk.ok && !exe.ok, `png ${pngOk.ok} docx ${docxOk.ok} exe ${exe.ok ? "accepted" : exe.code}`);

  const { deriveOpportunityDocumentReadiness } = await import("../src/lib/document-requests/readiness");
  const empty = deriveOpportunityDocumentReadiness([]);
  record("52", "function", empty.completionPct === 0 && empty.label === "LOD not generated", empty.label);
  const { decidePermanentPurge } = await import("../src/lib/document-workspace/lifecycle-decision");
  record("65", "function", decidePermanentPurge().code === "PURGE_NOT_AUTHORISED", decidePermanentPurge().code);

  const { memoryDocumentObjectStorage, clearMemoryDocumentObjectStorage } = await import(
    "../src/lib/enterprise-document-object-storage/memory-adapter"
  );
  clearMemoryDocumentObjectStorage();
  const put = await memoryDocumentObjectStorage.put({
    organizationId: "org",
    opportunityId: "opp",
    documentId: "doc",
    version: 1,
    contentHash: "abc",
    mimeType: "application/pdf",
    bytes: Uint8Array.from([1, 2, 3, 4]),
  });
  const wrong = await memoryDocumentObjectStorage.deleteExact({
    organizationId: "other",
    opportunityId: "opp",
    documentId: "doc",
    storageKey: put.storageKey,
  });
  const right = await memoryDocumentObjectStorage.deleteExact({
    organizationId: "org",
    opportunityId: "opp",
    documentId: "doc",
    storageKey: put.storageKey,
  });
  record("adapter-memory", "adapter", !wrong.deleted && wrong.reason === "KEY_CONTEXT" && right.deleted, `${wrong.reason} / ${right.deleted}`);

  const originalFetch = globalThis.fetch;
  process.env.SUPABASE_URL = "http://127.0.0.1:9";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "r07c-isolated-adapter-key";
  const calls: string[] = [];
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    calls.push(`${init?.method || "GET"} ${String(url)}`);
    return new Response("{}", { status: init?.method === "DELETE" ? 200 : 404 });
  }) as typeof fetch;
  const { supabaseDocumentObjectStorage } = await import(
    "../src/lib/enterprise-document-object-storage/supabase-storage-adapter"
  );
  const denied = await supabaseDocumentObjectStorage.deleteExact({
    organizationId: "org",
    opportunityId: "opp",
    documentId: "doc",
    storageKey: "etd/other/opp/doc/v1/hash",
  });
  const allowed = await supabaseDocumentObjectStorage.deleteExact({
    organizationId: "org",
    opportunityId: "opp",
    documentId: "doc",
    storageKey: "etd/org/opp/doc/v1/hash",
  });
  globalThis.fetch = originalFetch;
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  record(
    "supabase-adapter",
    "adapter",
    !denied.deleted && denied.reason === "KEY_CONTEXT" && allowed.deleted && calls.some((call) => call.startsWith("DELETE ")),
    "adapter-level only; live Supabase was not used",
  );
}

function pdf(label: string): Uint8Array {
  return Uint8Array.from(Buffer.from(`%PDF-1.4\n${label}\n%%EOF\n`));
}

async function databaseTests() {
  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient();
  const { enterpriseTransactionDocumentService } = await import(
    "../server/services/enterprise-transaction-documents/enterprise-transaction-document.service"
  );
  const { applyDocumentGovernance } = await import(
    "../server/services/enterprise-transaction-documents/document-governance"
  );
  const { hashDocumentObjectBytes } = await import("../src/lib/enterprise-document-object-storage/hash-bytes");
  const { ETD_INLINE_CONTENT_BYTES_MAX } = await import("../src/constants/enterprise-document-object-storage");
  const { listEdieDocumentTypeOptions } = await import("../src/lib/document-requests/resolve-program-lod");
  const run = randomUUID().slice(0, 8);
  const actor = "r07c-synthetic";
  let orgId = "";
  let otherOrgId = "";
  let opportunityId = "";

  const cleanup = async () => {
    if (!orgId && !otherOrgId) return;
    const orgs = [orgId, otherOrgId].filter(Boolean);
    await prisma.enterpriseDocumentObjectBlob.deleteMany({ where: { organizationId: { in: orgs } } });
    await prisma.enterpriseRegistryAttachment.deleteMany({ where: { organizationId: { in: orgs }, uploadedBy: actor } });
    await prisma.enterpriseDocumentWorkspaceAuditEvent.deleteMany({ where: { organizationId: { in: orgs } } });
    await prisma.enterpriseTransactionDocument.deleteMany({ where: { organizationId: { in: orgs } } });
    await prisma.enterpriseOpportunity.deleteMany({ where: { organizationId: { in: orgs } } });
    await prisma.organization.deleteMany({ where: { id: { in: orgs } } });
  };

  try {
    await cleanup();
    const org = await prisma.organization.create({ data: { slug: `r07c-${run}`, name: `R07C ${run}` } });
    const other = await prisma.organization.create({ data: { slug: `r07c-other-${run}`, name: `R07C other ${run}` } });
    orgId = org.id;
    otherOrgId = other.id;
    const opportunity = await prisma.enterpriseOpportunity.create({
      data: {
        organizationId: org.id,
        opportunityNumber: `R07C-${run}`,
        productFamily: "lending",
        requirementStage: "requirement_captured",
        stageEnteredAt: new Date(),
      },
    });
    opportunityId = opportunity.id;
    const otherOpportunity = await prisma.enterpriseOpportunity.create({
      data: {
        organizationId: other.id,
        opportunityNumber: `R07C-O-${run}`,
        productFamily: "lending",
        requirementStage: "requirement_captured",
        stageEnteredAt: new Date(),
      },
    });

    const created = await enterpriseTransactionDocumentService.upsertForOrganization(org.id, {
      opportunityId,
      clientRecordId: `r07c-inline-${run}`,
      typeRef: "doc:r07c",
      categoryLabel: "R07C",
      originalFilename: "inline.pdf",
      displayName: "inline.pdf",
      mimeType: "application/pdf",
      fileSizeBytes: pdf("v1").byteLength,
      uploadedBy: actor,
      contentBase64: Buffer.from(pdf("v1")).toString("base64"),
    });
    const stored = await prisma.enterpriseTransactionDocument.findUnique({ where: { id: created.id } });
    const read = await enterpriseTransactionDocumentService.resolveBinaryForOrganization({
      organizationId: org.id,
      opportunityId,
      documentId: created.id,
    });
    record(
      "1",
      "service",
      created.availability === "available" && stored?.contentHash === hashDocumentObjectBytes(pdf("v1")) && read.source === "inline",
      `version ${created.contentVersion} source ${read.source}`,
    );

    const replaced = await enterpriseTransactionDocumentService.putBinaryForOrganization({
      organizationId: org.id,
      opportunityId,
      documentId: created.id,
      bytes: pdf("v2"),
      mimeType: "application/pdf",
      filename: "inline-v2.pdf",
      actorId: actor,
      expectedContentVersion: created.contentVersion,
    });
    const read2 = await enterpriseTransactionDocumentService.resolveBinaryForOrganization({
      organizationId: org.id,
      opportunityId,
      documentId: created.id,
    });
    record(
      "15-17-26",
      "service",
      replaced.contentVersion === created.contentVersion + 1 &&
        hashDocumentObjectBytes(read2.bytes || new Uint8Array()) === hashDocumentObjectBytes(pdf("v2")) &&
        replaced.verifiedAt == null &&
        Boolean(replaced.cleanup?.previousObjectDeleted) === false,
      `version ${replaced.contentVersion} verified ${replaced.verifiedAt ?? "cleared"}`,
    );

    let staleRejected = false;
    try {
      await enterpriseTransactionDocumentService.putBinaryForOrganization({
        organizationId: org.id,
        opportunityId,
        documentId: created.id,
        bytes: pdf("stale"),
        mimeType: "application/pdf",
        filename: "stale.pdf",
        actorId: actor,
        expectedContentVersion: created.contentVersion,
      });
    } catch (error) {
      staleRejected = (error as { code?: string }).code === "STALE_VERSION";
    }
    const afterStale = await enterpriseTransactionDocumentService.resolveBinaryForOrganization({
      organizationId: org.id,
      opportunityId,
      documentId: created.id,
    });
    record(
      "20",
      "service",
      staleRejected && hashDocumentObjectBytes(afterStale.bytes || new Uint8Array()) === hashDocumentObjectBytes(pdf("v2")),
      staleRejected ? "stale rejected and v2 remains" : "stale was accepted",
    );

    const duplicate = await enterpriseTransactionDocumentService.putBinaryForOrganization({
      organizationId: org.id,
      opportunityId,
      documentId: created.id,
      bytes: pdf("v2"),
      mimeType: "application/pdf",
      filename: "inline-v2.pdf",
      actorId: actor,
      expectedContentVersion: created.contentVersion,
    });
    record("22", "service", duplicate.cleanup?.idempotent === true && duplicate.contentVersion === replaced.contentVersion, `version ${duplicate.contentVersion}`);

    let rolledBack = false;
    try {
      await enterpriseTransactionDocumentService.putBinaryForOrganization({
        organizationId: org.id,
        opportunityId,
        documentId: created.id,
        bytes: pdf("rollback"),
        mimeType: "application/pdf",
        filename: "rollback.pdf",
        actorId: actor,
        expectedContentVersion: replaced.contentVersion,
        failBeforeCommit: true,
      });
    } catch {
      rolledBack = true;
    }
    const afterRollback = await enterpriseTransactionDocumentService.resolveBinaryForOrganization({
      organizationId: org.id,
      opportunityId,
      documentId: created.id,
    });
    record(
      "18-19",
      "service",
      rolledBack && hashDocumentObjectBytes(afterRollback.bytes || new Uint8Array()) === hashDocumentObjectBytes(pdf("v2")),
      "forced rollback left v2",
    );

    const big = new Uint8Array(ETD_INLINE_CONTENT_BYTES_MAX + 64);
    big.set(pdf("object-v1"), 0);
    const big2 = new Uint8Array(ETD_INLINE_CONTENT_BYTES_MAX + 96);
    big2.set(pdf("object-v2"), 0);
    const objectDoc = await enterpriseTransactionDocumentService.upsertForOrganization(org.id, {
      opportunityId,
      clientRecordId: `r07c-object-${run}`,
      typeRef: "doc:r07c-object",
      categoryLabel: "R07C",
      originalFilename: "object.pdf",
      displayName: "object.pdf",
      mimeType: "application/pdf",
      fileSizeBytes: big.byteLength,
      uploadedBy: actor,
      contentBase64: Buffer.from(big).toString("base64"),
    });
    const objectRow = await prisma.enterpriseTransactionDocument.findUnique({ where: { id: objectDoc.id } });
    const orphanKey = `etd/${org.id}/${opportunityId}/${objectDoc.id}/v9/orphan`;
    await prisma.enterpriseDocumentObjectBlob.create({
      data: {
        storageKey: orphanKey,
        organizationId: org.id,
        opportunityId,
        documentId: objectDoc.id,
        contentVersion: 9,
        contentHash: "orphan",
        mimeType: "application/pdf",
        byteLength: 4,
        contentBytes: Buffer.from(pdf("orphan")),
      },
    });
    await prisma.enterpriseRegistryAttachment.create({
      data: {
        organizationId: org.id,
        registryModule: "document",
        entityId: objectDoc.id,
        fileName: "referenced.pdf",
        storageKey: objectRow?.storageKey || "missing",
        uploadedBy: actor,
      },
    });
    const objectReplace = await enterpriseTransactionDocumentService.putBinaryForOrganization({
      organizationId: org.id,
      opportunityId,
      documentId: objectDoc.id,
      bytes: big2,
      mimeType: "application/pdf",
      filename: "object-v2.pdf",
      actorId: actor,
      expectedContentVersion: objectDoc.contentVersion,
    });
    const oldBlob = await prisma.enterpriseDocumentObjectBlob.findUnique({ where: { storageKey: objectRow?.storageKey || "" } });
    const orphan = await prisma.enterpriseDocumentObjectBlob.findUnique({ where: { storageKey: orphanKey } });
    const objectRead = await enterpriseTransactionDocumentService.resolveBinaryForOrganization({
      organizationId: org.id,
      opportunityId,
      documentId: objectDoc.id,
    });
    record(
      "2-16-24-25",
      "service",
      objectRead.source === "object_store" &&
        hashDocumentObjectBytes(objectRead.bytes || new Uint8Array()) === hashDocumentObjectBytes(big2) &&
        Boolean(oldBlob) &&
        objectReplace.cleanup?.previousObjectDeleted === false &&
        objectReplace.cleanup?.cleanupLimitation === "REFERENCED" &&
        Boolean(orphan),
      `cleanup ${objectReplace.cleanup?.cleanupLimitation} oldBlob ${Boolean(oldBlob)} orphan ${Boolean(orphan)}`,
    );

    await prisma.enterpriseRegistryAttachment.deleteMany({ where: { organizationId: org.id, uploadedBy: actor } });
    const cleanupFail = await enterpriseTransactionDocumentService.putBinaryForOrganization({
      organizationId: org.id,
      opportunityId,
      documentId: objectDoc.id,
      bytes: new Uint8Array(ETD_INLINE_CONTENT_BYTES_MAX + 80).fill(0).map((value, index) => (index < 8 ? pdf("object-v3")[index] || 0 : value)),
      mimeType: "application/pdf",
      filename: "object-v3.pdf",
      actorId: actor,
      expectedContentVersion: objectReplace.contentVersion,
      simulateCleanupFailure: true,
    });
    record(
      "23",
      "service",
      cleanupFail.availability === "available" && cleanupFail.cleanup?.cleanupFailure === true && cleanupFail.contentVersion === objectReplace.contentVersion + 1,
      `version ${cleanupFail.contentVersion} failure ${cleanupFail.cleanup?.cleanupFailure}`,
    );

    let invalidRejected = false;
    try {
      await enterpriseTransactionDocumentService.upsertForOrganization(org.id, {
        opportunityId,
        clientRecordId: `r07c-bad-${run}`,
        typeRef: "doc:r07c",
        categoryLabel: "R07C",
        originalFilename: "bad.exe",
        displayName: "bad.exe",
        mimeType: "application/octet-stream",
        fileSizeBytes: 4,
        uploadedBy: actor,
        contentBase64: Buffer.from([0x4d, 0x5a, 0, 0]).toString("base64"),
      });
    } catch (error) {
      invalidRejected = (error as { code?: string }).code === "INVALID_FILE";
    }
    const badCount = await prisma.enterpriseTransactionDocument.count({
      where: { organizationId: org.id, clientRecordId: `r07c-bad-${run}` },
    });
    record("7", "service", invalidRejected && badCount === 0, `rejected ${invalidRejected} rows ${badCount}`);

    const pending = await enterpriseTransactionDocumentService.upsertForOrganization(org.id, {
      opportunityId,
      clientRecordId: `r07c-pending-${run}`,
      typeRef: "doc:r07c-pending",
      categoryLabel: "R07C",
      originalFilename: "pending.pdf",
      displayName: "pending.pdf",
      mimeType: "application/pdf",
      fileSizeBytes: ETD_INLINE_CONTENT_BYTES_MAX + 10,
      uploadedBy: actor,
    });
    const activeList = await enterpriseTransactionDocumentService.listByOpportunityForOrganization(org.id, opportunityId);
    const recovery = await enterpriseTransactionDocumentService.listRecoveryForOrganization(org.id, opportunityId);
    record(
      "10",
      "service",
      pending.status === "upload_pending" && !activeList.some((row) => row.id === pending.id) && recovery.pending.some((row) => row.documentId === pending.id),
      pending.status,
    );
    const promoted = await enterpriseTransactionDocumentService.putBinaryForOrganization({
      organizationId: org.id,
      opportunityId,
      documentId: pending.id,
      bytes: pdf("promoted"),
      mimeType: "application/pdf",
      filename: "pending.pdf",
      actorId: actor,
      expectedContentVersion: pending.contentVersion,
    });
    record("11", "service", promoted.availability === "available" && promoted.status === "active", promoted.availability);

    const renamed = await applyDocumentGovernance({
      organizationId: org.id,
      opportunityId,
      documentId: created.id,
      actorId: actor,
      expectedContentVersion: replaced.contentVersion,
      action: "rename",
      displayName: "Customer statement",
    });
    const renamedRow = await prisma.enterpriseTransactionDocument.findUnique({ where: { id: created.id } });
    record(
      "39",
      "service",
      renamed.displayName === "Customer statement" && renamed.originalFilename === "inline-v2.pdf" && renamed.contentVersion === replaced.contentVersion,
      `${renamed.displayName} / ${renamedRow?.contentHash === stored?.contentHash ? "hash changed" : "hash kept"}`,
    );
    const typeRef = listEdieDocumentTypeOptions().find((item) => item.typeRef && !item.typeRef.includes("unclassified"))?.typeRef;
    if (!typeRef) {
      note("40", "service", "blocked", "No EDIE type was available in the catalog");
    } else {
      const classified = await applyDocumentGovernance({
        organizationId: org.id,
        opportunityId,
        documentId: created.id,
        actorId: actor,
        expectedContentVersion: renamed.contentVersion,
        action: "classify",
        typeRef,
      });
      record("40-46", "service", classified.typeRef === typeRef && classified.verifiedAt == null, classified.typeRef);
      const received = await applyDocumentGovernance({
        organizationId: org.id,
        opportunityId,
        documentId: created.id,
        actorId: actor,
        expectedContentVersion: classified.contentVersion,
        action: "review",
        reviewStatus: "received",
      });
      record("47-48", "service", received.verifiedAt == null, "received did not set verifiedAt");
      const accepted = await applyDocumentGovernance({
        organizationId: org.id,
        opportunityId,
        documentId: created.id,
        actorId: actor,
        expectedContentVersion: received.contentVersion,
        action: "review",
        reviewStatus: "accepted",
      });
      record("49", "service", Boolean(accepted.verifiedAt) && accepted.verifiedBy === actor, "acceptance set verifiedAt");
      let rejected = false;
      try {
        await applyDocumentGovernance({
          organizationId: org.id,
          opportunityId,
          documentId: created.id,
          actorId: actor,
          expectedContentVersion: accepted.contentVersion,
          action: "review",
          reviewStatus: "rejected",
        });
      } catch (error) {
        rejected = (error as { code?: string }).code === "VALIDATION";
      }
      const rejectedRow = await applyDocumentGovernance({
        organizationId: org.id,
        opportunityId,
        documentId: created.id,
        actorId: actor,
        expectedContentVersion: accepted.contentVersion,
        action: "review",
        reviewStatus: "rejected",
        reviewRemarks: "The image is unreadable.",
      });
      record("50", "service", rejected && rejectedRow.verifiedAt == null, "reason required and verification cleared");
    }

    let unrelated = false;
    try {
      await applyDocumentGovernance({
        organizationId: org.id,
        opportunityId,
        documentId: created.id,
        actorId: actor,
        expectedContentVersion: (await prisma.enterpriseTransactionDocument.findUnique({ where: { id: created.id } }))?.contentVersion || 1,
        action: "reassign",
        documentScope: "applicant",
        participantId: "not-a-party",
      });
    } catch (error) {
      unrelated = (error as { code?: string }).code === "PARTICIPANT_MISMATCH";
    }
    record("43", "service", unrelated, unrelated ? "unrelated party rejected" : "unrelated party accepted");

    const foreign = await enterpriseTransactionDocumentService.upsertForOrganization(other.id, {
      opportunityId: otherOpportunity.id,
      clientRecordId: `r07c-foreign-${run}`,
      typeRef: "doc:r07c",
      categoryLabel: "R07C",
      originalFilename: "foreign.pdf",
      displayName: "foreign.pdf",
      mimeType: "application/pdf",
      fileSizeBytes: pdf("foreign").byteLength,
      uploadedBy: actor,
      contentBase64: Buffer.from(pdf("foreign")).toString("base64"),
    });
    const cross = await enterpriseTransactionDocumentService.resolveBinaryForOrganization({
      organizationId: org.id,
      opportunityId,
      documentId: foreign.id,
    });
    record("71", "service", cross.source === "none", cross.source);

    const deleted = await enterpriseTransactionDocumentService.softDeleteForOrganization({
      organizationId: org.id,
      opportunityId,
      documentId: created.id,
      actorUserId: actor,
      reason: "Synthetic recovery check",
    });
    const deletedRow = await prisma.enterpriseTransactionDocument.findUnique({ where: { id: created.id } });
    const hidden = await enterpriseTransactionDocumentService.resolveBinaryForOrganization({
      organizationId: org.id,
      opportunityId,
      documentId: created.id,
    });
    record(
      "63",
      "service",
      deleted && deletedRow?.status === "deleted" && (deletedRow.contentBytes?.length || 0) > 0 && hidden.source === "none",
      `status ${deletedRow?.status} bytes ${deletedRow?.contentBytes?.length || 0}`,
    );

    const missing = await enterpriseTransactionDocumentService.listRecoveryForOrganization(org.id, opportunityId);
    record("diagnostic", "service", Array.isArray(missing.missing), `missing ${missing.missing.length}`);

    const { GET } = await import("../src/app/api/enterprise-transaction-documents/binary/route");
    const unauthenticated = await GET(new Request("http://127.0.0.1/api/enterprise-transaction-documents/binary?documentId=x&opportunityId=y"));
    record("67", "route-handler", unauthenticated.status === 401, String(unauthenticated.status));
  } finally {
    await cleanup();
    await prisma.$disconnect();
  }
}

async function main() {
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  const serverOnly = require.resolve("server-only");
  require.cache[serverOnly] = {
    id: serverOnly,
    filename: serverOnly,
    loaded: true,
    exports: {},
    children: [],
    paths: [],
  } as NodeModule;
  await pureTests();
  try {
    await databaseTests();
  } catch (error) {
    note("database", "service", "fail", error instanceof Error ? error.message : String(error));
  }
  const failed = results.filter((item) => item.status === "fail");
  for (const item of results) {
    console.log(`${item.status.toUpperCase()}\t${item.layer}\t${item.id}\t${item.detail}`);
  }
  if (failed.length) process.exitCode = 1;
}

main();
