/**
 * Role-scoped commercial metrics on the disposable database.
 * Prints statuses and amounts only.
 */
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

const databaseUrl = "postgresql://postgres@127.0.0.1:54329/r06_commercial_test";
process.env.DATABASE_URL = databaseUrl;
process.env.DIRECT_URL = databaseUrl;
process.env.ENTERPRISE_PERSISTENCE_MODE = "prisma";

async function main() {
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  const serverOnly = require.resolve("server-only");
  require.cache[serverOnly] = {
    id: serverOnly,
    filename: serverOnly,
    loaded: true,
    exports: {},
    children: [],
    paths: [],
  } as NodeModule;
  const { PrismaClient } = await import("@prisma/client");
  const { hashPassword } = await import("../server/utils/password.ts");
  const { enterpriseCommercialAccountingService } = await import(
    "../server/services/enterprise-commercial-accounting/enterprise-commercial-accounting.service.ts"
  );
  const db = new PrismaClient();
  const identity = await db.$queryRaw<Array<{ name: string; port: number }>>`
    SELECT current_database() AS name, inet_server_port()::int AS port
  `;
  if (identity[0]?.name !== "r06_commercial_test" || Number(identity[0]?.port) !== 54329) {
    throw new Error("Connected database is not the disposable target");
  }
  const ledger = JSON.parse(readFileSync("C:/Users/abhir/AppData/Local/c1-phase4-ledger.json", "utf8")) as {
    dealAId: string;
    caseId: string;
  };
  const session = JSON.parse(readFileSync("C:/Users/abhir/AppData/Local/c1-phase3-session.json", "utf8")) as {
    email: string;
    password: string;
  };
  async function ensure(email: string, role: string, managerId: string | null) {
    const password = randomBytes(18).toString("base64url");
    const user = await db.user.upsert({
      where: { email },
      update: { passwordHash: await hashPassword(password), role, isActive: true, reportingManagerId: managerId },
      create: {
        email,
        passwordHash: await hashPassword(password),
        firstName: "Phase5",
        lastName: role,
        role,
        reportingManagerId: managerId,
        updatedAt: new Date(),
      },
    });
    return { id: user.id, email, password, role };
  }
  const manager = await ensure("release-phase5-manager@example.test", "MANAGER", null);
  const analyst = await ensure("release-phase5-analyst@example.test", "ANALYST", manager.id);
  const outsider = await ensure("release-phase5-outsider@example.test", "ANALYST", null);
  const otherManager = await ensure("release-phase5-other-manager@example.test", "MANAGER", null);
  const viewer = await ensure("release-phase5-viewer@example.test", "VIEWER", null);
  const admin = await db.user.findUnique({ where: { email: session.email }, select: { id: true, role: true } });
  if (!admin) throw new Error("Disposable administrator is missing");

  const login = await fetch("http://127.0.0.1:3018/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: session.email, password: session.password }),
  });
  const token = ((await login.json()) as { data?: { accessToken?: string } }).data?.accessToken ?? "";
  const current = await fetch(`http://127.0.0.1:3018/api/enterprise-deals/${ledger.dealAId}`, {
    headers: { authorization: `Bearer ${token}` },
  });
  const currentBody = (await current.json()) as { data?: { rowVersion?: number } };
  const assigned = await fetch(`http://127.0.0.1:3018/api/enterprise-deals/${ledger.dealAId}`, {
    method: "PATCH",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ rowVersion: currentBody.data?.rowVersion, primaryOwnerUserId: analyst.id }),
  });
  const assignedBody = (await assigned.json()) as { error?: { code?: string } };

  async function gross(userId: string, role: string, ownerUserIds?: string[]) {
    try {
      const result = await enterpriseCommercialAccountingService.metrics({ ownerUserIds }, { userId, role });
      return { status: 200, gross: result.organisation.grossCommercialRevenue, code: "" };
    } catch (error) {
      const coded = error as { statusCode?: number; code?: string };
      return { status: coded.statusCode ?? 500, gross: null, code: coded.code ?? "" };
    }
  }
  const adminGross = await gross(admin.id, admin.role);
  const analystGross = await gross(analyst.id, "ANALYST");
  const managerGross = await gross(manager.id, "MANAGER");
  const otherManagerGross = await gross(otherManager.id, "MANAGER");
  const outsiderGross = await gross(outsider.id, "ANALYST");
  const viewerGross = await gross(viewer.id, "VIEWER");
  const forged = await gross(analyst.id, "ANALYST", [outsider.id]);
  const multiple = await gross(manager.id, "MANAGER", [analyst.id, outsider.id]);
  const narrowed = await gross(manager.id, "MANAGER", [analyst.id]);
  const otherOrg = await db.organization.findUnique({ where: { slug: "phase3-other-org" }, select: { id: true } });
  const cross = otherOrg ? await gross(admin.id, admin.role, [otherOrg.id]) : { status: 0, gross: null, code: "NO_OTHER_ORG" };
  const missing = await db.user.findFirst({ where: { email: "missing-phase5@example.test" }, select: { id: true } });
  const unknownOwner = await gross(admin.id, admin.role, ["cmx7missingowner0000000000"]);
  void missing;

  let analystCase = 0;
  try {
    const detail = await enterpriseCommercialAccountingService.caseDetail(ledger.caseId, { userId: analyst.id, role: "ANALYST" });
    analystCase = detail.grossCommercialRevenue ?? 0;
  } catch {
    analystCase = -1;
  }
  let outsiderCase = 0;
  try {
    await enterpriseCommercialAccountingService.caseDetail(ledger.caseId, { userId: outsider.id, role: "ANALYST" });
    outsiderCase = 200;
  } catch (error) {
    outsiderCase = (error as { statusCode?: number }).statusCode ?? 500;
  }

  const orgAdmin = await ensure("release-phase5-admin@example.test", "ADMIN", null);
  async function httpMetrics(email: string, password: string, query = "") {
    let signed = await fetch("http://127.0.0.1:3018/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    if (signed.status >= 500) {
      await new Promise((resolve) => setTimeout(resolve, 200));
      signed = await fetch("http://127.0.0.1:3018/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
    }
    const signedBody = (await signed.json()) as { data?: { accessToken?: string }; error?: { code?: string } };
    const access = signedBody.data?.accessToken ?? "";
    if (!access) return { status: signed.status, gross: null, code: signedBody.error?.code || "NO_TOKEN" };
    const res = await fetch(`http://127.0.0.1:3018/api/commercial-accounting${query}`, {
      headers: { authorization: `Bearer ${access}` },
    });
    const payload = (await res.json()) as {
      data?: { organisation?: { grossCommercialRevenue?: number } };
      error?: { code?: string };
    };
    return {
      status: res.status,
      gross: payload.data?.organisation?.grossCommercialRevenue ?? null,
      code: payload.error?.code || "",
    };
  }
  const unauthenticated = await fetch("http://127.0.0.1:3018/api/commercial-accounting");
  const http = {
    unauthenticated: unauthenticated.status,
    superAdmin: await httpMetrics(session.email, session.password),
    admin: await httpMetrics(orgAdmin.email, orgAdmin.password),
    manager: await httpMetrics(manager.email, manager.password),
    managerOther: await httpMetrics(manager.email, manager.password, `?ownerUserId=${outsider.id}`),
    analyst: await httpMetrics(analyst.email, analyst.password),
    analystOther: await httpMetrics(analyst.email, analyst.password, `?ownerUserId=${outsider.id}`),
    viewer: await httpMetrics(viewer.email, viewer.password),
    missingFilter: await httpMetrics(analyst.email, analyst.password),
    forged: await httpMetrics(analyst.email, analyst.password, `?ownerUserId=${outsider.id}`),
    multiple: await httpMetrics(manager.email, manager.password, `?ownerUserId=${analyst.id}&ownerUserId=${outsider.id}`),
    narrowed: await httpMetrics(manager.email, manager.password, `?ownerUserId=${analyst.id}`),
    cross: otherOrg ? await httpMetrics(session.email, session.password, `?ownerUserId=${otherOrg.id}`) : { status: 0, gross: null, code: "NO_OTHER_ORG" },
  };
  async function mission(email: string, password: string) {
    const signed = await fetch("http://127.0.0.1:3018/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const access = ((await signed.json()) as { data?: { accessToken?: string } }).data?.accessToken ?? "";
    const res = await fetch("http://127.0.0.1:3018/api/enterprise-metrics/mission-control", {
      headers: { authorization: `Bearer ${access}` },
    });
    const payload = (await res.json()) as { data?: { snapshot?: { commercialAccounting?: { restricted?: boolean; grossCommercialRevenue?: number } } | null } };
    const commercial = payload.data?.snapshot?.commercialAccounting;
    return {
      status: res.status,
      snapshot: payload.data?.snapshot == null ? "absent" : "present",
      restricted: commercial?.restricted === true,
      leakedGross: commercial?.grossCommercialRevenue ?? null,
    };
  }
  const missionControl = {
    admin: await mission(orgAdmin.email, orgAdmin.password),
    viewer: await mission(viewer.email, viewer.password),
  };

  const partner = await fetch("http://127.0.0.1:3018/api/partner/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "release-phase5-unknown-partner@example.test", password: "not-a-real-password" }),
  });
  const partnerBody = (await partner.json()) as { error?: { code?: string } };

  console.log(JSON.stringify({
    assign: assigned.status,
    assignCode: assignedBody.error?.code || "",
    adminGross,
    analystGross,
    analystCase,
    managerGross,
    otherManagerGross,
    outsiderGross,
    outsiderCase,
    viewerGross,
    forged,
    multiple,
    narrowed,
    cross,
    unknownOwner,
    analystBelowAdmin: analystGross.gross != null && adminGross.gross != null && analystGross.gross < adminGross.gross,
    managerMatchesAnalyst: managerGross.gross === analystGross.gross,
    otherExcludesAnalyst: otherManagerGross.gross === 0 || otherManagerGross.gross !== analystGross.gross,
    http,
    partnerLogin: { status: partner.status, code: partnerBody.error?.code || "" },
    missionControl,
  }));
  await db.$disconnect();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "metrics scope failed");
  process.exit(1);
});
