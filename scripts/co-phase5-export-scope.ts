/**
 * Registry rows are the Accounting export source. Prints counts and amounts only.
 */
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

const databaseUrl = "postgresql://postgres@127.0.0.1:54329/r06_commercial_test";
process.env.DATABASE_URL = databaseUrl;
process.env.DIRECT_URL = databaseUrl;

async function main() {
  const { PrismaClient } = await import("@prisma/client");
  const { hashPassword } = await import("../server/utils/password.ts");
  const db = new PrismaClient();
  const identity = await db.$queryRaw<Array<{ name: string; port: number }>>`
    SELECT current_database() AS name, inet_server_port()::int AS port
  `;
  if (identity[0]?.name !== "r06_commercial_test" || Number(identity[0]?.port) !== 54329) {
    throw new Error("Connected database is not the disposable target");
  }
  const session = JSON.parse(readFileSync("C:/Users/abhir/AppData/Local/c1-phase3-session.json", "utf8")) as {
    email: string;
    password: string;
  };
  const analystPassword = randomBytes(18).toString("base64url");
  const viewerPassword = randomBytes(18).toString("base64url");
  const analyst = await db.user.update({
    where: { email: "release-phase5-analyst@example.test" },
    data: { passwordHash: await hashPassword(analystPassword), isActive: true },
    select: { id: true },
  });
  await db.user.update({
    where: { email: "release-phase5-viewer@example.test" },
    data: { passwordHash: await hashPassword(viewerPassword), isActive: true },
  });
  async function registry(email: string, password: string) {
    const login = await fetch("http://127.0.0.1:3018/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const token = ((await login.json()) as { data?: { accessToken?: string } }).data?.accessToken ?? "";
    const res = await fetch("http://127.0.0.1:3018/api/commercial-accounting?view=registry", {
      headers: { authorization: `Bearer ${token}` },
    });
    const body = (await res.json()) as {
      data?: { items?: Array<{ ownerUserId?: string | null; grossCommercialRevenue?: number | null }> };
      error?: { code?: string };
    };
    const items = body.data?.items ?? [];
    const gross = items.reduce((sum, row) => sum + (row.grossCommercialRevenue ?? 0), 0);
    return {
      status: res.status,
      code: body.error?.code || "",
      rows: items.length,
      gross,
      foreignOwners: items.filter((row) => row.ownerUserId && row.ownerUserId !== analyst.id).length,
    };
  }
  const admin = await registry(session.email, session.password);
  const analystResult = await registry("release-phase5-analyst@example.test", analystPassword);
  const viewer = await registry("release-phase5-viewer@example.test", viewerPassword);
  console.log(JSON.stringify({ admin, analyst: analystResult, viewer }));
  await db.$disconnect();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "export scope failed");
  process.exit(1);
});
