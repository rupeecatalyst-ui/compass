/**
 * Settles the engine-committed disposable Advantage. Prints amounts and codes only.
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
  const opportunity = await db.enterpriseOpportunity.findFirst({
    where: { advantageCommittedAmount: 15000, isDeleted: false },
    orderBy: { advantageCommittedAt: "desc" },
    select: { id: true, advantageCommittedAmount: true },
  });
  if (!opportunity) throw new Error("Engine commitment of 15000 was not found");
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
  async function post(action: string, extra: Record<string, unknown>) {
    const res = await fetch("http://127.0.0.1:3018/api/commercial-accounting", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ action, opportunityId: opportunity.id, ...extra }),
    });
    const body = (await res.json()) as {
      data?: { settlement?: { id?: string; amount?: string | number; status?: string } };
      error?: { code?: string };
    };
    return {
      status: res.status,
      code: body.error?.code || "",
      settlementId: body.data?.settlement?.id || "",
      amount: body.data?.settlement?.amount ?? null,
      settlementStatus: body.data?.settlement?.status || "",
    };
  }
  const key = randomBytes(8).toString("hex");
  const partial = await post("submit-advantage-settlement", {
    amount: 5000,
    settlementDate: "2026-12-04",
    idempotencyKey: `adv-partial-${key}`,
  });
  const partialPosted = partial.settlementId
    ? await post("post-advantage-settlement", { settlementId: partial.settlementId })
    : partial;
  const duplicate = await post("submit-advantage-settlement", {
    amount: 5000,
    settlementDate: "2026-12-04",
    idempotencyKey: `adv-partial-${key}`,
  });
  const rest = await post("submit-advantage-settlement", {
    amount: 10000,
    settlementDate: "2026-12-04",
    idempotencyKey: `adv-rest-${key}`,
  });
  const restPosted = rest.settlementId
    ? await post("post-advantage-settlement", { settlementId: rest.settlementId })
    : rest;
  const over = await post("submit-advantage-settlement", {
    amount: 1,
    settlementDate: "2026-12-04",
    idempotencyKey: `adv-over-${key}`,
  });
  const overPosted = over.settlementId
    ? await post("post-advantage-settlement", { settlementId: over.settlementId })
    : over;
  const reversed = restPosted.settlementId
    ? await post("void-advantage-settlement", { settlementId: restPosted.settlementId, reason: "Disposable reversal check" })
    : { status: 0, code: "NO_SETTLEMENT", settlementStatus: "" };
  const metrics = await fetch("http://127.0.0.1:3018/api/commercial-accounting", {
    headers: { authorization: `Bearer ${token}` },
  });
  const metricsBody = (await metrics.json()) as {
    data?: { organisation?: { advantageCommitments?: number | null; advantageSettlements?: number; advantageOutstanding?: number | null } };
  };
  console.log(JSON.stringify({
    committed: Number(opportunity.advantageCommittedAmount),
    partialSubmit: partial.status,
    partialPost: partialPosted.status,
    partialPostCode: partialPosted.code,
    duplicate: { status: duplicate.status, code: duplicate.code },
    restPost: restPosted.status,
    over: { status: overPosted.status, code: overPosted.code },
    reversal: { status: reversed.status, code: "code" in reversed ? reversed.code : "", settlementStatus: reversed.settlementStatus },
    metrics: {
      status: metrics.status,
      commitments: metricsBody.data?.organisation?.advantageCommitments ?? null,
      settlements: metricsBody.data?.organisation?.advantageSettlements ?? null,
      outstanding: metricsBody.data?.organisation?.advantageOutstanding ?? null,
    },
  }));
  await db.$disconnect();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "advantage settlement failed");
  process.exit(1);
});
