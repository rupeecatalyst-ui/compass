/**
 * Follow-up: distinct-byte replacement race and shared restore of an unused type.
 * Prints statuses only.
 */
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

const opportunityId = "cmx7yi22d00ndwenkbehd779j";
const base = "http://127.0.0.1:3018";

function pdf(marker: string) {
  return Buffer.from(`%PDF-1.4\n% ${marker}\ntrailer<<>>\n%%EOF\n`);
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
  const auth = { authorization: `Bearer ${token}`, "content-type": "application/json" };

  async function create(typeRef: string, name: string) {
    const res = await fetch(`${base}/api/enterprise-transaction-documents`, {
      method: "POST",
      headers: auth,
      body: JSON.stringify({
        opportunityId,
        clientRecordId: `phase5-${randomBytes(6).toString("hex")}`,
        typeRef,
        categoryLabel: "Identity",
        originalFilename: name,
        displayName: name,
        mimeType: "application/pdf",
        fileSizeBytes: 40,
        documentScope: "shared",
        uploadedBy: session.email,
        uploadSource: "manual_upload",
      }),
    });
    const body = (await res.json()) as { data?: { id?: string }; error?: { code?: string } };
    return { status: res.status, id: body.data?.id || "", code: body.error?.code || "" };
  }

  async function put(id: string, marker: string, version: number) {
    const form = new FormData();
    form.set("opportunityId", opportunityId);
    form.set("documentId", id);
    form.set("expectedContentVersion", String(version));
    form.set("file", new File([pdf(marker)], "phase5-race.pdf", { type: "application/pdf" }));
    const res = await fetch(`${base}/api/enterprise-transaction-documents/binary`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      body: form,
    });
    const body = (await res.json()) as { data?: { contentVersion?: number }; error?: { code?: string } };
    return { status: res.status, code: body.error?.code || "", version: body.data?.contentVersion ?? null };
  }

  const raceDoc = await create("doc:pan", "phase5-race.pdf");
  const first = raceDoc.id ? await put(raceDoc.id, "first", 1) : { status: 0, code: "", version: null };
  const raced = raceDoc.id
    ? await Promise.all([put(raceDoc.id, "left", first.version || 1), put(raceDoc.id, "right", first.version || 1)])
    : [];

  const shared = await create("doc:phase5-shared-only", "phase5-shared-only.pdf");
  const uploaded = shared.id ? await put(shared.id, "shared", 1) : { status: 0, code: "" };
  async function action(name: string) {
    const res = await fetch(`${base}/api/document-workspace/refinement-014`, {
      method: "POST",
      headers: auth,
      body: JSON.stringify({
        action: name,
        opportunityId,
        documentId: shared.id,
        reason: "Disposable shared-document restoration check",
      }),
    });
    const body = (await res.json()) as { data?: { status?: string; blockedByNewer?: boolean }; error?: { code?: string } };
    return { status: res.status, code: body.error?.code || "", restored: body.data?.status || "", blocked: body.data?.blockedByNewer === true };
  }
  const removed = shared.id ? await action("move_to_deleted") : { status: 0, code: "", restored: "", blocked: false };
  const restored = shared.id ? await action("restore_deleted") : { status: 0, code: "", restored: "", blocked: false };

  console.log(JSON.stringify({
    first,
    raced,
    sharedCreate: shared.status,
    sharedUpload: uploaded.status,
    removed: removed.status,
    restored,
  }));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "follow-up failed");
  process.exit(1);
});
