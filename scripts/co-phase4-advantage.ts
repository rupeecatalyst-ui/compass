/**
 * Asks the COMPASS Advantage engine for the journey Opportunity, then settles through HTTP.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const databaseUrl = "postgresql://postgres@127.0.0.1:54329/r06_commercial_test";
process.env.DATABASE_URL = databaseUrl;
process.env.DIRECT_URL = databaseUrl;
process.env.ENTERPRISE_PERSISTENCE_MODE = "prisma";

async function main() {
  const require = createRequire(import.meta.url);
  const serverOnly = require.resolve("server-only");
  require.cache[serverOnly] = { id: serverOnly, filename: serverOnly, loaded: true, exports: {}, children: [], paths: [] } as NodeModule;
  const ledger = JSON.parse(readFileSync("C:/Users/abhir/AppData/Local/c1-phase4-ledger.json", "utf8")) as {
    opportunityId: string;
  };
  const { PrismaClient } = await import("@prisma/client");
  const db = new PrismaClient();
  const identity = await db.$queryRaw<Array<{ name: string; port: number }>>`
    SELECT current_database() AS name, inet_server_port()::int AS port
  `;
  if (identity[0]?.name !== "r06_commercial_test" || Number(identity[0]?.port) !== 54329) {
    throw new Error("Connected database is not the disposable target");
  }
  const opportunity = await db.enterpriseOpportunity.findUnique({
    where: { id: ledger.opportunityId },
    select: { id: true, organizationId: true, opportunityNumber: true, createdAt: true, snapshot: true, requestedAmount: true },
  });
  if (!opportunity) throw new Error("Journey opportunity is missing");
  const { computeCompassAdvantage } = await import("../server/services/compass-customer-gateway/compass-advantage.service.ts");
  const advantage = await computeCompassAdvantage({
    organizationId: opportunity.organizationId,
    opportunityId: opportunity.id,
    opportunityReference: opportunity.opportunityNumber,
    productCode: "home-loan",
    loanAmount: opportunity.requestedAmount ? Number(opportunity.requestedAmount) : undefined,
    caseReceivedAt: opportunity.createdAt,
    snapshot: opportunity.snapshot,
    persist: true,
  });
  const stored = await db.enterpriseOpportunity.findUnique({
    where: { id: opportunity.id },
    select: { advantageCommittedAmount: true },
  });
  const committed = stored?.advantageCommittedAmount == null ? null : Number(stored.advantageCommittedAmount);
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
  let settlementStatus = 0;
  let settlementCode = "";
  if (committed && committed > 0 && token) {
    const response = await fetch("http://127.0.0.1:3018/api/commercial-accounting", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({
        action: "submit-advantage-settlement",
        opportunityId: opportunity.id,
        amount: committed,
        settlementDate: "2026-12-03",
        idempotencyKey: `phase4-advantage-${opportunity.id}`,
      }),
    });
    const body = (await response.json()) as { error?: { code?: string }; data?: { settlement?: { id?: string } } };
    settlementStatus = response.status;
    settlementCode = body.error?.code || "";
    const settlementId = body.data?.settlement?.id;
    if (settlementId) {
      const posted = await fetch("http://127.0.0.1:3018/api/commercial-accounting", {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({ action: "post-advantage-settlement", settlementId }),
      });
      settlementStatus = posted.status;
      const postedBody = (await posted.json()) as { error?: { code?: string } };
      settlementCode = postedBody.error?.code || "posted";
    }
  }
  console.log(JSON.stringify({
    engineStatus: advantage.status,
    eligible: advantage.eligible,
    engineAmountPresent: advantage.totalAdvantageAmount != null || advantage.amount != null,
    committedPresent: committed != null && committed > 0,
    settlementStatus,
    settlementCode,
  }));
  await db.$disconnect();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "advantage follow-up failed");
  process.exit(1);
});
