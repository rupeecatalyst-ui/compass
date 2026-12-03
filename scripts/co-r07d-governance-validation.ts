/**
 * R07-D party, checklist, restore, and partner availability checks.
 * Synthetic rows only.
 */
process.env.DATABASE_URL = "postgresql://postgres@127.0.0.1:54329/r06_commercial_test";
process.env.DIRECT_URL = process.env.DATABASE_URL;
process.env.ENTERPRISE_PERSISTENCE_MODE = "prisma";
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
delete process.env.NEXT_PUBLIC_SUPABASE_URL;

type Result = { id: string; status: "pass" | "fail"; detail: string };
const results: Result[] = [];
function record(id: string, ok: boolean, detail: string) {
  results.push({ id, status: ok ? "pass" : "fail", detail });
}

function pdf(label: string): Uint8Array {
  return Uint8Array.from(Buffer.from(`%PDF-1.4\n${label}\n%%EOF\n`));
}

async function main() {
  const { createRequire } = await import("node:module");
  const require = createRequire("C:/c1-min-roi-display/package.json");
  const serverOnly = require.resolve("server-only");
  require.cache[serverOnly] = { id: serverOnly, filename: serverOnly, loaded: true, exports: {}, children: [], paths: [] } as NodeModule;
  const { randomUUID } = await import("node:crypto");
  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient();
  const { enterpriseTransactionDocumentService } = await import(
    "../server/services/enterprise-transaction-documents/enterprise-transaction-document.service"
  );
  const { applyDocumentGovernance } = await import(
    "../server/services/enterprise-transaction-documents/document-governance"
  );
  const { restoreDeletedDocument } = await import(
    "../server/services/document-workspace/document-workspace-lifecycle.service"
  );
  const { hashDocumentObjectBytes } = await import("../src/lib/enterprise-document-object-storage/hash-bytes");
  const { upsertPartnerOpportunityDocument } = await import(
    "../server/services/partner-gateway/partner-ssot-projections"
  );
  const { decidePermanentPurge } = await import("../src/lib/document-workspace/lifecycle-decision");
  const run = randomUUID().slice(0, 8);
  const actor = "r07d-synthetic";
  let orgId = "";
  const contactIds: string[] = [];
  try {
    const org = await prisma.organization.create({ data: { slug: `r07d-gov-${run}`, name: `R07D gov ${run}` } });
    orgId = org.id;
    const borrower = await prisma.ecmContact.create({
      data: {
        organizationId: org.id,
        name: `R07D Borrower ${run}`,
        mobilePrimary: `90000${run.slice(0, 5)}`,
        primaryRole: "customer",
        roles: ["customer"],
        createdBy: actor,
        modifiedBy: actor,
      },
    });
    const coApplicant = await prisma.ecmContact.create({
      data: {
        organizationId: org.id,
        name: `R07D CoApplicant ${run}`,
        mobilePrimary: `91111${run.slice(0, 5)}`,
        primaryRole: "customer",
        roles: ["customer"],
        createdBy: actor,
        modifiedBy: actor,
      },
    });
    contactIds.push(borrower.id, coApplicant.id);
    const opportunity = await prisma.enterpriseOpportunity.create({
      data: {
        organizationId: org.id,
        opportunityNumber: `R07D-G-${run}`,
        productFamily: "lending",
        requirementStage: "requirement_captured",
        stageEnteredAt: new Date(),
        primaryContactId: borrower.id,
      },
    });
    const deal = await prisma.enterpriseDeal.create({
      data: {
        organizationId: org.id,
        dealNumber: `R07D-D-${run}`,
        opportunityId: opportunity.id,
        productFamily: "lending",
        grossStage: "login",
        stageEnteredAt: new Date(),
      },
    });
    await prisma.enterpriseDealParticipant.create({
      data: { organizationId: org.id, dealId: deal.id, ecmContactId: coApplicant.id, role: "co_applicant" },
    });
    const bytes = pdf("party");
    const created = await enterpriseTransactionDocumentService.upsertForOrganization(org.id, {
      opportunityId: opportunity.id,
      clientRecordId: `r07d-party-${run}`,
      typeRef: "doc:pan",
      categoryLabel: "PAN",
      originalFilename: "pan.pdf",
      displayName: "pan.pdf",
      mimeType: "application/pdf",
      fileSizeBytes: bytes.byteLength,
      uploadedBy: actor,
      contentBase64: Buffer.from(bytes).toString("base64"),
      participantId: borrower.id,
      documentScope: "applicant",
      dealId: deal.id,
    });
    const moved = await applyDocumentGovernance({
      organizationId: org.id,
      opportunityId: opportunity.id,
      documentId: created.id,
      actorId: actor,
      expectedContentVersion: created.contentVersion,
      action: "reassign",
      documentScope: "applicant",
      participantId: coApplicant.id,
    });
    const movedRow = await prisma.enterpriseTransactionDocument.findUnique({ where: { id: created.id } });
    const copies = await prisma.enterpriseTransactionDocument.count({ where: { organizationId: org.id, contentHash: movedRow?.contentHash || "" } });
    const audit = await prisma.enterpriseDocumentWorkspaceAuditEvent.findFirst({
      where: { organizationId: org.id, documentId: created.id },
      orderBy: { createdAt: "desc" },
    });
    record(
      "party-move",
      moved.id === created.id &&
        moved.participantId === coApplicant.id &&
        movedRow?.contentHash === hashDocumentObjectBytes(bytes) &&
        movedRow?.dealId === deal.id &&
        copies === 1 &&
        audit?.actorId === actor,
      `party ${moved.participantId} hash ${movedRow?.contentHash === hashDocumentObjectBytes(bytes)}`,
    );

    const request = await prisma.enterpriseDocumentCustomerRequest.create({
      data: {
        organizationId: org.id,
        opportunityId: opportunity.id,
        dealId: deal.id,
        partyEntityId: borrower.id,
        partyEntityKind: "contact",
        requestKind: "lod_checklist",
        expiresAt: new Date(Date.now() + 86400000),
        createdByUserId: actor,
      },
    });
    const item = await prisma.enterpriseDocumentCustomerRequestItem.create({
      data: {
        organizationId: org.id,
        requestId: request.id,
        typeRef: "doc:pan",
        categoryLabel: "PAN",
        requestRef: `lod-${run}`,
        status: "requested",
        label: "PAN",
      },
    });
    const mapped = await applyDocumentGovernance({
      organizationId: org.id,
      opportunityId: opportunity.id,
      dealId: deal.id,
      documentId: created.id,
      actorId: actor,
      expectedContentVersion: moved.contentVersion,
      action: "map_lod",
      lodRequestRef: item.requestRef,
    });
    const mappedItem = await prisma.enterpriseDocumentCustomerRequestItem.findUnique({ where: { id: item.id } });
    record(
      "lod-map",
      mapped.verifiedAt == null && mappedItem?.status === "uploaded" && mappedItem.registryRecordId === created.id,
      `${mappedItem?.status} verified ${mapped.verifiedAt ?? "cleared"}`,
    );
    let wrongType = false;
    try {
      await applyDocumentGovernance({
        organizationId: org.id,
        opportunityId: opportunity.id,
        documentId: created.id,
        actorId: actor,
        expectedContentVersion: mapped.contentVersion,
        action: "classify",
        typeRef: "doc:aadhaar",
      });
      await applyDocumentGovernance({
        organizationId: org.id,
        opportunityId: opportunity.id,
        documentId: created.id,
        actorId: actor,
        expectedContentVersion: mapped.contentVersion,
        action: "map_lod",
        lodRequestRef: item.requestRef,
      });
    } catch (error) {
      wrongType = (error as { code?: string }).code === "LOD_TYPE_MISMATCH" || (error as { code?: string }).code === "STALE_VERSION";
    }
    const afterClassify = await prisma.enterpriseTransactionDocument.findUnique({ where: { id: created.id } });
    if (afterClassify?.typeRef === "doc:aadhaar") {
      let mismatch = false;
      try {
        await applyDocumentGovernance({
          organizationId: org.id,
          opportunityId: opportunity.id,
          documentId: created.id,
          actorId: actor,
          expectedContentVersion: afterClassify.contentVersion,
          action: "map_lod",
          lodRequestRef: item.requestRef,
        });
      } catch (error) {
        mismatch = (error as { code?: string }).code === "LOD_TYPE_MISMATCH";
      }
      record("lod-wrong-type", mismatch, mismatch ? "type mismatch rejected" : "wrong type was accepted");
    } else {
      record("lod-wrong-type", wrongType, "classify or map rejected");
    }

    const pending = await enterpriseTransactionDocumentService.upsertForOrganization(org.id, {
      opportunityId: opportunity.id,
      clientRecordId: `r07d-pend-${run}`,
      typeRef: "doc:pan",
      categoryLabel: "PAN",
      originalFilename: "pending.pdf",
      displayName: "pending.pdf",
      mimeType: "application/pdf",
      fileSizeBytes: 20,
      uploadedBy: actor,
    });
    let pendingMap = false;
    try {
      await applyDocumentGovernance({
        organizationId: org.id,
        opportunityId: opportunity.id,
        documentId: pending.id,
        actorId: actor,
        expectedContentVersion: pending.contentVersion,
        action: "map_lod",
        lodRequestRef: item.requestRef,
      });
    } catch (error) {
      pendingMap = (error as { code?: string }).code === "DOCUMENT_CONTENT_UNAVAILABLE";
    }
    record("lod-pending", pending.status === "upload_pending" && pendingMap, pending.status);

    const deleted = await enterpriseTransactionDocumentService.softDeleteForOrganization({
      organizationId: org.id,
      opportunityId: opportunity.id,
      documentId: created.id,
      actorUserId: actor,
      reason: "Synthetic restore check",
    });
    const hidden = await prisma.enterpriseTransactionDocument.findUnique({ where: { id: created.id } });
    const restored = await restoreDeletedDocument({
      organizationId: org.id,
      opportunityId: opportunity.id,
      documentId: created.id,
      actorUserId: actor,
      actorRole: "MANAGER",
      reason: "Synthetic restore",
    });
    const back = await enterpriseTransactionDocumentService.resolveBinaryForOrganization({
      organizationId: org.id,
      opportunityId: opportunity.id,
      documentId: created.id,
    });
    record(
      "restore",
      deleted && hidden?.status === "deleted" && (hidden.contentBytes?.length || 0) > 0 && restored.status !== "deleted" && back.source === "inline",
      `deleted ${hidden?.status} restored ${restored.status} source ${back.source}`,
    );
    record("purge", decidePermanentPurge().code === "PURGE_NOT_AUTHORISED", decidePermanentPurge().code);

    const partnerPending = await upsertPartnerOpportunityDocument({
      organizationId: org.id,
      opportunityId: opportunity.id,
      typeRef: "doc:pan",
      categoryLabel: "PAN",
      title: "Partner pending",
      fileName: "partner.pdf",
      mimeType: "application/pdf",
      sizeBytes: 10,
      uploadedBy: actor,
    });
    const partnerRow = await prisma.enterpriseTransactionDocument.findUnique({ where: { id: partnerPending.documentId } });
    const partnerDone = await upsertPartnerOpportunityDocument({
      organizationId: org.id,
      opportunityId: opportunity.id,
      typeRef: "doc:pan",
      categoryLabel: "PAN",
      title: "Partner pending",
      fileName: "partner.pdf",
      mimeType: "application/pdf",
      sizeBytes: pdf("partner").byteLength,
      contentBase64: Buffer.from(pdf("partner")).toString("base64"),
      replaceDocumentId: partnerPending.documentId,
      uploadedBy: actor,
    });
    const partnerRows = await prisma.enterpriseTransactionDocument.count({
      where: { organizationId: org.id, id: partnerPending.documentId },
    });
    record(
      "partner-pending-retry",
      partnerPending.statusLabel === "Upload pending" &&
        partnerRow?.status === "upload_pending" &&
        partnerDone.documentId === partnerPending.documentId &&
        partnerDone.statusLabel === "Uploaded" &&
        partnerRows === 1,
      `${partnerPending.statusLabel} -> ${partnerDone.statusLabel}`,
    );
  } catch (error) {
    record("runner", false, error instanceof Error ? error.stack || error.message : String(error));
  } finally {
    if (orgId) {
      await prisma.enterpriseDocumentCustomerRequest.deleteMany({ where: { organizationId: orgId } });
      await prisma.enterpriseDealParticipant.deleteMany({ where: { organizationId: orgId } });
      await prisma.enterpriseDeal.deleteMany({ where: { organizationId: orgId } });
      await prisma.enterpriseDocumentWorkspaceAuditEvent.deleteMany({ where: { organizationId: orgId } });
      await prisma.enterpriseTransactionDocument.deleteMany({ where: { organizationId: orgId } });
      await prisma.enterpriseOpportunity.deleteMany({ where: { organizationId: orgId } });
      if (contactIds.length) await prisma.ecmContact.deleteMany({ where: { id: { in: contactIds } } });
      await prisma.organization.deleteMany({ where: { id: orgId } });
    }
    await prisma.$disconnect();
  }
  for (const item of results) console.log(`${item.status.toUpperCase()}\t${item.id}\t${item.detail}`);
  if (results.some((item) => item.status === "fail")) process.exitCode = 1;
}

main();
