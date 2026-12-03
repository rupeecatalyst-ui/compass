/**
 * Creates one synthetic administrator on the disposable database.
 * The password is written only to the local session file.
 */
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required");
const target = new URL(databaseUrl);
if (target.hostname !== "127.0.0.1" || target.port !== "54329" || !target.pathname.includes("r06_commercial_test")) {
  throw new Error("Refusing a database that is not the disposable target");
}

async function main() {
const { PrismaClient } = await import("@prisma/client");
const { hashPassword } = await import("../server/utils/password.ts");
const db = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
const identity = await db.$queryRaw<Array<{ name: string; port: number }>>`
  SELECT current_database() AS name, inet_server_port()::int AS port
`;
if (identity[0]?.name !== "r06_commercial_test" || Number(identity[0]?.port) !== 54329) {
  throw new Error("Connected database is not the disposable target");
}
const password = randomBytes(18).toString("base64url");
const email = "release-phase3@example.test";
const hash = await hashPassword(password);
const user = await db.user.upsert({
  where: { email },
  update: { passwordHash: hash, role: "SUPER_ADMIN", isActive: true },
  create: {
    email,
    passwordHash: hash,
    firstName: "Release",
    lastName: "Phase3",
    role: "SUPER_ADMIN",
    updatedAt: new Date(),
  },
});
writeFileSync(
  "C:/Users/abhir/AppData/Local/c1-phase3-session.json",
  JSON.stringify({ email, password, userId: user.id }),
);
console.log(`SEEDED ${user.id}`);
await db.$disconnect();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "seed failed");
  process.exit(1);
});
