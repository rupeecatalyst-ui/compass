/**
 * Subsequent company identification for a submitted Unsecured Business Loan.
 * Uses the Enterprise Company registry and the Opportunity update.
 * Refuses production and any database that is not on loopback.
 */
import assert from "node:assert/strict";
import { ecmCompanyRepository } from "@server/repositories/ecm/company.repository";
import { enterpriseOpportunityRepository } from "@server/repositories/enterprise-opportunity/enterprise-opportunity.repository";
import { prisma } from "@server/lib/prisma";

const url = process.env.DATABASE_URL ?? "";
let host = "";
try {
  host = new URL(url).hostname;
} catch {
  console.error("DATABASE_URL is not usable. Identification stopped.");
  process.exit(2);
}
if (process.env.NODE_ENV === "production" || (host !== "127.0.0.1" && host !== "localhost")) {
  console.error("Later company identification is limited to a disposable loopback database.");
  process.exit(2);
}

async function main() {
const reference = process.argv[2] || "OPP-2026-000003";
const companyName = "Westline Components";
const before = await prisma.enterpriseOpportunity.findFirst({
  where: { opportunityNumber: reference },
});
assert.ok(before, "UBL opportunity was not found.");
assert.equal(before.productCode, "BUSINESS_LOAN_UNSECURED");
assert.equal(before.primaryBorrowerKind, "company");
assert.equal(before.lifecycleStatus, "requirement_captured");
assert.equal(before.companyId, null);
assert.equal(before.borrowerLegalConstitution, "proprietorship");
assert.notEqual(before.primaryContactName, companyName);
assert.equal(
  (before.snapshot as { compassPendingCompanyResolution?: boolean } | null)?.compassPendingCompanyResolution,
  true,
);

const company = await ecmCompanyRepository.create({
  organizationId: before.organizationId,
  companyName,
  constitution: before.borrowerLegalConstitution ?? undefined,
  status: "active",
  companyScore: 20,
  createdBy: "investment-banker-certification",
  modifiedBy: "investment-banker-certification",
});
assert.equal(company.companyName, companyName);
assert.notEqual(company.companyName, before.primaryContactName);
if (before.primaryContactId) {
  await ecmCompanyRepository.linkContact({
    organizationId: before.organizationId,
    companyId: company.id,
    contactId: before.primaryContactId,
    relationRole: "authorized_signatory",
    createdBy: "investment-banker-certification",
  });
}

const snapshot = {
  ...(typeof before.snapshot === "object" && before.snapshot ? before.snapshot : {}),
  compassPendingCompanyResolution: false,
};
await enterpriseOpportunityRepository.updateOpportunity(before.organizationId, before.id, {
  companyId: company.id,
  companyName: company.companyName,
  snapshot,
  updatedBy: "investment-banker-certification",
});

const after = await prisma.enterpriseOpportunity.findFirst({ where: { id: before.id } });
assert.equal(after?.companyId, company.id);
assert.equal(after?.companyName, companyName);
assert.equal(after?.lifecycleStatus, "requirement_captured");
assert.equal(after?.borrowerLegalConstitution, "proprietorship");
assert.equal(
  (after?.snapshot as { compassPendingCompanyResolution?: boolean } | null)?.compassPendingCompanyResolution,
  false,
);
const link = before.primaryContactId
  ? await prisma.ecmCompanyContactLink.findFirst({
      where: { companyId: company.id, contactId: before.primaryContactId },
    })
  : null;
assert.equal(link?.relationRole, "authorized_signatory");
console.log(`UBL_LATER_COMPANY_IDENTIFICATION: PASS ${reference} ${companyName}`);
await prisma.$disconnect();
}

main().catch(async (error) => {
  console.error(error instanceof Error ? error.stack || error.message : error);
  await prisma.$disconnect().catch(() => undefined);
  process.exit(1);
});
