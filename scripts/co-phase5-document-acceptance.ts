/**
 * Disposable Document Workspace acceptance. Prints statuses and counts only.
 */
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

const opportunityId = "cmx7yi22d00ndwenkbehd779j";
const base = "http://127.0.0.1:3018";

function pdfBytes() {
  return Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
}
function pngBytes() {
  return Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64",
  );
}
function jpegBytes() {
  return Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]);
}
function officeBytes() {
  return Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00]);
}

async function main() {
  const session = JSON.parse(readFileSync("C:/Users/abhir/AppData/Local/c1-phase3-session.json", "utf8")) as {
    email: string;
    password: string;
  };
  const login = await fetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: session.email, password: session.password }),
  });
  const token = ((await login.json()) as { data?: { accessToken?: string } }).data?.accessToken ?? "";
  const auth = { authorization: `Bearer ${token}` };

  async function createRecord(input: { name: string; mime: string; bytes: Buffer; scope?: string }) {
    const clientRecordId = `phase5-${randomBytes(6).toString("hex")}`;
    const meta = await fetch(`${base}/api/enterprise-transaction-documents`, {
      method: "POST",
      headers: { ...auth, "content-type": "application/json" },
      body: JSON.stringify({
        opportunityId,
        clientRecordId,
        typeRef: "doc:pan",
        categoryLabel: "Identity",
        originalFilename: input.name,
        displayName: input.name,
        mimeType: input.mime,
        fileSizeBytes: input.bytes.byteLength,
        documentScope: input.scope || "applicant",
        uploadedBy: session.email,
        uploadSource: "manual_upload",
      }),
    });
    const metaBody = (await meta.json()) as { data?: { id?: string }; error?: { code?: string } };
    return { status: meta.status, code: metaBody.error?.code || "", id: metaBody.data?.id || "", clientRecordId };
  }

  async function upload(input: { id: string; name: string; mime: string; bytes: Buffer; version?: number }) {
    const form = new FormData();
    form.set("opportunityId", opportunityId);
    form.set("documentId", input.id);
    if (input.version != null) form.set("expectedContentVersion", String(input.version));
    form.set("file", new File([input.bytes], input.name, { type: input.mime }));
    const res = await fetch(`${base}/api/enterprise-transaction-documents/binary`, {
      method: "POST",
      headers: auth,
      body: form,
    });
    const body = (await res.json()) as { data?: { contentVersion?: number }; error?: { code?: string } };
    return { status: res.status, code: body.error?.code || "", version: body.data?.contentVersion ?? null };
  }

  async function preview(id: string, attachment = false) {
    const query = attachment ? "&disposition=attachment" : "";
    const res = await fetch(
      `${base}/api/enterprise-transaction-documents/binary?opportunityId=${opportunityId}&documentId=${id}${query}`,
      { headers: auth },
    );
    const bytes = Buffer.from(await res.arrayBuffer());
    return {
      status: res.status,
      type: res.headers.get("content-type") || "",
      disposition: (res.headers.get("content-disposition") || "").split(";")[0],
      bytes: bytes.byteLength,
      magic: bytes.subarray(0, 4).toString("hex"),
    };
  }

  const files = [
    { key: "pdf", name: "phase5-synthetic.pdf", mime: "application/pdf", bytes: pdfBytes(), magic: "25504446" },
    { key: "png", name: "phase5-synthetic.png", mime: "image/png", bytes: pngBytes(), magic: "89504e47" },
    { key: "jpeg", name: "phase5-synthetic.jpg", mime: "image/jpeg", bytes: jpegBytes(), magic: "ffd8ffe0" },
    { key: "docx", name: "phase5-synthetic.docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", bytes: officeBytes(), magic: "504b0304" },
    { key: "xlsx", name: "phase5-synthetic.xlsx", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", bytes: officeBytes(), magic: "504b0304" },
  ];
  const stored: Record<string, { id: string; preview: Awaited<ReturnType<typeof preview>> }> = {};
  for (const file of files) {
    const created = await createRecord(file);
    const put = created.id ? await upload({ ...file, id: created.id, version: 1 }) : { status: 0, code: created.code, version: null };
    const seen = created.id && put.status === 200 ? await preview(created.id, file.key === "docx" || file.key === "xlsx") : null;
    stored[file.key] = {
      id: created.id,
      preview: seen || { status: put.status, type: "", disposition: "", bytes: 0, magic: "", },
    };
    stored[file.key].preview = {
      ...stored[file.key].preview,
      status: seen?.status || put.status,
    };
    (stored[file.key] as { create?: number; upload?: number; expectedMagic?: boolean }).create = created.status;
    (stored[file.key] as { upload?: number }).upload = put.status;
    (stored[file.key] as { expectedMagic?: boolean }).expectedMagic = seen?.magic === file.magic;
  }

  const pdfId = stored.pdf.id;
  const raced = pdfId
    ? await Promise.all([
        upload({ id: pdfId, name: "phase5-synthetic.pdf", mime: "application/pdf", bytes: pdfBytes(), version: 1 }),
        upload({ id: pdfId, name: "phase5-synthetic.pdf", mime: "application/pdf", bytes: pdfBytes(), version: 1 }),
      ])
    : [];

  const rejectedFile = await createRecord({
    name: "phase5-bad.pdf",
    mime: "application/pdf",
    bytes: pngBytes(),
  });
  const bad = rejectedFile.id
    ? await upload({ id: rejectedFile.id, name: "phase5-bad.pdf", mime: "application/pdf", bytes: pngBytes(), version: 1 })
    : { status: rejectedFile.status, code: rejectedFile.code, version: null };
  const retriedFile = await createRecord({
    name: "phase5-retry.pdf",
    mime: "application/pdf",
    bytes: pdfBytes(),
  });
  const retried = retriedFile.id
    ? await upload({ id: retriedFile.id, name: "phase5-retry.pdf", mime: "application/pdf", bytes: pdfBytes(), version: 1 })
    : { status: retriedFile.status, code: retriedFile.code, version: null };

  const shared = await createRecord({
    name: "phase5-shared.pdf",
    mime: "application/pdf",
    bytes: pdfBytes(),
    scope: "shared",
  });
  if (shared.id) await upload({ id: shared.id, name: "phase5-shared.pdf", mime: "application/pdf", bytes: pdfBytes(), version: 1 });
  const removed = shared.id
    ? await fetch(`${base}/api/document-workspace/refinement-014`, {
        method: "POST",
        headers: { ...auth, "content-type": "application/json" },
        body: JSON.stringify({
          action: "move_to_deleted",
          opportunityId,
          documentId: shared.id,
          reason: "Disposable shared-document restoration check",
        }),
      })
    : null;
  const restored = shared.id
    ? await fetch(`${base}/api/document-workspace/refinement-014`, {
        method: "POST",
        headers: { ...auth, "content-type": "application/json" },
        body: JSON.stringify({
          action: "restore_deleted",
          opportunityId,
          documentId: shared.id,
          reason: "Disposable shared-document restoration check",
        }),
      })
    : null;
  const listed = await fetch(`${base}/api/enterprise-transaction-documents?opportunityId=${opportunityId}`, { headers: auth });
  const listedBody = (await listed.json()) as { data?: { items?: Array<{ id: string; documentScope?: string; status?: string }> } };
  const sharedRow = (listedBody.data?.items || []).find((row) => row.id === shared.id);

  const pkgId = `phase5-folder-${randomBytes(4).toString("hex")}`;
  const folder = await fetch(`${base}/api/enterprise-document-packages`, {
    method: "POST",
    headers: { ...auth, "content-type": "application/json" },
    body: JSON.stringify({
      opportunityId,
      clientPackageId: pkgId,
      folderName: "phase5-synthetic-folder",
      documentIds: [stored.pdf.id, stored.png.id, retriedFile.id].filter(Boolean),
      relativePaths: {
        [stored.pdf.id]: "identity/phase5-synthetic.pdf",
        [stored.png.id]: "identity/phase5-synthetic.png",
        [retriedFile.id]: "identity/phase5-retry.pdf",
      },
      uploadedBy: session.email,
    }),
  });
  const folderBody = (await folder.json()) as { data?: { item?: { id?: string; documentIds?: string[] } }; error?: { code?: string } };

  const { buildStoreZipBlob } = await import("../src/lib/document-package/zip.ts");
  const zip = buildStoreZipBlob([
    { path: "phase5-synthetic-folder/identity/phase5-synthetic.pdf", data: pdfBytes() },
    { path: "phase5-synthetic-folder/identity/phase5-synthetic.png", data: pngBytes() },
  ]);
  const zipBytes = Buffer.from(await zip.arrayBuffer());

  const lod = await fetch(
    `${base}/api/document-workspace/refinement-014?view=lod-checklist&opportunityId=${opportunityId}`,
    { headers: auth },
  );
  const lodBody = (await lod.json()) as {
    data?: { items?: Array<{ typeRef?: string; documentTypeRef?: string }>; incompleteProgramme?: boolean };
    error?: { code?: string };
  };
  const lodItems = lodBody.data?.items || [];

  const email = await fetch(`${base}/api/document-workspace/refinement-014`, {
    method: "POST",
    headers: { ...auth, "content-type": "application/json" },
    body: JSON.stringify({
      action: "compose_validate",
      opportunityId,
      documentIds: [stored.pdf.id].filter(Boolean),
      to: ["release-phase5-dry-run@example.test"],
      cc: [],
      htmlBody: "<p>Disposable attachment check. Do not send.</p>",
    }),
  });
  const emailBody = (await email.json()) as { data?: Record<string, unknown>; error?: { code?: string } };

  const deals = await fetch(`${base}/api/enterprise-opportunities/${opportunityId}/deals`, { headers: auth });
  const dealBody = (await deals.json()) as { data?: { items?: Array<{ id: string; lenderId?: string | null }> } };

  console.log(JSON.stringify({
    files: Object.fromEntries(Object.entries(stored).map(([key, value]) => [key, {
      create: (value as { create?: number }).create,
      upload: (value as { upload?: number }).upload,
      preview: value.preview.status,
      type: value.preview.type,
      disposition: value.preview.disposition,
      bytes: value.preview.bytes,
      magicMatches: (value as { expectedMagic?: boolean }).expectedMagic,
    }])),
    replacement: raced.map((row) => ({ status: row.status, code: row.code, version: row.version })),
    folderReject: { status: bad.status, code: bad.code },
    folderRetry: { status: retried.status, code: retried.code, version: retried.version },
    package: { status: folder.status, code: folderBody.error?.code || "", files: folderBody.data?.item?.documentIds?.length || 0 },
    zip: { bytes: zipBytes.byteLength, magic: zipBytes.subarray(0, 2).toString("utf8"), entries: zipBytes.includes(Buffer.from("phase5-synthetic.pdf")) },
    shared: {
      create: shared.status,
      remove: removed?.status || 0,
      restore: restored?.status || 0,
      scope: sharedRow?.documentScope || "",
      status: sharedRow?.status || "",
    },
    lod: {
      status: lod.status,
      code: lodBody.error?.code || "",
      items: lodItems.length,
      mapped: lodItems.filter((item) => Boolean(item.typeRef || item.documentTypeRef)).length,
      incompleteProgramme: lodBody.data?.incompleteProgramme === true,
    },
    emailDryRun: {
      status: email.status,
      code: emailBody.error?.code || "",
      keys: Object.keys(emailBody.data || {}),
      dispatched: JSON.stringify(emailBody.data || {}).includes("\"sent\":true"),
    },
    siblings: {
      status: deals.status,
      deals: dealBody.data?.items?.length || 0,
      distinctLenders: new Set((dealBody.data?.items || []).map((row) => row.lenderId || "")).size,
    },
  }));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "document acceptance failed");
  process.exit(1);
});
