/**
 * Accounting-linked cancellation guard on the disposable server.
 * Prints status and message only.
 */
import { readFileSync } from "node:fs";

async function main() {
  const { PrismaClient } = await import("@prisma/client");
  const databaseUrl = "postgresql://postgres@127.0.0.1:54329/r06_commercial_test";
  process.env.DATABASE_URL = databaseUrl;
  const db = new PrismaClient();
  const identity = await db.$queryRaw<Array<{ name: string; port: number }>>`
    SELECT current_database() AS name, inet_server_port()::int AS port
  `;
  if (identity[0]?.name !== "r06_commercial_test" || Number(identity[0]?.port) !== 54329) {
    throw new Error("Connected database is not the disposable target");
  }
  const row = await db.enterpriseDeal.findFirst({
    where: {
      grossStage: "identified",
      accountingCase: { isNot: null },
    },
    select: { id: true, rowVersion: true, grossStage: true },
  });
  if (!row) throw new Error("No identified deal with an accounting case");
  const session = JSON.parse(readFileSync("C:/Users/abhir/AppData/Local/c1-phase3-session.json", "utf8")) as {
    email: string;
    password: string;
  };
  const login = await fetch("http://127.0.0.1:3018/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: session.email, password: session.password }),
  });
  const token = ((await login.json()) as { data?: { accessToken?: string } }).data?.accessToken ?? "";
  const res = await fetch(`http://127.0.0.1:3018/api/enterprise-deals/${row.id}/transitions`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({
      rowVersion: row.rowVersion,
      toGrossStage: row.grossStage,
      toLifecycleStatus: "cancelled",
      reason: "Phase 5 accounting-link guard",
    }),
  });
  const body = (await res.json()) as { error?: { message?: string; code?: string } };
  const after = await db.enterpriseDeal.findUnique({
    where: { id: row.id },
    select: { lifecycleStatus: true, grossStage: true },
  });
  console.log(JSON.stringify({
    status: res.status,
    code: body.error?.code || "",
    message: body.error?.message || "",
    unchanged: after?.lifecycleStatus !== "cancelled" && after?.grossStage === row.grossStage,
  }));
  await db.$disconnect();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "cancel guard failed");
  process.exit(1);
});
