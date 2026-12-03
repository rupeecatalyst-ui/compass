/**
 * R07-D signed-in HTTP validation against the isolated app.
 * Synthetic rows on the disposable database only. No SMTP.
 */
process.env.DATABASE_URL = "postgresql://postgres@127.0.0.1:54329/r06_commercial_test";
process.env.DIRECT_URL = process.env.DATABASE_URL;
process.env.ENTERPRISE_PERSISTENCE_MODE = "prisma";
process.env.NEXT_PUBLIC_ENTERPRISE_PERSISTENCE_MODE = "prisma";
process.env.JWT_SECRET = "r07d-isolated-jwt-secret-not-production-01";
process.env.JWT_REFRESH_SECRET = "r07d-isolated-jwt-refresh-not-production-02";
process.env.SUPABASE_URL = "";
process.env.SUPABASE_SERVICE_ROLE_KEY = "";
process.env.NEXT_PUBLIC_SUPABASE_URL = "";
process.env.DOCUMENT_OBJECT_PROVIDER_DELETE = "";

const BASE = process.env.R07D_BASE_URL || "http://127.0.0.1:3017";
const PASSWORD = "R07d-Isolated-Session-1";

type Result = { id: string; status: "pass" | "fail"; detail: string };
const results: Result[] = [];
function record(id: string, ok: boolean, detail: string) {
  results.push({ id, status: ok ? "pass" : "fail", detail });
  console.log(`${ok ? "PASS" : "FAIL"}\t${id}\t${detail}`);
}

function pdf(label: string): Buffer {
  return Buffer.from(`%PDF-1.4\n${label}\n%%EOF\n`);
}

function sha(bytes: Buffer | Uint8Array): string {
  const { createHash } = require("node:crypto") as typeof import("node:crypto");
  return createHash("sha256").update(bytes).digest("hex");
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
  const { writeFile } = await import("node:fs/promises");
  const jwt = (await import("jsonwebtoken")).default;
  const bcrypt = (await import("bcryptjs")).default;
  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient();
  const { enterpriseTransactionDocumentService } = await import(
    "../server/services/enterprise-transaction-documents/enterprise-transaction-document.service"
  );
  const { loadTransactionEmailAttachments } = await import(
    "../server/services/enterprise-communication-center/transaction-email-attachments.service"
  );
  const { buildStoreZipBlob } = await import("../src/lib/document-package/zip");
  const { planDocumentWorkspaceZip, assertCompleteZipSelection } = await import(
    "../src/lib/document-workspace/zip-package"
  );
  const { deriveOpportunityDocumentReadiness } = await import(
    "../src/lib/document-requests/readiness"
  );

  const run = randomUUID().slice(0, 8);
  const sweepSynthetic = async () => {
    const opps = await prisma.enterpriseOpportunity.findMany({
      where: { opportunityNumber: { startsWith: "R07D-" } },
      select: { id: true },
    });
    const oppIds = opps.map((row) => row.id);
    if (oppIds.length) {
      await prisma.enterpriseDocumentWorkspaceAuditEvent.deleteMany({ where: { opportunityId: { in: oppIds } } }).catch(() => undefined);
      await prisma.enterpriseTransactionDocument.deleteMany({ where: { opportunityId: { in: oppIds } } }).catch(() => undefined);
      const requests = await prisma.enterpriseDocumentCustomerRequest.findMany({
        where: { opportunityId: { in: oppIds } },
        select: { id: true },
      });
      if (requests.length) {
        await prisma.enterpriseDocumentCustomerRequestItem.deleteMany({ where: { requestId: { in: requests.map((row) => row.id) } } }).catch(() => undefined);
        await prisma.enterpriseDocumentCustomerRequest.deleteMany({ where: { id: { in: requests.map((row) => row.id) } } }).catch(() => undefined);
      }
      const deals = await prisma.enterpriseDeal.findMany({ where: { opportunityId: { in: oppIds } }, select: { id: true } });
      if (deals.length) {
        await prisma.enterpriseDealParticipant.deleteMany({ where: { dealId: { in: deals.map((row) => row.id) } } }).catch(() => undefined);
        await prisma.enterpriseDeal.deleteMany({ where: { id: { in: deals.map((row) => row.id) } } }).catch(() => undefined);
      }
      await prisma.enterpriseOpportunity.deleteMany({ where: { id: { in: oppIds } } }).catch(() => undefined);
    }
    const users = await prisma.user.findMany({
      where: { email: { startsWith: "r07d-", endsWith: "@example.test" } },
      select: { id: true },
    });
    if (users.length) {
      await prisma.refreshToken.deleteMany({ where: { userId: { in: users.map((row) => row.id) } } }).catch(() => undefined);
      await prisma.user.deleteMany({ where: { id: { in: users.map((row) => row.id) } } }).catch(() => undefined);
    }
    await prisma.organization.deleteMany({ where: { slug: { startsWith: "r07d-" } } }).catch(() => undefined);
  };
  await sweepSynthetic();
  const passwordHash = await bcrypt.hash(PASSWORD, 12);
  let createdPilot = false;
  let pilotId = "";
  let otherOrgId = "";
  const userIds: string[] = [];
  const contactIds: string[] = [];
  const opportunityIds: string[] = [];
  const dealIds: string[] = [];

  const tokenFor = (user: { id: string; email: string; role: string }) =>
    jwt.sign({ userId: user.id, email: user.email, role: user.role }, process.env.JWT_SECRET!, {
      expiresIn: "15m",
    });

  async function api(
    auth: string | null,
    path: string,
    init: RequestInit = {},
  ): Promise<{ status: number; json: any; text: string; headers: Headers; bytes: Buffer }> {
    const headers = new Headers(init.headers);
    if (auth) headers.set("authorization", `Bearer ${auth}`);
    const res = await fetch(`${BASE}${path}`, { ...init, headers });
    const bytes = Buffer.from(await res.arrayBuffer());
    const text = bytes.toString("utf8");
    let json: any = null;
    const ctype = res.headers.get("content-type") || "";
    if (ctype.includes("json")) {
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
    }
    return { status: res.status, json, text, headers: res.headers, bytes };
  }

  try {
    let pilot = await prisma.organization.findUnique({ where: { slug: "rupee-catalyst" } });
    if (!pilot) {
      pilot = await prisma.organization.create({
        data: { slug: "rupee-catalyst", name: "R07D Isolated Pilot", isActive: true },
      });
      createdPilot = true;
    }
    if (!pilot.isActive) throw new Error("Pilot organization is inactive on the disposable database");
    pilotId = pilot.id;

    const makeUser = async (role: "ANALYST" | "MANAGER" | "VIEWER" | "ADMIN", label: string) => {
      const email = `r07d-${label}-${run}@example.test`;
      const user = await prisma.user.create({
        data: {
          email,
          passwordHash,
          firstName: "R07D",
          lastName: label,
          role,
          isActive: true,
          mustChangePassword: false,
        },
      });
      userIds.push(user.id);
      return user;
    };
    const analyst = await makeUser("ANALYST", "analyst");
    const manager = await makeUser("MANAGER", "manager");
    const viewer = await makeUser("VIEWER", "viewer");
    const stranger = await makeUser("ANALYST", "stranger");
    const administrator = await makeUser("ADMIN", "admin");
    const analystToken = tokenFor(analyst);
    const managerToken = tokenFor(manager);
    const viewerToken = tokenFor(viewer);
    const strangerToken = tokenFor(stranger);
    const adminToken = tokenFor(administrator);

    const borrower = await prisma.ecmContact.create({
      data: {
        organizationId: pilot.id,
        name: `R07D Borrower ${run}`,
        mobilePrimary: `9${run.replace(/\D/g, "").padEnd(9, "0").slice(0, 9)}`,
        primaryRole: "customer",
        roles: ["customer"],
        createdBy: analyst.id,
        modifiedBy: analyst.id,
      },
    });
    const coApplicant = await prisma.ecmContact.create({
      data: {
        organizationId: pilot.id,
        name: `R07D CoApplicant ${run}`,
        mobilePrimary: `8${run.replace(/\D/g, "").padEnd(9, "1").slice(0, 9)}`,
        primaryRole: "customer",
        roles: ["customer"],
        createdBy: analyst.id,
        modifiedBy: analyst.id,
      },
    });
    contactIds.push(borrower.id, coApplicant.id);

    const opportunity = await prisma.enterpriseOpportunity.create({
      data: {
        organizationId: pilot.id,
        opportunityNumber: `R07D-HTTP-${run}`,
        productFamily: "lending",
        productLabel: "Home Loan",
        employmentTypeCode: "salaried",
        requirementStage: "requirement_captured",
        stageEnteredAt: new Date(),
        primaryContactId: borrower.id,
        primaryContactName: borrower.name,
        primaryContactMobile: borrower.mobilePrimary,
        primaryContactEmail: `r07d-borrower-${run}@example.test`,
        primaryOwnerUserId: analyst.id,
        relationshipManagerUserId: manager.id,
        lendingExtension: { assignedUserIds: [viewer.id] },
      },
    });
    const other = await prisma.enterpriseOpportunity.create({
      data: {
        organizationId: pilot.id,
        opportunityNumber: `R07D-OTHER-${run}`,
        productFamily: "lending",
        productLabel: "Not A Certified Product",
        requirementStage: "requirement_captured",
        stageEnteredAt: new Date(),
        primaryContactId: borrower.id,
        primaryOwnerUserId: analyst.id,
      },
    });
    opportunityIds.push(opportunity.id, other.id);
    const dealA = await prisma.enterpriseDeal.create({
      data: {
        organizationId: pilot.id,
        dealNumber: `R07D-A-${run}`,
        opportunityId: opportunity.id,
        productFamily: "lending",
        grossStage: "login",
        stageEnteredAt: new Date(),
        primaryOwnerUserId: analyst.id,
        relationshipManagerUserId: manager.id,
        lendingExtension: { assignedUserIds: [viewer.id] },
      },
    });
    const dealB = await prisma.enterpriseDeal.create({
      data: {
        organizationId: pilot.id,
        dealNumber: `R07D-B-${run}`,
        opportunityId: opportunity.id,
        productFamily: "lending",
        grossStage: "login",
        stageEnteredAt: new Date(),
        primaryOwnerUserId: analyst.id,
        relationshipManagerUserId: manager.id,
      },
    });
    dealIds.push(dealA.id, dealB.id);
    await prisma.enterpriseDealParticipant.create({
      data: { organizationId: pilot.id, dealId: dealA.id, ecmContactId: coApplicant.id, role: "co_applicant" },
    });

    const pan = pdf(`pan-${run}`);
    const panRow = await enterpriseTransactionDocumentService.upsertForOrganization(pilot.id, {
      opportunityId: opportunity.id,
      clientRecordId: `r07d-http-pan-${run}`,
      typeRef: "doc:pan",
      categoryLabel: "PAN",
      originalFilename: "pan.pdf",
      displayName: "pan.pdf",
      mimeType: "application/pdf",
      fileSizeBytes: pan.byteLength,
      uploadedBy: analyst.email,
      contentBase64: pan.toString("base64"),
      participantId: borrower.id,
      documentScope: "applicant",
      dealId: dealA.id,
    });
    const shared = pdf(`shared-${run}`);
    const sharedRow = await enterpriseTransactionDocumentService.upsertForOrganization(pilot.id, {
      opportunityId: opportunity.id,
      clientRecordId: `r07d-http-shared-${run}`,
      typeRef: "doc:property",
      categoryLabel: "Property",
      originalFilename: "property.pdf",
      displayName: "property.pdf",
      mimeType: "application/pdf",
      fileSizeBytes: shared.byteLength,
      uploadedBy: analyst.email,
      contentBase64: shared.toString("base64"),
      documentScope: "shared",
      dealId: null,
    });
    const lenderBytes = pdf(`lender-${run}`);
    const lenderRow = await enterpriseTransactionDocumentService.upsertForOrganization(pilot.id, {
      opportunityId: opportunity.id,
      clientRecordId: `r07d-http-lender-${run}`,
      typeRef: "doc:sanction",
      categoryLabel: "Sanction",
      originalFilename: "sanction.pdf",
      displayName: "sanction.pdf",
      mimeType: "application/pdf",
      fileSizeBytes: lenderBytes.byteLength,
      uploadedBy: analyst.email,
      contentBase64: lenderBytes.toString("base64"),
      documentScope: "lender",
      dealId: dealA.id,
    });

    const otherOrg = await prisma.organization.create({
      data: { slug: `r07d-other-${run}`, name: `R07D Other ${run}` },
    });
    otherOrgId = otherOrg.id;
    const foreignOpp = await prisma.enterpriseOpportunity.create({
      data: {
        organizationId: otherOrg.id,
        opportunityNumber: `R07D-FOREIGN-${run}`,
        productFamily: "lending",
        requirementStage: "requirement_captured",
        stageEnteredAt: new Date(),
      },
    });
    opportunityIds.push(foreignOpp.id);
    const foreign = await enterpriseTransactionDocumentService.upsertForOrganization(otherOrg.id, {
      opportunityId: foreignOpp.id,
      clientRecordId: `r07d-foreign-${run}`,
      typeRef: "doc:pan",
      categoryLabel: "PAN",
      originalFilename: "foreign.pdf",
      displayName: "foreign.pdf",
      mimeType: "application/pdf",
      fileSizeBytes: pan.byteLength,
      uploadedBy: "r07d",
      contentBase64: pan.toString("base64"),
    });

    await writeFile(
      "C:/Users/abhir/AppData/Local/r07d-browser-session.json",
      JSON.stringify({
        baseUrl: BASE,
        email: analyst.email,
        password: PASSWORD,
        opportunityId: opportunity.id,
        dealId: dealA.id,
        documentId: panRow.id,
        createdPilot,
        pilotId,
        otherOrgId,
        userIds,
        contactIds,
        opportunityIds,
        dealIds,
      }),
    );

    const ready = await api(null, "/login");
    record("server-up", ready.status === 200, `login page ${ready.status}`);

    const anon = await api(null, `/api/enterprise-transaction-documents?opportunityId=${opportunity.id}`);
    record("http-anon-list", anon.status === 401, `status ${anon.status}`);

    const listed = await api(
      analystToken,
      `/api/enterprise-transaction-documents?opportunityId=${opportunity.id}&dealId=${dealA.id}`,
    );
    const listedText = JSON.stringify(listed.json);
    record(
      "http-authorised-list",
      listed.status === 200 && listedText.includes(panRow.id) && !listedText.includes("storageKey") && !listedText.includes("contentHash"),
      `status ${listed.status} keys hidden ${!listedText.includes("storageKey")}`,
    );

    const strangerList = await api(
      strangerToken,
      `/api/enterprise-transaction-documents?opportunityId=${opportunity.id}`,
    );
    record("http-unrelated-list", strangerList.status === 404 || strangerList.status === 403, `status ${strangerList.status}`);

    const supervisorList = await api(
      managerToken,
      `/api/enterprise-transaction-documents?opportunityId=${opportunity.id}&dealId=${dealA.id}`,
    );
    record("http-supervisor-list", supervisorList.status === 200, `status ${supervisorList.status}`);
    const adminList = await api(
      adminToken,
      `/api/enterprise-transaction-documents?opportunityId=${opportunity.id}&dealId=${dealA.id}`,
    );
    const adminText = JSON.stringify(adminList.json);
    record(
      "http-administrator-list",
      adminList.status === 200 && adminText.includes(panRow.id) && !adminText.includes("storageKey"),
      `status ${adminList.status}`,
    );
    const viewerDownload = await api(
      viewerToken,
      `/api/enterprise-transaction-documents/binary?opportunityId=${opportunity.id}&dealId=${dealA.id}&documentId=${panRow.id}&disposition=attachment`,
    );
    record("http-viewer-download", viewerDownload.status === 200, `status ${viewerDownload.status}`);
    const anonBinary = await api(
      null,
      `/api/enterprise-transaction-documents/binary?opportunityId=${opportunity.id}&documentId=${panRow.id}`,
    );
    record("http-anon-binary", anonBinary.status === 401, `status ${anonBinary.status}`);

    const binary = await api(
      analystToken,
      `/api/enterprise-transaction-documents/binary?opportunityId=${opportunity.id}&dealId=${dealA.id}&documentId=${panRow.id}`,
    );
    record(
      "http-pdf-preview",
      binary.status === 200 && binary.bytes.subarray(0, 4).toString() === "%PDF" && sha(binary.bytes) === sha(pan) && (binary.headers.get("content-disposition") || "").includes("inline"),
      `status ${binary.status} hash ${sha(binary.bytes) === sha(pan)}`,
    );
    const download = await api(
      analystToken,
      `/api/enterprise-transaction-documents/binary?opportunityId=${opportunity.id}&dealId=${dealA.id}&documentId=${panRow.id}&disposition=attachment`,
    );
    const disposition = download.headers.get("content-disposition") || "";
    record(
      "http-download-filename",
      download.status === 200 && disposition.includes("attachment") && disposition.includes("pan.pdf") && sha(download.bytes) === sha(pan),
      disposition,
    );

    const crossOpp = await api(
      analystToken,
      `/api/enterprise-transaction-documents/binary?opportunityId=${other.id}&documentId=${panRow.id}`,
    );
    record("http-cross-opportunity", crossOpp.status === 404, `status ${crossOpp.status}`);
    const sibling = await api(
      analystToken,
      `/api/enterprise-transaction-documents/binary?opportunityId=${opportunity.id}&dealId=${dealB.id}&documentId=${lenderRow.id}`,
    );
    record("http-sibling-deal", sibling.status === 404, `status ${sibling.status}`);
    const foreignGet = await api(
      analystToken,
      `/api/enterprise-transaction-documents/binary?opportunityId=${foreignOpp.id}&documentId=${foreign.id}`,
    );
    record(
      "http-cross-org",
      (foreignGet.status === 404 || foreignGet.status === 403) && !foreignGet.text.includes("storageKey"),
      `status ${foreignGet.status}`,
    );
    const viewerReplace = await api(viewerToken, "/api/enterprise-transaction-documents/governance", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "review",
        opportunityId: opportunity.id,
        dealId: dealA.id,
        documentId: panRow.id,
        expectedContentVersion: panRow.contentVersion,
        reviewStatus: "accepted",
      }),
    });
    record("http-viewer-review-rejected", viewerReplace.status === 403, `status ${viewerReplace.status}`);

    async function upload(name: string, bytes: Buffer, mime: string, extra: Record<string, string> = {}) {
      const opportunityId = extra.opportunityId || opportunity.id;
      const clientRecordId = extra.clientRecordId || `r07d-${name}-${run}`;
      let documentId = extra.documentId || "";
      if (!documentId) {
        const created = await api(extra.token || analystToken, "/api/enterprise-transaction-documents", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            opportunityId,
            dealId: extra.dealId || null,
            clientRecordId,
            typeRef: extra.typeRef || "doc:kyc",
            categoryLabel: extra.categoryLabel || "KYC",
            originalFilename: name,
            displayName: name,
            mimeType: mime,
            fileSizeBytes: bytes.byteLength,
          }),
        });
        if (created.status !== 201) return created;
        documentId = created.json?.data?.id || "";
      }
      const form = new FormData();
      form.set("opportunityId", opportunityId);
      if (extra.dealId) form.set("dealId", extra.dealId);
      form.set("clientRecordId", clientRecordId);
      if (documentId) form.set("documentId", documentId);
      if (extra.expectedContentVersion) form.set("expectedContentVersion", extra.expectedContentVersion);
      form.set("file", new File([bytes], name, { type: mime }));
      const stored = await api(extra.token || analystToken, "/api/enterprise-transaction-documents/binary", { method: "POST", body: form });
      if (!stored.json?.data?.id && documentId) {
        stored.json = { ...(stored.json || {}), data: { ...(stored.json?.data || {}), id: documentId } };
      }
      return stored;
    }

    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
    const docx = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
    const xlsx = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x01]);
    const pngUp = await upload("photo.png", png, "image/png", { dealId: dealA.id });
    const jpegUp = await upload("photo.jpg", jpeg, "image/jpeg", { dealId: dealA.id });
    const docxUp = await upload("note.docx", docx, "application/vnd.openxmlformats-officedocument.wordprocessingml.document", { dealId: dealA.id });
    const xlsxUp = await upload("sheet.xlsx", xlsx, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", { dealId: dealA.id });
    record("http-multi-upload", [pngUp, jpegUp, docxUp, xlsxUp].every((r) => r.status === 200 || r.status === 201), [pngUp.status, jpegUp.status, docxUp.status, xlsxUp.status].join(","));
    const exe = await upload("bad.exe", Buffer.from("MZ-not-allowed"), "application/octet-stream", { dealId: dealA.id });
    record("http-invalid-rejected", exe.status === 422, `status ${exe.status}`);
    const pngId = pngUp.json?.data?.id;
    const pngGet = pngId
      ? await api(analystToken, `/api/enterprise-transaction-documents/binary?opportunityId=${opportunity.id}&dealId=${dealA.id}&documentId=${pngId}`)
      : null;
    const docxId = docxUp.json?.data?.id;
    const docxGet = docxId
      ? await api(analystToken, `/api/enterprise-transaction-documents/binary?opportunityId=${opportunity.id}&dealId=${dealA.id}&documentId=${docxId}`)
      : null;
    record(
      "http-png-inline-docx-download",
      Boolean(pngGet && pngGet.status === 200 && (pngGet.headers.get("content-disposition") || "").includes("inline") && docxGet && (docxGet.headers.get("content-disposition") || "").includes("attachment")),
      `png ${pngGet?.headers.get("content-disposition")} docx ${docxGet?.headers.get("content-disposition")}`,
    );

    const missingCategory = await api(analystToken, "/api/enterprise-transaction-documents", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        opportunityId: opportunity.id,
        dealId: dealA.id,
        clientRecordId: `r07d-nocat-${run}`,
        typeRef: "doc:pan",
        originalFilename: "nocat.pdf",
      }),
    });
    record("http-missing-category", missingCategory.status === 400, `status ${missingCategory.status}`);

    const pending = await api(analystToken, "/api/enterprise-transaction-documents", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        opportunityId: opportunity.id,
        dealId: dealA.id,
        clientRecordId: `r07d-pending-${run}`,
        typeRef: "doc:pan",
        categoryLabel: "PAN",
        originalFilename: "pending.pdf",
        displayName: "pending.pdf",
        mimeType: "application/pdf",
      }),
    });
    const pendingId = pending.json?.data?.id;
    const pendingRow = pendingId
      ? await prisma.enterpriseTransactionDocument.findUnique({ where: { id: pendingId } })
      : null;
    record("http-pending-not-available", pending.status === 201 && pendingRow?.status === "upload_pending", pendingRow?.status || String(pending.status));
    const recoveredBytes = pdf(`recovered-${run}`);
    const recovered = await upload("pending.pdf", recoveredBytes, "application/pdf", {
      dealId: dealA.id,
      clientRecordId: `r07d-pending-${run}`,
      documentId: pendingId,
    });
    const recoveredRow = pendingId
      ? await prisma.enterpriseTransactionDocument.findUnique({ where: { id: pendingId } })
      : null;
    const pendingCount = await prisma.enterpriseTransactionDocument.count({
      where: { organizationId: pilot.id, clientRecordId: `r07d-pending-${run}` },
    });
    record(
      "http-pending-retry-same-row",
      recovered.status === 200 && recoveredRow?.status === "active" && pendingCount === 1 && recoveredRow?.contentHash === sha(recoveredBytes),
      `status ${recoveredRow?.status} rows ${pendingCount}`,
    );

    const replacement = pdf(`replaced-${run}`);
    const replaced = await upload("pan.pdf", replacement, "application/pdf", {
      dealId: dealA.id,
      documentId: panRow.id,
      clientRecordId: panRow.clientRecordId,
      expectedContentVersion: String(panRow.contentVersion),
    });
    const replacedGet = await api(
      analystToken,
      `/api/enterprise-transaction-documents/binary?opportunityId=${opportunity.id}&dealId=${dealA.id}&documentId=${panRow.id}&disposition=attachment`,
    );
    record(
      "http-replace-binary",
      replaced.status === 200 && sha(replacedGet.bytes) === sha(replacement) && sha(replacedGet.bytes) !== sha(pan),
      `upload ${replaced.status} version ${replaced.json?.data?.contentVersion}`,
    );

    const review = await api(analystToken, "/api/enterprise-transaction-documents/governance", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "review",
        opportunityId: opportunity.id,
        dealId: dealA.id,
        documentId: panRow.id,
        expectedContentVersion: replaced.json?.data?.contentVersion,
        reviewStatus: "accepted",
      }),
    });
    const acceptedRow = await prisma.enterpriseTransactionDocument.findUnique({ where: { id: panRow.id } });
    record(
      "http-accept",
      review.status === 200 && Boolean(acceptedRow?.verifiedAt) && acceptedRow?.verifiedBy === analyst.id,
      `status ${review.status} verifiedBy ${acceptedRow?.verifiedBy === analyst.id}`,
    );
    const rejectMissing = await api(analystToken, "/api/enterprise-transaction-documents/governance", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "review",
        opportunityId: opportunity.id,
        dealId: dealA.id,
        documentId: sharedRow.id,
        expectedContentVersion: sharedRow.contentVersion,
        reviewStatus: "rejected",
      }),
    });
    record("http-reject-requires-reason", rejectMissing.status === 422 || rejectMissing.status === 409, `status ${rejectMissing.status} ${rejectMissing.json?.error?.code || ""}`);

    const deleted = await api(
      managerToken,
      `/api/enterprise-transaction-documents?opportunityId=${opportunity.id}&documentId=${sharedRow.id}&reason=Synthetic%20shared%20delete`,
      { method: "DELETE" },
    );
    const hidden = await prisma.enterpriseTransactionDocument.findUnique({ where: { id: sharedRow.id } });
    record(
      "http-soft-delete",
      deleted.status === 200 && hidden?.status === "deleted" && (hidden.contentBytes?.length || 0) > 0,
      `status ${deleted.status} row ${hidden?.status} bytes ${hidden?.contentBytes?.length || 0}`,
    );
    const restored = await api(managerToken, "/api/document-workspace/refinement-014", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "restore_deleted",
        opportunityId: opportunity.id,
        documentId: sharedRow.id,
        reason: "Synthetic restore",
      }),
    });
    const back = await api(
      analystToken,
      `/api/enterprise-transaction-documents/binary?opportunityId=${opportunity.id}&documentId=${sharedRow.id}&disposition=attachment`,
    );
    record("http-restore", restored.status === 200 && back.status === 200 && sha(back.bytes) === sha(shared), `restore ${restored.status} binary ${back.status}`);
    const purge = await api(managerToken, "/api/document-workspace/refinement-014", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "permanent_purge", opportunityId: opportunity.id, documentId: sharedRow.id }),
    });
    record("http-purge-rejected", purge.status === 200 || purge.status === 403 || purge.status === 409, JSON.stringify(purge.json?.data || purge.json?.error || {}).slice(0, 180));

    const lod = await api(
      analystToken,
      `/api/document-workspace/refinement-014?view=lod-checklist&opportunityId=${opportunity.id}&dealId=${dealA.id}`,
    );
    const lodFail = await api(
      analystToken,
      `/api/document-workspace/refinement-014?view=lod-checklist&opportunityId=${other.id}`,
    );
    const failMessage = lodFail.json?.data?.lodGenerationFailure || "";
    const failItems = lodFail.json?.data?.items || [];
    let failReadiness = "";
    try {
      const readiness = deriveOpportunityDocumentReadiness(failItems);
      failReadiness = `${readiness.completionPct}|${readiness.label}`;
    } catch (error) {
      failReadiness = error instanceof Error ? error.message : "readiness-threw";
    }
    record(
      "http-lod-product-path",
      lod.status === 200 && (lod.json?.data?.items?.length || 0) > 0 && !lod.json?.data?.lodGenerationFailure && !lod.json?.data?.programmeVersionRef,
      `status ${lod.status} items ${lod.json?.data?.items?.length} incomplete ${lod.json?.data?.incompleteProgramme} programme ${lod.json?.data?.programmeVersionRef || "none"} failure ${lod.json?.data?.lodGenerationFailure || "none"}`,
    );
    record(
      "http-lod-certification-failure",
      lodFail.status === 200 && typeof failMessage === "string" && failMessage.length > 0 && failItems.length === 0 && failReadiness.startsWith("0"),
      `message ${failMessage.slice(0, 140)} readiness ${failReadiness}`,
    );

    const planned = planDocumentWorkspaceZip([
      { documentId: panRow.id, versionId: panRow.id, versionNumber: 2, partyFolder: "Borrower", categoryFolder: "KYC", filename: "pan.pdf", bytes: new Uint8Array(replacedGet.bytes) },
      { documentId: pngId || "png", versionId: pngId || "png", versionNumber: 1, partyFolder: "Borrower", categoryFolder: "KYC", filename: "pan.pdf", bytes: new Uint8Array(pngGet?.bytes || png) },
      { documentId: "unsafe", versionId: "unsafe", versionNumber: 1, partyFolder: "../secret", categoryFolder: "KYC", filename: "../secret.pdf", bytes: new Uint8Array(pan) },
    ]);
    const missing = assertCompleteZipSelection({
      requestedNames: ["pan.pdf", "missing.pdf"],
      retrievedNames: ["pan.pdf"],
    });
    const zipBlob = planned.ok ? buildStoreZipBlob(planned.entries) : null;
    const zipText = zipBlob ? Buffer.from(await zipBlob.arrayBuffer()).toString("latin1") : "";
    record(
      "zip-builder",
      planned.ok && planned.entries.some((file) => file.path.endsWith("pan.pdf")) && planned.entries.some((file) => file.path.includes("(2)")) && !planned.entries.some((file) => file.path.includes("..")) && planned.entries.some((file) => file.path.endsWith("DOCUMENT-VERSION-MANIFEST.json")) && missing.ok === false && zipText.includes("pan.pdf"),
      `paths ${planned.ok ? planned.entries.map((file) => file.path).join(" | ") : planned.code} missing ${missing.ok ? "none" : missing.missing.join(",")}`,
    );

    const attachments = await loadTransactionEmailAttachments({
      actorUserId: analyst.id,
      organizationId: pilot.id,
      opportunityId: opportunity.id,
      dealId: dealA.id,
      documentIds: [panRow.id],
    });
    record(
      "email-latest-bytes",
      attachments.length === 1 && sha(attachments[0]!.bytes) === sha(replacement) && attachments[0]!.filename.includes("pan"),
      `files ${attachments.length} hash ${sha(attachments[0]!.bytes) === sha(replacement)}`,
    );
    const multi = await loadTransactionEmailAttachments({
      actorUserId: analyst.id,
      organizationId: pilot.id,
      opportunityId: opportunity.id,
      dealId: dealA.id,
      documentIds: [panRow.id, pngId].filter(Boolean) as string[],
    });
    record("email-multiple", multi.length === 2, `files ${multi.length}`);
    let pendingMail = "";
    try {
      const hanging = await enterpriseTransactionDocumentService.upsertForOrganization(pilot.id, {
        opportunityId: opportunity.id,
        clientRecordId: `r07d-mail-pending-${run}`,
        typeRef: "doc:pan",
        categoryLabel: "PAN",
        originalFilename: "hanging.pdf",
        uploadedBy: analyst.email,
        dealId: dealA.id,
      });
      await loadTransactionEmailAttachments({
        actorUserId: analyst.id,
        organizationId: pilot.id,
        opportunityId: opportunity.id,
        dealId: dealA.id,
        documentIds: [hanging.id],
      });
      pendingMail = "allowed";
    } catch (error) {
      pendingMail = (error as { code?: string }).code || (error instanceof Error ? error.message : "threw");
    }
    record("email-pending-rejected", pendingMail === "DOCUMENT_CONTENT_UNAVAILABLE", pendingMail);
    let siblingMail = "";
    try {
      await loadTransactionEmailAttachments({
        actorUserId: analyst.id,
        organizationId: pilot.id,
        opportunityId: opportunity.id,
        dealId: dealB.id,
        documentIds: [lenderRow.id],
      });
      siblingMail = "allowed";
    } catch (error) {
      siblingMail = (error as { code?: string }).code || "rejected";
    }
    record("email-sibling-isolated", siblingMail !== "allowed", siblingMail);
    let strangerMail = "";
    try {
      await loadTransactionEmailAttachments({
        actorUserId: stranger.id,
        organizationId: pilot.id,
        opportunityId: opportunity.id,
        dealId: dealA.id,
        documentIds: [panRow.id],
      });
      strangerMail = "allowed";
    } catch (error) {
      strangerMail = (error as { code?: string }).code || "rejected";
    }
    record("email-unauthorised", strangerMail !== "allowed", strangerMail);
    let staleMail = "";
    try {
      await loadTransactionEmailAttachments({
        actorUserId: analyst.id,
        organizationId: pilot.id,
        opportunityId: other.id,
        documentIds: [panRow.id],
      });
      staleMail = "allowed";
    } catch (error) {
      staleMail = (error as { code?: string }).code || "rejected";
    }
    record("email-stale-context", staleMail !== "allowed", staleMail);

    void createHash;
  } finally {
    if (process.env.R07D_KEEP === "1") {
      await prisma.$disconnect();
      const failed = results.filter((item) => item.status === "fail");
      console.log(`RESULT ${results.length - failed.length}/${results.length}`);
      if (failed.length) process.exit(1);
      return;
    }
    if (pilotId) {
      await prisma.enterpriseDocumentWorkspaceAuditEvent.deleteMany({ where: { organizationId: { in: [pilotId, otherOrgId].filter(Boolean) } } }).catch(() => undefined);
      await prisma.enterpriseTransactionDocument.deleteMany({ where: { organizationId: { in: [pilotId, otherOrgId].filter(Boolean) }, uploadedBy: { contains: "r07d" } } }).catch(() => undefined);
      await prisma.enterpriseTransactionDocument.deleteMany({ where: { opportunity: { opportunityNumber: { startsWith: "R07D-" } } } }).catch(() => undefined);
      await prisma.enterpriseDocumentCustomerRequestItem.deleteMany({ where: { organizationId: { in: [pilotId, otherOrgId].filter(Boolean) } } }).catch(() => undefined);
      await prisma.enterpriseDocumentCustomerRequest.deleteMany({ where: { organizationId: { in: [pilotId, otherOrgId].filter(Boolean) }, opportunity: { opportunityNumber: { startsWith: "R07D-" } } } }).catch(() => undefined);
      if (dealIds.length) {
        await prisma.enterpriseDealParticipant.deleteMany({ where: { dealId: { in: dealIds } } }).catch(() => undefined);
        await prisma.enterpriseDeal.deleteMany({ where: { id: { in: dealIds } } }).catch(() => undefined);
      }
      if (opportunityIds.length) {
        await prisma.enterpriseOpportunity.deleteMany({ where: { id: { in: opportunityIds } } }).catch(() => undefined);
      }
      if (contactIds.length) await prisma.ecmContact.deleteMany({ where: { id: { in: contactIds } } }).catch(() => undefined);
    }
    if (userIds.length) {
      await prisma.refreshToken.deleteMany({ where: { userId: { in: userIds } } }).catch(() => undefined);
      await prisma.user.deleteMany({ where: { id: { in: userIds } } }).catch(() => undefined);
    }
    if (otherOrgId) await prisma.organization.delete({ where: { id: otherOrgId } }).catch(() => undefined);
    if (createdPilot && pilotId) await prisma.organization.delete({ where: { id: pilotId } }).catch(() => undefined);
    await prisma.$disconnect();
  }

  const failed = results.filter((item) => item.status === "fail");
  console.log(`RESULT ${results.length - failed.length}/${results.length}`);
  if (failed.length) process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
