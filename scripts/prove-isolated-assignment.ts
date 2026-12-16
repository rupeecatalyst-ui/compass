import { randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const url = process.env.DATABASE_URL ?? "";
if (!url.includes("@127.0.0.1:51081/") || !url.includes("/c1_journey_cert")) {
  throw new Error("Refusing to write outside the isolated certification database.");
}
const prisma = new PrismaClient({ datasources: { db: { url } } });

async function main() {
  const existing = await prisma.user.findUnique({ where: { email: "isolated-scoring-employee@example.com" }, select: { id: true } });
  const employee = existing ?? await prisma.user.create({
    data: {
      email: "isolated-scoring-employee@example.com",
      passwordHash: `unusable:${randomBytes(32).toString("hex")}`,
      firstName: "Technical Fixture",
      lastName: "Employee",
      employeeId: "ISOLATED-SCORING-EMPLOYEE",
      role: "ANALYST",
      isActive: true,
      aiCapabilitiesJson: {},
    },
    select: { id: true, employeeId: true },
  });
  const owners = await prisma.enterpriseOpportunity.groupBy({
    by: ["primaryOwnerUserId"],
    _count: true,
  });
  console.log(`ISOLATED_EMPLOYEE ${employee.employeeId}`);
  console.log(`OPPORTUNITY_OWNER_GROUPS ${owners.map((row) => `${row.primaryOwnerUserId ?? "null"}:${row._count}`).join(",")}`);
  await prisma.$disconnect();
}

main().catch(async (error) => {
  console.error(error instanceof Error ? error.message : "Assignment proof failed.");
  await prisma.$disconnect();
  process.exit(1);
});
