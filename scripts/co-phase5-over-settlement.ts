/**
 * Confirms an Advantage settlement above the remaining commitment is rejected
 * with the business-validation status and creates no row.
 */
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

const databaseUrl = "postgresql://postgres@127.0.0.1:54329/r06_commercial_test";
process.env.DATABASE_URL = databaseUrl;

async function main() {
  const { PrismaClient } = await import("@prisma/client");
  const db = new PrismaClient();
  const identity = await db.$queryRaw<Array<{ name: string; port: number }>>`
    SELECT current_database() AS name, inet_server_port()::int AS port
  `;
  if (identity[0]?.name !== "r06_commercial_test" || Number(identity[0]?.port) !== 54329) {
    throw new Error("Connected database is not the disposable target");
  }
  const posted = await db.enterpriseAdvantageSettlement.findFirst({
    where: { status: "posted", amount: 5000, opportunity: { advantageCommittedAmount: 15000, isDeleted: false } },
    select: { opportunityId: true },
  });
  if (!posted) throw new Error("Posted 5000 settlement on the 15000 commitment was not found");
  const opportunity = { id: posted.opportunityId };
  const accidental = await db.enterpriseAdvantageSettlement.findFirst({
    where: { status: "submitted", amount: 10001, opportunity: { advantageCommittedAmount: 15000 } },
    select: { id: true },
  });
  const before = await db.enterpriseAdvantageSettlement.groupBy({
    by: ["status"],
    where: { opportunityId: opportunity.id },
    _count: { _all: true },
    _sum: { amount: true },
  });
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
  let accidentalReject: { status: number; code: string } | null = null;
  if (accidental) {
    const reject = await fetch("http://127.0.0.1:3018/api/commercial-accounting", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({
        action: "reject-advantage-settlement",
        settlementId: accidental.id,
        reason: "Disposable probe selected an unsettled commitment",
      }),
    });
    const rejectBody = (await reject.json()) as { error?: { code?: string } };
    accidentalReject = { status: reject.status, code: rejectBody.error?.code || "" };
  }
  const res = await fetch("http://127.0.0.1:3018/api/commercial-accounting", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({
      action: "submit-advantage-settlement",
      opportunityId: opportunity.id,
      amount: 10001,
      settlementDate: "2026-12-04",
      idempotencyKey: `adv-over-status-${randomBytes(6).toString("hex")}`,
    }),
  });
  const body = (await res.json()) as { error?: { code?: string }; data?: { settlement?: { id?: string } } };
  const after = await db.enterpriseAdvantageSettlement.groupBy({
    by: ["status"],
    where: { opportunityId: opportunity.id },
    _count: { _all: true },
    _sum: { amount: true },
  });
  console.log(JSON.stringify({
    accidentalReject,
    status: res.status,
    code: body.error?.code || "",
    createdId: body.data?.settlement?.id || "",
    before: before.map((row) => ({ status: row.status, count: row._count._all, amount: Number(row._sum.amount) })),
    after: after.map((row) => ({ status: row.status, count: row._count._all, amount: Number(row._sum.amount) })),
  }));
  await db.$disconnect();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "over settlement check failed");
  process.exit(1);
});
