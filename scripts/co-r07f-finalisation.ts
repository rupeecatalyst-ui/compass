/**
 * R07-F executable validation. Disposable database on 127.0.0.1:54329 only.
 * Synthetic rows. No SMTP. No production Supabase.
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
  process.env.JWT_SECRET = "r07f-disposable-jwt-secret-value-32";
}
if (!process.env.JWT_REFRESH_SECRET || process.env.JWT_REFRESH_SECRET.length < 32) {
  process.env.JWT_REFRESH_SECRET = "r07f-disposable-refresh-secret-value";
}

type Result = { id: string; layer: string; status: "pass" | "fail" | "blocked"; detail: string };
const results: Result[] = [];
function record(id: string, layer: string, status: Result["status"], detail: string) {
  results.push({ id, layer, status, detail });
  console.log(`${status.toUpperCase()}\t${layer}\t${id}\t${detail}`);
}

function pdf(label: string): Uint8Array {
  return Uint8Array.from(Buffer.from(`%PDF-1.4\n${label}\n%%EOF\n`));
}

function codeOf(error: unknown): string {
  const coded = error as { code?: string; message?: string };
  return coded.code || coded.message || "threw";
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

  const { randomUUID, createHash } = await import("node:crypto");
  const { PrismaClient } = await import("@prisma/client");
  const bcrypt = (await import("bcryptjs")).default;
  const prisma = new PrismaClient();
  const gate = await prisma.$queryRawUnsafe<Array<{ db: string; port: number }>>(
    "select current_database() as db, inet_server_port() as port",
  );
  if (gate[0]?.db !== "r06_commercial_test" || Number(gate[0]?.port) !== 54329) {
    record("database-gate", "database", "fail", `refused ${gate[0]?.db}:${gate[0]?.port}`);
    await prisma.$disconnect();
    process.exit(1);
  }

  const { enterpriseTransactionDocumentService } = await import(
    "../server/services/enterprise-transaction-documents/enterprise-transaction-document.service"
  );
  const { applyDocumentGovernance, readWorkspaceGovernance } = await import(
    "../server/services/enterprise-transaction-documents/document-governance"
  );
  const { hashDocumentObjectBytes } = await import("../src/lib/enterprise-document-object-storage/hash-bytes");
  const { ETD_INLINE_CONTENT_BYTES_MAX } = await import("../src/constants/enterprise-document-object-storage");
  const { DOCUMENT_WORKSPACE_AUDIT_ACTIONS } = await import("../src/constants/document-workspace-audit");
  const { deriveOpportunityDocumentReadiness } = await import("../src/lib/document-requests/readiness");
  const { loadTransactionEmailAttachments } = await import(
    "../server/services/enterprise-communication-center/transaction-email-attachments.service"
  );
  const { moveDocumentToDeletedDocuments, restoreDeletedDocument } = await import(
    "../server/services/document-workspace/document-workspace-lifecycle.service"
  );

  const run = randomUUID().slice(0, 8);
  const actor = `r07f-${run}`;
  let orgId = "";
  let opportunityId = "";
  const big = (label: string) => {
    const bytes = new Uint8Array(ETD_INLINE_CONTENT_BYTES_MAX + 80);
    bytes.set(pdf(label), 0);
    return bytes;
  };

  try {
    const org = await prisma.organization.create({ data: { slug: `r07f-${run}`, name: `R07F ${run}` } });
    orgId = org.id;
    const opportunity = await prisma.enterpriseOpportunity.create({
      data: {
        organizationId: org.id,
        opportunityNumber: `R07F-${run}`,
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
        typeRef: "doc:pan",
        categoryLabel: "PAN",
        originalFilename: filename,
        displayName: filename,
        mimeType: "application/pdf",
        fileSizeBytes: bytes.byteLength,
        uploadedBy: actor,
        contentBase64: Buffer.from(bytes).toString("base64"),
      });

    const base = big("object-base");
    const left = big("object-left");
    const right = big("object-right");
    const created = await upload(`r07f-object-${run}`, "object.pdf", base);
    const before = await prisma.enterpriseTransactionDocument.findUnique({ where: { id: created.id } });
    const previousKey = before?.storageKey || "";
    const beforeAudits = await prisma.enterpriseDocumentWorkspaceAuditEvent.count({
      where: { documentId: created.id, action: DOCUMENT_WORKSPACE_AUDIT_ACTIONS.DOCUMENT_REPLACED },
    });
    const settled = await Promise.allSettled([
      enterpriseTransactionDocumentService.putBinaryForOrganization({
        organizationId: org.id,
        opportunityId,
        documentId: created.id,
        bytes: left,
        mimeType: "application/pdf",
        filename: "object-left.pdf",
        actorId: actor,
        expectedContentVersion: created.contentVersion,
      }),
      enterpriseTransactionDocumentService.putBinaryForOrganization({
        organizationId: org.id,
        opportunityId,
        documentId: created.id,
        bytes: right,
        mimeType: "application/pdf",
        filename: "object-right.pdf",
        actorId: actor,
        expectedContentVersion: created.contentVersion,
      }),
    ]);
    const winners = settled.filter((item) => item.status === "fulfilled");
    const losers = settled.filter((item) => item.status === "rejected");
    const loserCode = losers[0]?.status === "rejected" ? (losers[0].reason as { code?: string }).code : "";
    const current = await prisma.enterpriseTransactionDocument.findUnique({ where: { id: created.id } });
    const read = await enterpriseTransactionDocumentService.resolveBinaryForOrganization({
      organizationId: org.id,
      opportunityId,
      documentId: created.id,
    });
    const readHash = hashDocumentObjectBytes(read.bytes || new Uint8Array());
    const leftHash = hashDocumentObjectBytes(left);
    const rightHash = hashDocumentObjectBytes(right);
    const winnerMatches = readHash === leftHash || readHash === rightHash;
    const audits = await prisma.enterpriseDocumentWorkspaceAuditEvent.count({
      where: { documentId: created.id, action: DOCUMENT_WORKSPACE_AUDIT_ACTIONS.DOCUMENT_REPLACED },
    });
    const blobs = await prisma.enterpriseDocumentObjectBlob.findMany({
      where: { documentId: created.id },
      select: { storageKey: true },
    });
    const previousGone = !blobs.some((blob) => blob.storageKey === previousKey);
    const currentKept = blobs.some((blob) => blob.storageKey === current?.storageKey);
    const retainedStaged = blobs.filter((blob) => blob.storageKey !== current?.storageKey && blob.storageKey !== previousKey);
    record(
      "object-parallel-replacement",
      "database",
      winners.length === 1 && losers.length === 1 && loserCode === "STALE_VERSION" && winnerMatches && current?.contentHash === readHash && audits === beforeAudits + 1 && previousGone && currentKept
        ? "pass"
        : "fail",
      `win ${winners.length} lose ${losers.length} code ${loserCode} audits ${audits - beforeAudits} previousGone ${previousGone} currentKept ${currentKept} retainedStaged ${retainedStaged.length}`,
    );

    const same = await enterpriseTransactionDocumentService.putBinaryForOrganization({
      organizationId: org.id,
      opportunityId,
      documentId: created.id,
      bytes: read.bytes || left,
      mimeType: "application/pdf",
      filename: "object.pdf",
      actorId: actor,
      expectedContentVersion: current?.contentVersion,
    });
    record(
      "object-duplicate-retry",
      "database",
      same.cleanup?.idempotent === true && same.contentVersion === current?.contentVersion ? "pass" : "fail",
      `idempotent ${same.cleanup?.idempotent} version ${same.contentVersion}`,
    );

    const reviewDoc = await upload(`r07f-review-${run}`, "review.pdf", pdf("review"));
    const received = await applyDocumentGovernance({
      organizationId: org.id,
      opportunityId,
      documentId: reviewDoc.id,
      actorId: actor,
      expectedContentVersion: reviewDoc.contentVersion,
      action: "review",
      reviewStatus: "received",
    });
    const under = await applyDocumentGovernance({
      organizationId: org.id,
      opportunityId,
      documentId: reviewDoc.id,
      actorId: actor,
      expectedContentVersion: received.contentVersion,
      action: "review",
      reviewStatus: "under_review",
    });
    const accepted = await applyDocumentGovernance({
      organizationId: org.id,
      opportunityId,
      documentId: reviewDoc.id,
      actorId: actor,
      expectedContentVersion: under.contentVersion,
      action: "review",
      reviewStatus: "accepted",
    });
    let rejectCode = "";
    try {
      await applyDocumentGovernance({
        organizationId: org.id,
        opportunityId,
        documentId: reviewDoc.id,
        actorId: actor,
        expectedContentVersion: accepted.contentVersion,
        action: "review",
        reviewStatus: "rejected",
      });
      rejectCode = "allowed";
    } catch (error) {
      rejectCode = codeOf(error);
    }
    const rejected = await applyDocumentGovernance({
      organizationId: org.id,
      opportunityId,
      documentId: reviewDoc.id,
      actorId: actor,
      expectedContentVersion: accepted.contentVersion,
      action: "review",
      reviewStatus: "rejected",
      reviewRemarks: "Synthetic rejection reason",
    });
    const requested = await applyDocumentGovernance({
      organizationId: org.id,
      opportunityId,
      documentId: reviewDoc.id,
      actorId: actor,
      expectedContentVersion: rejected.contentVersion,
      action: "review",
      reviewStatus: "replacement_requested",
      reviewRemarks: "Synthetic replacement request",
    });
    const replaced = await enterpriseTransactionDocumentService.putBinaryForOrganization({
      organizationId: org.id,
      opportunityId,
      documentId: reviewDoc.id,
      bytes: pdf("review-replaced"),
      mimeType: "application/pdf",
      filename: "review.pdf",
      actorId: actor,
      expectedContentVersion: requested.contentVersion,
    });
    const afterReplace = await prisma.enterpriseTransactionDocument.findUnique({ where: { id: reviewDoc.id } });
    const gov = readWorkspaceGovernance(afterReplace?.inboundClassificationJson);
    const emptyReadiness = deriveOpportunityDocumentReadiness([]);
    record(
      "review-cycle",
      "service",
      received.verifiedAt == null &&
        under.verifiedAt == null &&
        accepted.verifiedBy === actor &&
        rejectCode === "VALIDATION" &&
        readWorkspaceGovernance(rejected.inboundClassificationJson).reviewRemarks === "Synthetic rejection reason" &&
        afterReplace?.verifiedAt == null &&
        gov.reviewStatus === "received" &&
        emptyReadiness.completionPct === 0 &&
        emptyReadiness.label === "LOD not generated"
        ? "pass"
        : "fail",
      `receivedVerified ${received.verifiedAt == null} acceptedBy ${accepted.verifiedBy === actor} reject ${rejectCode} cleared ${afterReplace?.verifiedAt == null} status ${gov.reviewStatus} readiness ${emptyReadiness.completionPct}|${emptyReadiness.label}`,
    );
    record(
      "replacement-after-acceptance",
      "database",
      replaced.contentVersion === requested.contentVersion + 1 && hashDocumentObjectBytes(pdf("review-replaced")) === afterReplace?.contentHash ? "pass" : "fail",
      `version ${replaced.contentVersion}`,
    );

    const classified = await applyDocumentGovernance({
      organizationId: org.id,
      opportunityId,
      documentId: reviewDoc.id,
      actorId: actor,
      expectedContentVersion: afterReplace?.contentVersion || replaced.contentVersion,
      action: "classify",
      typeRef: "doc:pan",
    });
    record(
      "classify-does-not-accept",
      "service",
      classified.verifiedAt == null && classified.id === reviewDoc.id && classified.contentHash === afterReplace?.contentHash ? "pass" : "fail",
      `verified ${classified.verifiedAt == null}`,
    );
  } catch (error) {
    record("object-review-runner", "service", "fail", error instanceof Error ? error.stack || error.message : String(error));
  } finally {
    if (orgId) {
      await prisma.enterpriseDocumentObjectBlob.deleteMany({ where: { organizationId: orgId } }).catch(() => undefined);
      await prisma.enterpriseDocumentWorkspaceAuditEvent.deleteMany({ where: { organizationId: orgId } }).catch(() => undefined);
      await prisma.enterpriseTransactionDocument.deleteMany({ where: { organizationId: orgId } }).catch(() => undefined);
      await prisma.enterpriseOpportunity.deleteMany({ where: { id: opportunityId } }).catch(() => undefined);
      await prisma.organization.deleteMany({ where: { id: orgId } }).catch(() => undefined);
    }
  }

  const pilot = await prisma.organization.findUnique({ where: { slug: "rupee-catalyst" } });
  const emailIds: { userIds: string[]; opportunityIds: string[]; dealIds: string[] } = {
    userIds: [],
    opportunityIds: [],
    dealIds: [],
  };
  if (!pilot) {
    record("email-suite", "database", "blocked", "rupee-catalyst organisation is not on the disposable database");
  } else {
    try {
      const passwordHash = await bcrypt.hash(`r07f-${run}-isolated`, 12);
      const admin = await prisma.user.create({
        data: {
          email: `r07f-admin-${run}@example.test`,
          passwordHash,
          firstName: "R07F",
          lastName: "Admin",
          role: "ADMIN",
          isActive: true,
          mustChangePassword: false,
        },
      });
      const stranger = await prisma.user.create({
        data: {
          email: `r07f-stranger-${run}@example.test`,
          passwordHash,
          firstName: "R07F",
          lastName: "Stranger",
          role: "ANALYST",
          isActive: true,
          mustChangePassword: false,
        },
      });
      emailIds.userIds.push(admin.id, stranger.id);
      const opportunity = await prisma.enterpriseOpportunity.create({
        data: {
          organizationId: pilot.id,
          opportunityNumber: `R07F-MAIL-${run}`,
          productFamily: "lending",
          productLabel: "Home Loan",
          requirementStage: "requirement_captured",
          stageEnteredAt: new Date(),
          primaryOwnerUserId: admin.id,
        },
      });
      const other = await prisma.enterpriseOpportunity.create({
        data: {
          organizationId: pilot.id,
          opportunityNumber: `R07F-OTHER-${run}`,
          productFamily: "lending",
          requirementStage: "requirement_captured",
          stageEnteredAt: new Date(),
          primaryOwnerUserId: admin.id,
        },
      });
      emailIds.opportunityIds.push(opportunity.id, other.id);
      const dealA = await prisma.enterpriseDeal.create({
        data: {
          organizationId: pilot.id,
          dealNumber: `R07F-A-${run}`,
          opportunityId: opportunity.id,
          productFamily: "lending",
          grossStage: "login",
          stageEnteredAt: new Date(),
          primaryOwnerUserId: admin.id,
        },
      });
      const dealB = await prisma.enterpriseDeal.create({
        data: {
          organizationId: pilot.id,
          dealNumber: `R07F-B-${run}`,
          opportunityId: opportunity.id,
          productFamily: "lending",
          grossStage: "login",
          stageEnteredAt: new Date(),
          primaryOwnerUserId: admin.id,
        },
      });
      emailIds.dealIds.push(dealA.id, dealB.id);
      const bytes = pdf(`mail-${run}`);
      const stored = await enterpriseTransactionDocumentService.upsertForOrganization(pilot.id, {
        opportunityId: opportunity.id,
        clientRecordId: `r07f-mail-${run}`,
        typeRef: "doc:pan",
        categoryLabel: "PAN",
        originalFilename: "pan.pdf",
        displayName: "pan.pdf",
        mimeType: "application/pdf",
        fileSizeBytes: bytes.byteLength,
        uploadedBy: admin.email,
        dealId: dealA.id,
        contentBase64: Buffer.from(bytes).toString("base64"),
      });
      const pending = await enterpriseTransactionDocumentService.upsertForOrganization(pilot.id, {
        opportunityId: opportunity.id,
        clientRecordId: `r07f-pending-${run}`,
        typeRef: "doc:pan",
        categoryLabel: "PAN",
        originalFilename: "hanging.pdf",
        displayName: "hanging.pdf",
        mimeType: "application/pdf",
        fileSizeBytes: 0,
        uploadedBy: admin.email,
        dealId: dealA.id,
      });
      const lender = await enterpriseTransactionDocumentService.upsertForOrganization(pilot.id, {
        opportunityId: opportunity.id,
        clientRecordId: `r07f-lender-${run}`,
        typeRef: "doc:pan",
        categoryLabel: "PAN",
        originalFilename: "lender.pdf",
        displayName: "lender.pdf",
        mimeType: "application/pdf",
        fileSizeBytes: bytes.byteLength,
        uploadedBy: admin.email,
        dealId: dealB.id,
        documentScope: "lender",
        contentBase64: Buffer.from(bytes).toString("base64"),
      });
      const attached = await loadTransactionEmailAttachments({
        actorUserId: admin.id,
        organizationId: pilot.id,
        opportunityId: opportunity.id,
        dealId: dealA.id,
        documentIds: [stored.id],
      });
      const attachedHash = createHash("sha256").update(attached[0]?.bytes || Buffer.alloc(0)).digest("hex");
      const expectedHash = createHash("sha256").update(bytes).digest("hex");
      record(
        "email-bytes",
        "service",
        attached.length === 1 && attached[0]?.filename === "pan.pdf" && attachedHash === expectedHash ? "pass" : "fail",
        `files ${attached.length} name ${attached[0]?.filename} hash ${attachedHash === expectedHash}`,
      );
      let pendingCode = "";
      let pendingMessage = "";
      try {
        await loadTransactionEmailAttachments({
          actorUserId: admin.id,
          organizationId: pilot.id,
          opportunityId: opportunity.id,
          dealId: dealA.id,
          documentIds: [pending.id],
        });
        pendingCode = "allowed";
      } catch (error) {
        pendingCode = codeOf(error);
        pendingMessage = error instanceof Error ? error.message : "";
      }
      record(
        "email-pending-rejected",
        "service",
        pending.status === "upload_pending" && pendingCode === "DOCUMENT_CONTENT_UNAVAILABLE" && pendingMessage.includes("hanging.pdf")
          ? "pass"
          : "fail",
        `${pending.status} ${pendingCode} ${pendingMessage}`,
      );
      await moveDocumentToDeletedDocuments({
        organizationId: pilot.id,
        opportunityId: opportunity.id,
        documentId: stored.id,
        actorUserId: admin.id,
        actorRole: "ADMIN",
        reason: "Synthetic delete",
        trustedInternal: true,
      });
      let deletedCode = "";
      let deletedMessage = "";
      try {
        await loadTransactionEmailAttachments({
          actorUserId: admin.id,
          organizationId: pilot.id,
          opportunityId: opportunity.id,
          dealId: dealA.id,
          documentIds: [stored.id],
        });
        deletedCode = "allowed";
      } catch (error) {
        deletedCode = codeOf(error);
        deletedMessage = error instanceof Error ? error.message : "";
      }
      const deletedRow = await prisma.enterpriseTransactionDocument.findUnique({ where: { id: stored.id } });
      record(
        "email-deleted-rejected",
        "service",
        deletedRow?.status === "deleted" && deletedCode === "DOCUMENT_CONTENT_UNAVAILABLE" && deletedMessage.includes("pan.pdf") && Boolean(deletedRow?.contentBytes?.length)
          ? "pass"
          : "fail",
        `${deletedRow?.status} ${deletedCode} bytes ${deletedRow?.contentBytes?.length || 0}`,
      );
      let strangerCode = "";
      try {
        await loadTransactionEmailAttachments({
          actorUserId: stranger.id,
          organizationId: pilot.id,
          opportunityId: opportunity.id,
          dealId: dealA.id,
          documentIds: [lender.id],
        });
        strangerCode = "allowed";
      } catch (error) {
        strangerCode = codeOf(error);
      }
      record("email-unauthorised-rejected", "service", strangerCode !== "allowed" ? "pass" : "fail", strangerCode);
      let siblingCode = "";
      try {
        await loadTransactionEmailAttachments({
          actorUserId: admin.id,
          organizationId: pilot.id,
          opportunityId: opportunity.id,
          dealId: dealA.id,
          documentIds: [lender.id],
        });
        siblingCode = "allowed";
      } catch (error) {
        siblingCode = codeOf(error);
      }
      record("email-sibling-rejected", "service", siblingCode !== "allowed" ? "pass" : "fail", siblingCode);
      let staleCode = "";
      try {
        await loadTransactionEmailAttachments({
          actorUserId: admin.id,
          organizationId: pilot.id,
          opportunityId: other.id,
          documentIds: [lender.id],
        });
        staleCode = "allowed";
      } catch (error) {
        staleCode = codeOf(error);
      }
      record("email-other-opportunity-rejected", "service", staleCode !== "allowed" ? "pass" : "fail", staleCode);
      await restoreDeletedDocument({
        organizationId: pilot.id,
        opportunityId: opportunity.id,
        documentId: stored.id,
        actorUserId: admin.id,
        actorRole: "ADMIN",
        reason: "Synthetic restore",
      });
      const restored = await enterpriseTransactionDocumentService.resolveBinaryForOrganization({
        organizationId: pilot.id,
        opportunityId: opportunity.id,
        documentId: stored.id,
      });
      record(
        "restore-binary",
        "database",
        createHash("sha256").update(restored.bytes || Buffer.alloc(0)).digest("hex") === expectedHash ? "pass" : "fail",
        restored.source || "none",
      );
    } catch (error) {
      record("email-runner", "service", "fail", error instanceof Error ? error.stack || error.message : String(error));
    } finally {
      if (emailIds.opportunityIds.length) {
        await prisma.enterpriseDocumentWorkspaceAuditEvent.deleteMany({ where: { opportunityId: { in: emailIds.opportunityIds } } }).catch(() => undefined);
        await prisma.enterpriseTransactionDocument.deleteMany({ where: { opportunityId: { in: emailIds.opportunityIds } } }).catch(() => undefined);
        await prisma.enterpriseDealParticipant.deleteMany({ where: { dealId: { in: emailIds.dealIds } } }).catch(() => undefined);
        await prisma.enterpriseDeal.deleteMany({ where: { id: { in: emailIds.dealIds } } }).catch(() => undefined);
        await prisma.enterpriseOpportunity.deleteMany({ where: { id: { in: emailIds.opportunityIds } } }).catch(() => undefined);
      }
      if (emailIds.userIds.length) {
        await prisma.refreshToken.deleteMany({ where: { userId: { in: emailIds.userIds } } }).catch(() => undefined);
        await prisma.user.deleteMany({ where: { id: { in: emailIds.userIds } } }).catch(() => undefined);
      }
    }
  }

  await prisma.$disconnect();
  if (results.some((item) => item.status === "fail")) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack || error.message : error);
  process.exit(1);
});
