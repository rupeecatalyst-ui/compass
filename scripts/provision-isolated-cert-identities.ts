import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../server/utils/password";

const url = process.env.DATABASE_URL ?? "";
if (!url.includes("@127.0.0.1:51081/") || !url.includes("/c1_journey_cert")) {
  throw new Error("Refusing to write outside the isolated certification database.");
}

const prisma = new PrismaClient({ datasources: { db: { url } } });
const identities: Record<string, { email: string; password: string }> = {};

async function ensure(input: { key: string; email: string; employeeId: string; firstName: string; role: "ADMIN" | "ANALYST" }) {
  const password = randomBytes(18).toString("base64url");
  const passwordHash = await hashPassword(password);
  const existing = await prisma.user.findUnique({ where: { email: input.email }, select: { id: true } });
  const data = {
    passwordHash,
    firstName: input.firstName,
    lastName: "Fixture",
    role: input.role,
    isActive: true,
    employeeId: input.employeeId,
    aiCapabilitiesJson: {},
  };
  if (existing) await prisma.user.update({ where: { id: existing.id }, data });
  else await prisma.user.create({ data: { email: input.email, ...data } });
  identities[input.key] = { email: input.email, password };
}

async function main() {
  const identity = await prisma.$queryRaw<Array<{ database: string; port: number }>>`
    SELECT current_database() AS database, inet_server_port() AS port
  `;
  if (identity[0]?.database !== "c1_journey_cert" || Number(identity[0]?.port) !== 51081) {
    throw new Error("Isolated database identity check failed.");
  }
  await ensure({ key: "maker", email: "isolated-config-maker@example.com", employeeId: "ISOLATED-CONFIG-MAKER", firstName: "Maker", role: "ADMIN" });
  await ensure({ key: "checker", email: "isolated-config-checker@example.com", employeeId: "ISOLATED-CONFIG-CHECKER", firstName: "Checker", role: "ADMIN" });
  await ensure({ key: "management", email: "isolated-management-recipient@example.com", employeeId: "ISOLATED-MANAGEMENT", firstName: "Management", role: "ADMIN" });
  await ensure({ key: "banker", email: "isolated-banker-alpha@example.com", employeeId: "ISOLATED-BANKER-ALPHA", firstName: "Alpha", role: "ANALYST" });
  writeFileSync("C:/Users/abhir/AppData/Local/c1-journey-cert/isolated-identities.json", JSON.stringify(identities));
  console.log("IDENTITIES_READY");
  await prisma.$disconnect();
}

main().catch(async (error) => {
  console.error(error instanceof Error ? error.message : "Identity provision failed.");
  await prisma.$disconnect();
  process.exit(1);
});
