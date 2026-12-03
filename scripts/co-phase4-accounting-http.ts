/** Listening Accounting permission and historical-conversion checks. */
import { readFileSync } from "node:fs";

async function main() {
  const session = JSON.parse(readFileSync("C:/Users/abhir/AppData/Local/c1-phase3-session.json", "utf8")) as {
    email: string;
    password: string;
  };
  const ledger = JSON.parse(readFileSync("C:/Users/abhir/AppData/Local/c1-phase4-ledger.json", "utf8")) as {
    caseId: string;
  };
  async function token(email: string, password: string) {
    const response = await fetch("http://127.0.0.1:3018/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const body = (await response.json()) as { data?: { accessToken?: string } };
    return { status: response.status, access: body.data?.accessToken ?? "" };
  }
  const admin = await token(session.email, session.password);
  const viewerFile = JSON.parse(readFileSync("C:/Users/abhir/AppData/Local/c1-phase3-viewer.json", "utf8")) as {
    email: string;
    password: string;
  };
  const viewer = await token(viewerFile.email, viewerFile.password);
  async function post(access: string, body: Record<string, unknown>) {
    const response = await fetch("http://127.0.0.1:3018/api/commercial-accounting", {
      method: "POST",
      headers: { authorization: `Bearer ${access}`, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const payload = (await response.json()) as {
      error?: { code?: string; message?: string };
      data?: { eligible?: boolean; reasons?: string[] };
    };
    return {
      status: response.status,
      code: payload.error?.code || "",
      eligible: payload.data?.eligible,
      reasons: payload.data?.reasons || [],
      message: (payload.error?.message || "").slice(0, 180),
    };
  }
  async function get(access: string, query: string) {
    const response = await fetch(`http://127.0.0.1:3018/api/commercial-accounting?${query}`, {
      headers: { authorization: `Bearer ${access}` },
    });
    const payload = (await response.json()) as { error?: { code?: string } };
    return { status: response.status, code: payload.error?.code || "" };
  }
  const { PrismaClient } = await import("@prisma/client");
  const db = new PrismaClient({ datasources: { db: { url: "postgresql://postgres@127.0.0.1:54329/r06_commercial_test" } } });
  const identity = await db.$queryRaw<Array<{ name: string; port: number }>>`
    SELECT current_database() AS name, inet_server_port()::int AS port
  `;
  if (identity[0]?.name !== "r06_commercial_test" || Number(identity[0]?.port) !== 54329) {
    throw new Error("Connected database is not the disposable target");
  }
  const historical = await db.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM enterprise_accounting_cases
    WHERE commercial_mode IS DISTINCT FROM 'commercial'
    LIMIT 1
  `;
  const taxed = await db.$queryRaw<Array<{ accounting_case_id: string }>>`
    SELECT accounting_case_id FROM enterprise_accounting_invoices
    WHERE COALESCE(gst_amount, 0) > 0 OR COALESCE(tds_amount, 0) > 0
    LIMIT 1
  `;
  const previewTarget = taxed[0]?.accounting_case_id || historical[0]?.id || "";
  const preview = previewTarget
    ? await post(admin.access, { action: "preview-conversion", caseId: previewTarget })
    : { status: 0, code: "NO_HISTORICAL_CASE" };
  const approve = previewTarget
    ? await post(admin.access, {
        action: "approve-conversion",
        caseId: previewTarget,
        idempotencyKey: `phase4-refuse-2-${previewTarget}`,
      })
    : { status: 0, code: "NO_HISTORICAL_CASE" };
  console.log(JSON.stringify({
    adminLogin: admin.status,
    viewerLogin: viewer.status,
    viewerMetrics: await get(viewer.access, "view=metrics"),
    adminMetrics: await get(admin.access, "view=metrics"),
    viewerConfirm: await post(viewer.access, { action: "confirm-revenue", caseId: ledger.caseId, commissionPercent: 1 }),
    historicalCases: historical.length,
    taxedInvoices: taxed.length,
    preview,
    approve,
  }));
  await db.$disconnect();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "accounting http failed");
  process.exit(1);
});
