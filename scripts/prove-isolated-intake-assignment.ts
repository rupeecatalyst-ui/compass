import { PrismaClient } from "@prisma/client";
import { assignCompassIntakeOwner } from "@server/services/compass-customer-gateway/compass-intake-assignment.service";
import { enterpriseOpportunityService } from "@server/services/enterprise-opportunity";
import { enterpriseDealService } from "@server/services/enterprise-deal/enterprise-deal.service";
import { resolveCreateDealRcEmployee } from "@/lib/enterprise-deal/rc-employee-assignment";

const url = process.env.DATABASE_URL ?? "";
if (!url.includes("@127.0.0.1:51081/") || !url.includes("/c1_journey_cert")) {
  throw new Error("Refusing to write outside the isolated certification database.");
}

const prisma = new PrismaClient({ datasources: { db: { url } } });
const orgId = "cmrtlilr60001weys1xv2uu5t";

async function ensureUser(input: {
  email: string;
  employeeId: string;
  firstName: string;
  active: boolean;
  role?: "ANALYST" | "ADMIN" | "VIEWER" | "MANAGER";
}) {
  const role = input.role ?? "ANALYST";
  const existing = await prisma.user.findUnique({ where: { email: input.email }, select: { id: true } });
  if (existing) {
    return prisma.user.update({
      where: { id: existing.id },
      data: { isActive: input.active, firstName: input.firstName, lastName: "Fixture", role },
      select: { id: true },
    });
  }
  return prisma.user.create({
    data: {
      email: input.email,
      passwordHash: "unusable:isolated-intake-fixture",
      firstName: input.firstName,
      lastName: "Fixture",
      employeeId: input.employeeId,
      role,
      isActive: input.active,
      aiCapabilitiesJson: {},
    },
    select: { id: true },
  });
}

async function ensureContact(input: {
  mobile: string;
  name: string;
  userId: string;
  department: string;
  city: string;
  products: string;
  designation?: string;
}) {
  const profile = {
    employee: {
      designation: input.designation ?? "Investment Banker",
      department: input.department,
      city: input.city,
      authorisedProductCodes: input.products,
    },
  };
  const existing = await prisma.ecmContact.findFirst({
    where: { organizationId: orgId, mobilePrimary: input.mobile },
    select: { id: true },
  });
  if (existing) {
    return prisma.ecmContact.update({
      where: { id: existing.id },
      data: { linkedUserId: input.userId, roleProfiles: profile, enabled: true, isDeleted: false },
      select: { id: true },
    });
  }
  return prisma.ecmContact.create({
    data: {
      organizationId: orgId,
      name: input.name,
      mobilePrimary: input.mobile,
      primaryRole: "employee",
      roles: ["employee"],
      roleProfiles: profile,
      linkedUserId: input.userId,
      createdBy: "isolated-intake-fixture",
      modifiedBy: "isolated-intake-fixture",
    },
    select: { id: true },
  });
}

async function createOpportunity(label: string, city: string, ownerId?: string) {
  const source = await prisma.enterpriseOpportunity.findFirst({
    where: { organizationId: orgId },
    orderBy: { createdAt: "asc" },
  });
  if (!source) throw new Error("No isolated opportunity template is available.");
  const id = `isolated-intake-${label}`;
  const number = `OPP-INTAKE-${label}`;
  await prisma.enterpriseOpportunity.deleteMany({ where: { id } });
  return prisma.enterpriseOpportunity.create({
    data: {
      id,
      organizationId: orgId,
      opportunityNumber: number,
      productCode: "PERSONAL_LOAN",
      productLabel: "Personal Loan",
      productFamily: source.productFamily,
      requirementStage: "requirement_captured",
      lifecycleStatus: "requirement_captured",
      stageEnteredAt: new Date(),
      cityLabel: city,
      requestedAmount: "500000.00",
      primaryOwnerUserId: ownerId ?? null,
      relationshipManagerUserId: ownerId ?? null,
      sourceCode: source.sourceCode,
      snapshot: { labelledFixture: "isolated-intake-assignment", sourcePreserved: source.sourceCode },
    },
    select: { id: true, sourceCode: true, primaryOwnerUserId: true },
  });
}

async function main() {
  const identity = await prisma.$queryRaw<Array<{ database: string; port: number }>>`
    SELECT current_database() AS database, inet_server_port() AS port
  `;
  if (identity[0]?.database !== "c1_journey_cert" || Number(identity[0]?.port) !== 51081) {
    throw new Error("Isolated database identity check failed.");
  }
  const alpha = await ensureUser({ email: "isolated-banker-alpha@example.com", employeeId: "ISOLATED-BANKER-ALPHA", firstName: "Alpha", active: true });
  const beta = await ensureUser({ email: "isolated-banker-beta@example.com", employeeId: "ISOLATED-BANKER-BETA", firstName: "Beta", active: true });
  const inactive = await ensureUser({ email: "isolated-banker-inactive@example.com", employeeId: "ISOLATED-BANKER-INACTIVE", firstName: "Inactive", active: false });
  const wrongProduct = await ensureUser({ email: "isolated-banker-other-product@example.com", employeeId: "ISOLATED-BANKER-OTHER", firstName: "Other", active: true });
  const wrongCity = await ensureUser({ email: "isolated-banker-delhi@example.com", employeeId: "ISOLATED-BANKER-DELHI", firstName: "Delhi", active: true });
  const accountsAdmin = await ensureUser({ email: "isolated-accounts-admin@example.com", employeeId: "ISOLATED-ACCOUNTS-ADMIN", firstName: "Accounts", active: true, role: "ADMIN" });
  const supportViewer = await ensureUser({ email: "isolated-support-viewer@example.com", employeeId: "ISOLATED-SUPPORT-VIEWER", firstName: "Support", active: true, role: "VIEWER" });
  const authorised = "PERSONAL_LOAN,LAP,BUSINESS_LOAN_UNSECURED,EDUCATION_LOAN,WORKING_CAPITAL_SECURED,WORKING_CAPITAL_UNSECURED,HOME_LOAN,HOME_LOAN_BT";
  await ensureContact({ mobile: "9800001801", name: "Alpha Fixture", userId: alpha.id, department: "Intake Team", city: "Mumbai", products: authorised });
  await ensureContact({ mobile: "9800001802", name: "Beta Fixture", userId: beta.id, department: "Intake Team", city: "Mumbai", products: authorised });
  await ensureContact({ mobile: "9800001803", name: "Inactive Fixture", userId: inactive.id, department: "Intake Team", city: "Mumbai", products: "PERSONAL_LOAN" });
  await ensureContact({ mobile: "9800001804", name: "Other Product Fixture", userId: wrongProduct.id, department: "Intake Team", city: "Mumbai", products: "HOME_LOAN" });
  await ensureContact({ mobile: "9800001805", name: "Delhi Fixture", userId: wrongCity.id, department: "North Team", city: "Delhi", products: "PERSONAL_LOAN" });
  await ensureContact({ mobile: "9800001806", name: "Accounts Admin Fixture", userId: accountsAdmin.id, department: "Accounts", city: "Mumbai", products: authorised, designation: "Accountant" });
  await ensureContact({ mobile: "9800001807", name: "Support Viewer Fixture", userId: supportViewer.id, department: "Support", city: "Mumbai", products: authorised, designation: "Support Executive" });

  const first = await createOpportunity("A", "Mumbai");
  const second = await createOpportunity("B", "Mumbai");
  const kept = await createOpportunity("KEEP", "Mumbai", alpha.id);
  const none = await createOpportunity("NONE", "Pune");
  const assignedFirst = await assignCompassIntakeOwner({ organizationId: orgId, opportunityId: first.id, productCode: "PERSONAL_LOAN", city: "Mumbai" });
  const assignedSecond = await assignCompassIntakeOwner({ organizationId: orgId, opportunityId: second.id, productCode: "PERSONAL_LOAN", city: "Mumbai" });
  const preserved = await assignCompassIntakeOwner({ organizationId: orgId, opportunityId: kept.id, productCode: "PERSONAL_LOAN", city: "Mumbai" });
  const unassigned = await assignCompassIntakeOwner({ organizationId: orgId, opportunityId: none.id, productCode: "PERSONAL_LOAN", city: "Pune" });
  const [concurrentA, concurrentB] = await Promise.all([
    createOpportunity("C1", "Mumbai").then((row) => assignCompassIntakeOwner({ organizationId: orgId, opportunityId: row.id, productCode: "PERSONAL_LOAN", city: "Mumbai" })),
    createOpportunity("C2", "Mumbai").then((row) => assignCompassIntakeOwner({ organizationId: orgId, opportunityId: row.id, productCode: "PERSONAL_LOAN", city: "Mumbai" })),
  ]);
  const owners = [assignedFirst.userId, assignedSecond.userId, concurrentA.userId, concurrentB.userId];
  if (new Set([assignedFirst.userId, assignedSecond.userId]).size !== 2) throw new Error("Round-robin did not alternate.");
  if (owners.some((id) => id !== alpha.id && id !== beta.id)) throw new Error("An ineligible employee was assigned.");
  if (preserved.status !== "preserved" || preserved.userId !== alpha.id) throw new Error("Existing owner was not preserved.");
  if (unassigned.status !== "unassigned" || unassigned.reason !== "NO_ELIGIBLE_INVESTMENT_BANKER") throw new Error("Missing coverage did not fail closed.");
  const stored = await prisma.enterpriseOpportunity.findUnique({ where: { id: first.id }, select: { sourceCode: true, primaryOwnerUserId: true, teamId: true } });
  if (stored?.sourceCode !== first.sourceCode) throw new Error("Customer source changed.");
  if (stored?.teamId) throw new Error("Department was stored as a team.");
  if (stored?.primaryOwnerUserId === accountsAdmin.id || stored?.primaryOwnerUserId === supportViewer.id) {
    throw new Error("An unauthorised employee was assigned.");
  }
  const inherited = resolveCreateDealRcEmployee({
    opportunity: { primaryOwnerUserId: stored?.primaryOwnerUserId, relationshipManagerUserId: stored?.primaryOwnerUserId, relationshipManagerName: "Alpha Fixture" },
    actorUserId: "website-actor",
  });
  if (inherited.source !== "inherited" || inherited.userId !== stored?.primaryOwnerUserId) throw new Error("Deal inheritance did not follow the opportunity owner.");
  const duplicatePairs = await prisma.enterpriseOpportunity.groupBy({
    by: ["id"],
    where: { id: { in: ["isolated-intake-C1", "isolated-intake-C2"] } },
    _count: true,
  });
  if (duplicatePairs.length !== 2) throw new Error("Concurrent assignment lost an opportunity.");
  await enterpriseOpportunityService.updateOpportunity(first.id, { primaryOwnerUserId: beta.id }, alpha.id);
  const reassigned = await prisma.enterpriseOpportunity.findUnique({
    where: { id: first.id },
    select: { primaryOwnerUserId: true, sourceCode: true },
  });
  if (reassigned?.primaryOwnerUserId !== beta.id || reassigned.sourceCode !== first.sourceCode) {
    throw new Error("Authorised reassignment did not preserve the customer source.");
  }
  const lender = await prisma.enterpriseLender.findFirst({
    where: { organizationId: orgId, isDeleted: false },
    select: { id: true },
  });
  if (!lender || !assignedSecond.userId) throw new Error("Deal inheritance fixture is incomplete.");
  await prisma.enterpriseDeal.deleteMany({ where: { opportunityId: second.id } });
  const created = await enterpriseDealService.createDeal({
    opportunityId: second.id,
    lenderId: lender.id,
    productFamily: "lending",
    grossStage: "identified",
    productCode: "PERSONAL_LOAN",
    productLabel: "Personal Loan",
  }, assignedSecond.userId);
  const dealId = created && typeof created === "object" && "id" in created ? String(created.id) : "";
  const deal = await prisma.enterpriseDeal.findFirst({
    where: { id: dealId, opportunityId: second.id },
    select: { primaryOwnerUserId: true, relationshipManagerUserId: true },
  });
  if (deal?.primaryOwnerUserId !== assignedSecond.userId || deal.relationshipManagerUserId !== assignedSecond.userId) {
    throw new Error("Created deal did not inherit the opportunity owner.");
  }
  console.log(`INTAKE_ASSIGNMENT first=${assignedFirst.userId === alpha.id ? "alpha" : "beta"} second=${assignedSecond.userId === alpha.id ? "alpha" : "beta"} preserved=alpha unassigned=${unassigned.reason} concurrent=${concurrentA.userId === concurrentB.userId ? "same" : "distinct"}`);
  await prisma.$disconnect();
}

main().catch(async (error) => {
  console.error(error instanceof Error ? error.message : "Intake assignment proof failed.");
  await prisma.$disconnect();
  process.exit(1);
});
