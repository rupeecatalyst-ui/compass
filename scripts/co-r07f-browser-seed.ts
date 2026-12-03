/**
 * Keeps one synthetic Document Workspace on the disposable database for signed-in browser checks.
 * Password is written only to the local session file. It is not printed.
 */
process.env.DATABASE_URL = "postgresql://postgres@127.0.0.1:54329/r06_commercial_test";
process.env.DIRECT_URL = process.env.DATABASE_URL;
process.env.ENTERPRISE_PERSISTENCE_MODE = "prisma";
process.env.NEXT_PUBLIC_ENTERPRISE_PERSISTENCE_MODE = "prisma";
process.env.SUPABASE_URL = "";
process.env.SUPABASE_SERVICE_ROLE_KEY = "";
process.env.DOCUMENT_OBJECT_PROVIDER_DELETE = "";

import { createRequire } from "node:module";
import { randomUUID, createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";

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

function validPdf(label: string): Buffer {
  const objects = [
    "1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n",
    "2 0 obj<</Type/Pages/Count 1/Kids[3 0 R]>>endobj\n",
    "3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 240 120]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n",
    `4 0 obj<</Length ${label.length + 28}>>stream\nBT /F1 12 Tf 20 60 Td (${label}) Tj ET\nendstream\nendobj\n`,
    "5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\n",
  ];
  let body = "%PDF-1.4\n";
  const offsets = [0];
  for (const object of objects) {
    offsets.push(body.length);
    body += object;
  }
  const xrefAt = body.length;
  let xref = `xref\n0 6\n0000000000 65535 f \n`;
  for (let index = 1; index <= 5; index += 1) {
    xref += `${String(offsets[index]).padStart(10, "0")} 00000 n \n`;
  }
  body += `${xref}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${xrefAt}\n%%EOF\n`;
  return Buffer.from(body);
}

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const JPEG = Buffer.from(
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wCEAAkGBxAQEBUQEA8QDw8PDxAQDw8NDQ0NDQ0NDQ0NFREWFhURFRUYHSggGBolGxUVITEhJSkrLi4uFx8zODMtNygtLisBCgoKDg0OGhAQGy0lHyUtLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLf/AABEIAAMABAMBIgACEQEDEQH/xAAnAAEBAAAAAAAAAAAAAAAAAAAABAUHAQEAAAAAAAAAAAAAAAAAAAAA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AJVAA//Z",
  "base64",
);

async function main() {
  const bcrypt = (await import("bcryptjs")).default;
  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient();
  const gate = await prisma.$queryRaw<Array<{ db: string; port: number }>>`
    SELECT current_database() AS db, inet_server_port() AS port`;
  if (gate[0]?.db !== "r06_commercial_test" || Number(gate[0]?.port) !== 54329) {
    throw new Error("refused database");
  }
  const { enterpriseTransactionDocumentService } = await import(
    "../server/services/enterprise-transaction-documents/enterprise-transaction-document.service"
  );
  const run = randomUUID().slice(0, 8);
  const password = `r07f-${run}-isolated`;
  const passwordHash = await bcrypt.hash(password, 12);
  const pilot = await prisma.organization.findUnique({ where: { slug: "rupee-catalyst" } });
  if (!pilot?.isActive) throw new Error("pilot organisation missing");
  const user = await prisma.user.create({
    data: {
      email: `r07f-browser-${run}@example.test`,
      passwordHash,
      firstName: "R07F",
      lastName: "Browser",
      role: "ADMIN",
      isActive: true,
      mustChangePassword: false,
    },
  });
  const contact = await prisma.ecmContact.create({
    data: {
      organizationId: pilot.id,
      name: `R07F Borrower ${run}`,
      mobilePrimary: "9000000001",
      primaryRole: "customer",
      roles: ["customer"],
      createdBy: user.id,
      modifiedBy: user.id,
    },
  });
  const opportunity = await prisma.enterpriseOpportunity.create({
    data: {
      organizationId: pilot.id,
      opportunityNumber: `R07F-BROWSER-${run}`,
      productFamily: "lending",
      productLabel: "Home Loan",
      employmentTypeCode: "salaried",
      requirementStage: "requirement_captured",
      stageEnteredAt: new Date(),
      primaryContactId: contact.id,
      primaryContactName: contact.name,
      primaryContactMobile: contact.mobilePrimary,
      primaryContactEmail: `r07f-borrower-${run}@example.test`,
      primaryOwnerUserId: user.id,
    },
  });
  const deal = await prisma.enterpriseDeal.create({
    data: {
      organizationId: pilot.id,
      dealNumber: `R07F-BROWSER-${run}`,
      opportunityId: opportunity.id,
      productFamily: "lending",
      grossStage: "login",
      stageEnteredAt: new Date(),
      primaryOwnerUserId: user.id,
    },
  });
  const files = [
    { name: "identity.pdf", mime: "application/pdf", bytes: validPdf("R07F preview") },
    { name: "photo.png", mime: "image/png", bytes: PNG },
    { name: "photo.jpg", mime: "image/jpeg", bytes: JPEG },
    { name: "letter.docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", bytes: Buffer.from("PK\u0003\u0004r07f-docx") },
    { name: "sheet.xlsx", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", bytes: Buffer.from("PK\u0003\u0004r07f-xlsx") },
  ];
  const stored = [];
  for (const file of files) {
    const row = await enterpriseTransactionDocumentService.upsertForOrganization(pilot.id, {
      opportunityId: opportunity.id,
      dealId: deal.id,
      clientRecordId: `r07f-browser-${run}-${file.name}`,
      typeRef: "doc:pan",
      categoryLabel: "PAN",
      originalFilename: file.name,
      displayName: file.name,
      mimeType: file.mime,
      fileSizeBytes: file.bytes.byteLength,
      uploadedBy: user.email,
      contentBase64: file.bytes.toString("base64"),
      participantId: contact.id,
      documentScope: "applicant",
    });
    stored.push({
      id: row.id,
      name: file.name,
      sha256: createHash("sha256").update(file.bytes).digest("hex"),
    });
  }
  const sessionPath = "C:/Users/abhir/AppData/Local/r07f-browser-session.json";
  await writeFile(
    sessionPath,
    JSON.stringify({
      email: user.email,
      password,
      opportunityId: opportunity.id,
      dealId: deal.id,
      documents: stored,
      url: `http://127.0.0.1:3017/document-workspace?opportunityId=${opportunity.id}&dealId=${deal.id}`,
    }),
  );
  console.log(`SEEDED ${user.email} ${opportunity.opportunityNumber} files ${stored.length}`);
  console.log(sessionPath);
  await prisma.$disconnect();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
