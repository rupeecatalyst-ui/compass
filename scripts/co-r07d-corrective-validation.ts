/**
 * R07-D runtime validation. Synthetic rows only. No customer files and no email send.
 */
process.env.DATABASE_URL = "postgresql://postgres@127.0.0.1:54329/r06_commercial_test";
process.env.DIRECT_URL = process.env.DATABASE_URL;
process.env.ENTERPRISE_PERSISTENCE_MODE = "prisma";
process.env.NEXT_PUBLIC_ENTERPRISE_PERSISTENCE_MODE = "prisma";
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
delete process.env.DOCUMENT_OBJECT_PROVIDER_DELETE;
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  process.env.JWT_SECRET = "r07d-disposable-jwt-secret-value-32";
}
if (!process.env.JWT_REFRESH_SECRET || process.env.JWT_REFRESH_SECRET.length < 32) {
  process.env.JWT_REFRESH_SECRET = "r07d-disposable-refresh-secret-value";
}

type Result = { id: string; layer: string; status: "pass" | "fail"; detail: string };
const results: Result[] = [];
function record(id: string, layer: string, ok: boolean, detail: string) {
  results.push({ id, layer, status: ok ? "pass" : "fail", detail });
}

function pdf(label: string): Uint8Array {
  return Uint8Array.from(Buffer.from(`%PDF-1.4\n${label}\n%%EOF\n`));
}

async function main() {
  const { createRequire } = await import("node:module");
  const require = createRequire("C:/c1-min-roi-display/package.json");
  const serverOnly = require.resolve("server-only");
  require.cache[serverOnly] = {
    id: serverOnly,
    filename: serverOnly,
    loaded: true,
    exports: {},
    children: [],
    paths: [],
  } as NodeModule;

  const { randomUUID } = await import("node:crypto");
  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient();
  const { enterpriseTransactionDocumentService } = await import(
    "../server/services/enterprise-transaction-documents/enterprise-transaction-document.service"
  );
  const { hashDocumentObjectBytes } = await import("../src/lib/enterprise-document-object-storage/hash-bytes");
  const { ETD_INLINE_CONTENT_BYTES_MAX } = await import("../src/constants/enterprise-document-object-storage");
  const { DOCUMENT_WORKSPACE_AUDIT_ACTIONS } = await import("../src/constants/document-workspace-audit");
  const run = randomUUID().slice(0, 8);
  const actor = "r07d-synthetic";
  let orgId = "";
  let opportunityId = "";

  const big = (label: string, extra: number) => {
    const bytes = new Uint8Array(ETD_INLINE_CONTENT_BYTES_MAX + extra);
    bytes.set(pdf(label), 0);
    return bytes;
  };

  const cleanup = async () => {
    if (!orgId) return;
    await prisma.enterpriseDocumentObjectBlob.deleteMany({ where: { organizationId: orgId } });
    await prisma.enterpriseRegistryAttachment.deleteMany({ where: { organizationId: orgId, uploadedBy: actor } });
    await prisma.enterpriseDocumentWorkspaceAuditEvent.deleteMany({ where: { organizationId: orgId } });
    await prisma.enterpriseTransactionDocument.deleteMany({ where: { organizationId: orgId } });
    await prisma.enterpriseOpportunity.deleteMany({ where: { organizationId: orgId } });
    await prisma.organization.deleteMany({ where: { id: orgId } });
  };

  try {
    const org = await prisma.organization.create({ data: { slug: `r07d-${run}`, name: `R07D ${run}` } });
    orgId = org.id;
    const opportunity = await prisma.enterpriseOpportunity.create({
      data: {
        organizationId: org.id,
        opportunityNumber: `R07D-${run}`,
        productFamily: "lending",
        requirementStage: "requirement_captured",
        stageEnteredAt: new Date(),
      },
    });
    opportunityId = opportunity.id;

    const upload = (clientRecordId: string, filename: string, bytes: Uint8Array) =>
      enterpriseTransactionDocumentService.upsertForOrganization(org.id, {
        opportunityId,
        clientRecordId,
        typeRef: "doc:r07d",
        categoryLabel: "R07D",
        originalFilename: filename,
        displayName: filename,
        mimeType: "application/pdf",
        fileSizeBytes: bytes.byteLength,
        uploadedBy: actor,
        contentBase64: Buffer.from(bytes).toString("base64"),
      });

    const first = big("object-v1", 64);
    const second = big("object-v2", 96);
    const third = big("object-v3", 128);
    const created = await upload(`r07d-exclusive-${run}`, "exclusive.pdf", first);
    const createdRow = await prisma.enterpriseTransactionDocument.findUnique({ where: { id: created.id } });
    const originalKey = createdRow?.storageKey || "";
    const originalHash = createdRow?.contentHash || "";
    const orphanKey = `etd/${org.id}/${opportunityId}/${created.id}/v9/orphan${run}`;
    await prisma.enterpriseDocumentObjectBlob.create({
      data: {
        storageKey: orphanKey,
        organizationId: org.id,
        opportunityId,
        documentId: created.id,
        contentVersion: 9,
        contentHash: "orphan",
        mimeType: "application/pdf",
        byteLength: 4,
        contentBytes: Buffer.from(pdf("orphan")),
      },
    });
    record("upload-object", "service", Boolean(originalKey) && originalHash === hashDocumentObjectBytes(first), originalKey ? "object stored" : "missing key");

    const replaced = await enterpriseTransactionDocumentService.putBinaryForOrganization({
      organizationId: org.id,
      opportunityId,
      documentId: created.id,
      bytes: second,
      mimeType: "application/pdf",
      filename: "exclusive-v2.pdf",
      actorId: actor,
      expectedContentVersion: created.contentVersion,
    });
    const read = await enterpriseTransactionDocumentService.resolveBinaryForOrganization({
      organizationId: org.id,
      opportunityId,
      documentId: created.id,
    });
    const oldBlob = await prisma.enterpriseDocumentObjectBlob.findUnique({ where: { storageKey: originalKey } });
    const orphan = await prisma.enterpriseDocumentObjectBlob.findUnique({ where: { storageKey: orphanKey } });
    const currentRow = await prisma.enterpriseTransactionDocument.findUnique({ where: { id: created.id } });
    record(
      "exclusive-delete",
      "service",
      replaced.cleanup?.previousObjectDeleted === true &&
        !oldBlob &&
        hashDocumentObjectBytes(read.bytes || new Uint8Array()) === hashDocumentObjectBytes(second) &&
        currentRow?.contentHash === hashDocumentObjectBytes(second) &&
        Boolean(orphan) &&
        currentRow?.storageKey !== originalKey,
      `deleted ${replaced.cleanup?.previousObjectDeleted} old ${Boolean(oldBlob)} orphan ${Boolean(orphan)} source ${read.source}`,
    );

    const inlineSwap = await enterpriseTransactionDocumentService.putBinaryForOrganization({
      organizationId: org.id,
      opportunityId,
      documentId: created.id,
      bytes: pdf("now-inline"),
      mimeType: "application/pdf",
      filename: "now-inline.pdf",
      actorId: actor,
      expectedContentVersion: replaced.contentVersion,
    });
    const previousObjectKey = currentRow?.storageKey || "";
    const previousObjectBlob = await prisma.enterpriseDocumentObjectBlob.findUnique({ where: { storageKey: previousObjectKey } });
    const inlineRead = await enterpriseTransactionDocumentService.resolveBinaryForOrganization({
      organizationId: org.id,
      opportunityId,
      documentId: created.id,
    });
    record(
      "object-to-inline",
      "service",
      inlineRead.source === "inline" &&
        inlineSwap.cleanup?.previousObjectDeleted === true &&
        !previousObjectBlob &&
        hashDocumentObjectBytes(inlineRead.bytes || new Uint8Array()) === hashDocumentObjectBytes(pdf("now-inline")),
      `source ${inlineRead.source} deleted ${inlineSwap.cleanup?.previousObjectDeleted}`,
    );

    const backToObject = await enterpriseTransactionDocumentService.putBinaryForOrganization({
      organizationId: org.id,
      opportunityId,
      documentId: created.id,
      bytes: third,
      mimeType: "application/pdf",
      filename: "back-object.pdf",
      actorId: actor,
      expectedContentVersion: inlineSwap.contentVersion,
    });
    const objectRead = await enterpriseTransactionDocumentService.resolveBinaryForOrganization({
      organizationId: org.id,
      opportunityId,
      documentId: created.id,
    });
    record(
      "inline-to-object",
      "service",
      objectRead.source === "object_store" &&
        hashDocumentObjectBytes(objectRead.bytes || new Uint8Array()) === hashDocumentObjectBytes(third) &&
        backToObject.availability === "available",
      objectRead.source,
    );

    const referenced = await upload(`r07d-ref-${run}`, "referenced.pdf", big("referenced-v1", 80));
    const referencedRow = await prisma.enterpriseTransactionDocument.findUnique({ where: { id: referenced.id } });
    await prisma.enterpriseRegistryAttachment.create({
      data: {
        organizationId: org.id,
        registryModule: "document",
        entityId: referenced.id,
        fileName: "keep.pdf",
        storageKey: referencedRow?.storageKey || "missing",
        uploadedBy: actor,
      },
    });
    const referencedReplace = await enterpriseTransactionDocumentService.putBinaryForOrganization({
      organizationId: org.id,
      opportunityId,
      documentId: referenced.id,
      bytes: big("referenced-v2", 88),
      mimeType: "application/pdf",
      filename: "referenced-v2.pdf",
      actorId: actor,
      expectedContentVersion: referenced.contentVersion,
    });
    const referencedOld = await prisma.enterpriseDocumentObjectBlob.findUnique({
      where: { storageKey: referencedRow?.storageKey || "" },
    });
    record(
      "referenced-retain",
      "service",
      referencedReplace.cleanup?.previousObjectDeleted === false &&
        referencedReplace.cleanup?.cleanupLimitation === "REFERENCED" &&
        Boolean(referencedOld),
      referencedReplace.cleanup?.cleanupLimitation || "none",
    );

    let rolled = false;
    try {
      await enterpriseTransactionDocumentService.putBinaryForOrganization({
        organizationId: org.id,
        opportunityId,
        documentId: referenced.id,
        bytes: big("rollback", 90),
        mimeType: "application/pdf",
        filename: "rollback.pdf",
        actorId: actor,
        expectedContentVersion: referencedReplace.contentVersion,
        failBeforeCommit: true,
      });
    } catch (error) {
      rolled = (error as { code?: string }).code === "FORCED_ROLLBACK";
    }
    const afterRollback = await enterpriseTransactionDocumentService.resolveBinaryForOrganization({
      organizationId: org.id,
      opportunityId,
      documentId: referenced.id,
    });
    record(
      "rollback",
      "service",
      rolled && hashDocumentObjectBytes(afterRollback.bytes || new Uint8Array()) === hashDocumentObjectBytes(big("referenced-v2", 88)),
      rolled ? "original retained" : "rollback did not throw",
    );

    const cleanupFail = await enterpriseTransactionDocumentService.putBinaryForOrganization({
      organizationId: org.id,
      opportunityId,
      documentId: created.id,
      bytes: big("cleanup-fail", 70),
      mimeType: "application/pdf",
      filename: "cleanup-fail.pdf",
      actorId: actor,
      expectedContentVersion: backToObject.contentVersion,
      simulateCleanupFailure: true,
    });
    const cleanupRead = await enterpriseTransactionDocumentService.resolveBinaryForOrganization({
      organizationId: org.id,
      opportunityId,
      documentId: created.id,
    });
    record(
      "cleanup-failure",
      "service",
      cleanupFail.cleanup?.cleanupFailure === true &&
        cleanupFail.availability === "available" &&
        hashDocumentObjectBytes(cleanupRead.bytes || new Uint8Array()) === hashDocumentObjectBytes(big("cleanup-fail", 70)),
      `failure ${cleanupFail.cleanup?.cleanupFailure}`,
    );

    const beforeStorageFail = await prisma.enterpriseTransactionDocument.findUnique({ where: { id: created.id } });
    let storageFailed = false;
    try {
      await enterpriseTransactionDocumentService.putBinaryForOrganization({
        organizationId: org.id,
        opportunityId,
        documentId: created.id,
        bytes: big("storage-fail", 72),
        mimeType: "application/pdf",
        filename: "storage-fail.pdf",
        actorId: actor,
        expectedContentVersion: cleanupFail.contentVersion,
        failStorageWrite: true,
      });
    } catch (error) {
      storageFailed = (error as { code?: string }).code === "STORAGE_UNAVAILABLE";
    }
    const afterStorageFail = await prisma.enterpriseTransactionDocument.findUnique({ where: { id: created.id } });
    record(
      "storage-write-failure",
      "service",
      storageFailed && afterStorageFail?.contentHash === beforeStorageFail?.contentHash,
      storageFailed ? "parent unchanged" : "storage failure was not raised",
    );

    let mismatch = false;
    try {
      await enterpriseTransactionDocumentService.putBinaryForOrganization({
        organizationId: org.id,
        opportunityId,
        documentId: created.id,
        bytes: big("mismatch", 74),
        mimeType: "application/pdf",
        filename: "mismatch.pdf",
        actorId: actor,
        expectedContentVersion: cleanupFail.contentVersion,
        corruptReadBack: true,
      });
    } catch (error) {
      mismatch = (error as { code?: string }).code === "HASH_MISMATCH";
    }
    const afterMismatch = await prisma.enterpriseTransactionDocument.findUnique({ where: { id: created.id } });
    record(
      "hash-mismatch",
      "service",
      mismatch && afterMismatch?.contentHash === beforeStorageFail?.contentHash,
      mismatch ? "parent unchanged" : "mismatch was not raised",
    );

    const inlineDoc = await upload(`r07d-inline-${run}`, "inline.pdf", pdf("inline-v1"));
    let inlineMismatch = false;
    try {
      await enterpriseTransactionDocumentService.putBinaryForOrganization({
        organizationId: org.id,
        opportunityId,
        documentId: inlineDoc.id,
        bytes: pdf("inline-bad"),
        mimeType: "application/pdf",
        filename: "inline-bad.pdf",
        actorId: actor,
        expectedContentVersion: inlineDoc.contentVersion,
        corruptReadBack: true,
      });
    } catch (error) {
      inlineMismatch = (error as { code?: string }).code === "HASH_MISMATCH";
    }
    const inlineAfter = await enterpriseTransactionDocumentService.resolveBinaryForOrganization({
      organizationId: org.id,
      opportunityId,
      documentId: inlineDoc.id,
    });
    record(
      "inline-hash-rollback",
      "service",
      inlineMismatch && hashDocumentObjectBytes(inlineAfter.bytes || new Uint8Array()) === hashDocumentObjectBytes(pdf("inline-v1")),
      inlineMismatch ? "inline original retained" : "inline mismatch was not raised",
    );

    const duplicate = await enterpriseTransactionDocumentService.putBinaryForOrganization({
      organizationId: org.id,
      opportunityId,
      documentId: inlineDoc.id,
      bytes: pdf("inline-v1"),
      mimeType: "application/pdf",
      filename: "inline.pdf",
      actorId: actor,
      expectedContentVersion: 1,
    });
    record("duplicate-retry", "service", duplicate.cleanup?.idempotent === true && duplicate.contentVersion === inlineDoc.contentVersion, `version ${duplicate.contentVersion}`);

    const pending = await enterpriseTransactionDocumentService.upsertForOrganization(org.id, {
      opportunityId,
      clientRecordId: `r07d-pending-${run}`,
      typeRef: "doc:r07d",
      categoryLabel: "R07D",
      originalFilename: "pending.pdf",
      displayName: "pending.pdf",
      mimeType: "application/pdf",
      fileSizeBytes: ETD_INLINE_CONTENT_BYTES_MAX + 20,
      uploadedBy: actor,
    });
    const resumed = await enterpriseTransactionDocumentService.putBinaryForOrganization({
      organizationId: org.id,
      opportunityId,
      documentId: pending.id,
      bytes: pdf("resumed"),
      mimeType: "application/pdf",
      filename: "pending.pdf",
      actorId: actor,
      expectedContentVersion: pending.contentVersion,
    });
    const pendingCount = await prisma.enterpriseTransactionDocument.count({
      where: { organizationId: org.id, clientRecordId: `r07d-pending-${run}` },
    });
    record(
      "interrupted-retry",
      "service",
      pending.status === "upload_pending" && resumed.status === "active" && pendingCount === 1,
      `${pending.status} -> ${resumed.status} rows ${pendingCount}`,
    );

    const race = await upload(`r07d-race-${run}`, "race.pdf", pdf("race-base"));
    const raceBefore = await prisma.enterpriseDocumentWorkspaceAuditEvent.count({
      where: { organizationId: org.id, documentId: race.id, action: DOCUMENT_WORKSPACE_AUDIT_ACTIONS.DOCUMENT_REPLACED },
    });
    const settled = await Promise.allSettled([
      enterpriseTransactionDocumentService.putBinaryForOrganization({
        organizationId: org.id,
        opportunityId,
        documentId: race.id,
        bytes: pdf("race-a"),
        mimeType: "application/pdf",
        filename: "race-a.pdf",
        actorId: actor,
        expectedContentVersion: race.contentVersion,
      }),
      enterpriseTransactionDocumentService.putBinaryForOrganization({
        organizationId: org.id,
        opportunityId,
        documentId: race.id,
        bytes: pdf("race-b"),
        mimeType: "application/pdf",
        filename: "race-b.pdf",
        actorId: actor,
        expectedContentVersion: race.contentVersion,
      }),
    ]);
    const winners = settled.filter((item) => item.status === "fulfilled");
    const losers = settled.filter((item) => item.status === "rejected");
    const loserCode = losers[0]?.status === "rejected" ? (losers[0].reason as { code?: string }).code : "";
    const raceRow = await prisma.enterpriseTransactionDocument.findUnique({ where: { id: race.id } });
    const raceRead = await enterpriseTransactionDocumentService.resolveBinaryForOrganization({
      organizationId: org.id,
      opportunityId,
      documentId: race.id,
    });
    const raceAudits = await prisma.enterpriseDocumentWorkspaceAuditEvent.count({
      where: { organizationId: org.id, documentId: race.id, action: DOCUMENT_WORKSPACE_AUDIT_ACTIONS.DOCUMENT_REPLACED },
    });
    const winnerHash = hashDocumentObjectBytes(raceRead.bytes || new Uint8Array());
    record(
      "parallel-replacement",
      "service",
      winners.length === 1 &&
        losers.length === 1 &&
        loserCode === "STALE_VERSION" &&
        raceRow?.contentHash === winnerHash &&
        raceAudits === raceBefore + 1,
      `win ${winners.length} lose ${losers.length} code ${loserCode} audits ${raceAudits - raceBefore}`,
    );

    const lockTarget = await upload(`r07d-lock-${run}`, "lock.pdf", big("lock-v1", 60));
    const lockRow = await prisma.enterpriseTransactionDocument.findUnique({ where: { id: lockTarget.id } });
    const lockKey = lockRow?.storageKey || "";
    const other = await upload(`r07d-lock-other-${run}`, "other.pdf", pdf("other"));
    let holding = false;
    const holder = prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
        await tx.enterpriseTransactionDocument.update({
          where: { id: other.id },
          data: { storageKey: lockKey },
        });
        holding = true;
        await new Promise((resolve) => setTimeout(resolve, 800));
      },
      { timeout: 20000 },
    );
    while (!holding) await new Promise((resolve) => setTimeout(resolve, 20));
    const lockedReplace = await enterpriseTransactionDocumentService.putBinaryForOrganization({
      organizationId: org.id,
      opportunityId,
      documentId: lockTarget.id,
      bytes: big("lock-v2", 66),
      mimeType: "application/pdf",
      filename: "lock-v2.pdf",
      actorId: actor,
      expectedContentVersion: lockTarget.contentVersion,
    });
    await holder;
    const lockedBlob = await prisma.enterpriseDocumentObjectBlob.findUnique({ where: { storageKey: lockKey } });
    const lockedRead = await enterpriseTransactionDocumentService.resolveBinaryForOrganization({
      organizationId: org.id,
      opportunityId,
      documentId: lockTarget.id,
    });
    record(
      "lock-waits-for-reference",
      "service",
      lockedReplace.cleanup?.previousObjectDeleted === false &&
        lockedReplace.cleanup?.cleanupLimitation === "REFERENCED" &&
        Boolean(lockedBlob) &&
        hashDocumentObjectBytes(lockedRead.bytes || new Uint8Array()) === hashDocumentObjectBytes(big("lock-v2", 66)),
      lockedReplace.cleanup?.cleanupLimitation || "none",
    );

    record(
      "provider-delete-disabled",
      "service",
      process.env.DOCUMENT_OBJECT_PROVIDER_DELETE !== "true",
      "DOCUMENT_OBJECT_PROVIDER_DELETE is not enabled",
    );
  } catch (error) {
    record("runner", "service", false, error instanceof Error ? error.stack || error.message : String(error));
  } finally {
    await cleanup();
    await prisma.$disconnect();
  }

  for (const item of results) console.log(`${item.status.toUpperCase()}\t${item.layer}\t${item.id}\t${item.detail}`);
  if (results.some((item) => item.status === "fail")) process.exitCode = 1;
}

main();
