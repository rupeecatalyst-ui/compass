/**
 * Isolated synthetic fixtures for User Home lead-acquisition certification.
 * Refuses any database other than local c1_journey_cert.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { prisma } from "../server/lib/prisma";
import { resolvePilotOrganizationId } from "../server/repositories/ecm/organization.repository";

function assertIsolatedDatabase(): void {
  const url = process.env.DATABASE_URL ?? "";
  if (!url.includes("127.0.0.1:51081") || /supabase|pooler|hostinger|rupeecatalyst|amazonaws/i.test(url)) {
    throw new Error("Refusing to seed outside the isolated certification database.");
  }
}

function localNoon(year: number, monthIndex: number, day: number): Date {
  return new Date(year, monthIndex, day, 12, 0, 0, 0);
}

async function upsertOpportunity(input: {
  id: string;
  organizationId: string;
  opportunityNumber: string;
  customerName: string;
  sourceCode: string | null;
  createdAt: Date;
  amount: string;
  ownerUserId?: string | null;
  lifecycleStatus?: "dialogue" | "requirement_captured";
  requirementStage?: string;
}) {
  const data = {
    organizationId: input.organizationId,
    opportunityNumber: input.opportunityNumber,
    productCode: "HOME_LOAN",
    productLabel: "Home Loan",
    productFamily: "lending" as const,
    requirementStage: input.requirementStage ?? "dialogue",
    lifecycleStatus: input.lifecycleStatus ?? "dialogue",
    stageEnteredAt: input.createdAt,
    primaryContactName: input.customerName,
    requestedAmount: input.amount,
    sourceCode: input.sourceCode,
    sourceContactName: input.sourceCode?.includes("referral") ? "Synthetic Referrer" : null,
    primaryOwnerUserId: input.ownerUserId ?? null,
    archived: false,
    isDeleted: false,
    createdAt: input.createdAt,
    updatedAt: input.createdAt,
    snapshot: { labelledFixture: "lead-acquisition-dashboard", sourceCode: input.sourceCode },
  };
  return prisma.enterpriseOpportunity.upsert({
    where: { id: input.id },
    create: { id: input.id, ...data },
    update: data,
    select: { id: true, sourceCode: true, createdAt: true },
  });
}

async function main() {
  assertIsolatedDatabase();
  const identity = await prisma.$queryRaw<Array<{ database: string; port: number }>>`
    SELECT current_database() AS database, inet_server_port() AS port
  `;
  if (identity[0]?.database !== "c1_journey_cert" || Number(identity[0]?.port) !== 51081) {
    throw new Error("Isolated database identity check failed.");
  }

  const organizationId = await resolvePilotOrganizationId();
  const identitiesPath =
    process.env.C1_ISOLATED_IDENTITIES ||
    join(process.env.LOCALAPPDATA || "", "c1-journey-cert", "isolated-identities.json");
  const identities = JSON.parse(readFileSync(identitiesPath, "utf8"));
  const makerEmail = identities?.maker?.email;
  if (!makerEmail) throw new Error("Isolated maker identity is missing.");
  const maker = await prisma.user.findUnique({ where: { email: makerEmail }, select: { id: true } });
  if (!maker?.id) throw new Error("Isolated maker user is missing from the certification database.");
  const foreignOrg = await prisma.organization.upsert({
    where: { slug: "isolated-lead-acq-foreign" },
    update: { name: "Isolated Foreign Org", isActive: true },
    create: { slug: "isolated-lead-acq-foreign", name: "Isolated Foreign Org", isActive: true },
  });

  const fixtures = [
    {
      id: "lad-fix-walkin-today",
      opportunityNumber: "OPP-LAD-WALKIN-TODAY",
      customerName: "Synthetic Walk-in Today",
      sourceCode: "walk_in",
      createdAt: localNoon(2026, 11, 24),
      amount: "2500000.00",
    },
    {
      id: "lad-fix-referral-today",
      opportunityNumber: "OPP-LAD-REF-TODAY",
      customerName: "Synthetic Referral Today",
      sourceCode: "no_cost_referral",
      createdAt: localNoon(2026, 11, 24),
      amount: "1800000.00",
    },
    {
      id: "lad-fix-empref-week",
      opportunityNumber: "OPP-LAD-EMPREF-WEEK",
      customerName: "Synthetic Employee Referral Week",
      sourceCode: "employee_referral",
      createdAt: localNoon(2026, 11, 22),
      amount: "3200000.00",
    },
    {
      id: "lad-fix-walkin-month",
      opportunityNumber: "OPP-LAD-WALKIN-MONTH",
      customerName: "Synthetic Walk-in Month",
      sourceCode: "walk_in",
      createdAt: localNoon(2026, 11, 10),
      amount: "2100000.00",
    },
    {
      id: "lad-fix-referral-prev",
      opportunityNumber: "OPP-LAD-REF-PREV",
      customerName: "Synthetic Referral Previous Month",
      sourceCode: "no_cost_referral",
      createdAt: localNoon(2026, 10, 15),
      amount: "1500000.00",
    },
    {
      id: "lad-fix-unknown-today",
      opportunityNumber: "OPP-LAD-UNKNOWN-TODAY",
      customerName: "Synthetic Unknown Today",
      sourceCode: "unattributed_unknown",
      createdAt: localNoon(2026, 11, 24),
      amount: "900000.00",
    },
    {
      id: "lad-fix-unattrib-today",
      opportunityNumber: "OPP-LAD-UNATTRIB-TODAY",
      customerName: "Synthetic Unattributed Today",
      sourceCode: null,
      createdAt: localNoon(2026, 11, 24),
      amount: "800000.00",
    },
    {
      id: "lad-fix-digital-converted",
      opportunityNumber: "OPP-LAD-DIGITAL-CONV",
      customerName: "Synthetic Converted Digital",
      sourceCode: "website_compass",
      createdAt: localNoon(2026, 11, 24),
      amount: "4500000.00",
    },
    {
      id: "lad-fix-walkin-captured",
      opportunityNumber: "OPP-LAD-WALKIN-CAPTURED",
      customerName: "Synthetic Walk-in Captured",
      sourceCode: "walk_in",
      createdAt: localNoon(2026, 11, 24),
      amount: "2750000.00",
      lifecycleStatus: "requirement_captured" as const,
      requirementStage: "requirement_captured",
    },
  ] as const;

  for (const fixture of fixtures) {
    await upsertOpportunity({
      ...fixture,
      organizationId,
      ownerUserId: maker.id,
      lifecycleStatus: "lifecycleStatus" in fixture ? fixture.lifecycleStatus : "dialogue",
      requirementStage: "requirementStage" in fixture ? fixture.requirementStage : "dialogue",
    });
  }

  await upsertOpportunity({
    id: "lad-fix-foreign-offline",
    organizationId: foreignOrg.id,
    opportunityNumber: "OPP-LAD-FOREIGN-OFFLINE",
    customerName: "Synthetic Foreign Offline",
    sourceCode: "walk_in",
    createdAt: localNoon(2026, 11, 24),
    amount: "1100000.00",
  });

  console.log(`seeded=${fixtures.length + 1} orgFixtures=${fixtures.length} foreign=1`);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : "seed failed");
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
