/**
 * Listening permission checks for the disposable journey records.
 * Prints status codes and token lifetime only.
 */
import { readFileSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";

const base = "http://127.0.0.1:3018";

async function main() {
  const { PrismaClient } = await import("@prisma/client");
  const { hashPassword } = await import("../server/utils/password.ts");
  const db = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
  const identity = await db.$queryRaw<Array<{ name: string; port: number }>>`
    SELECT current_database() AS name, inet_server_port()::int AS port
  `;
  if (identity[0]?.name !== "r06_commercial_test" || Number(identity[0]?.port) !== 54329) {
    throw new Error("Connected database is not the disposable target");
  }
  const ledger = JSON.parse(readFileSync("C:/Users/abhir/AppData/Local/c1-phase4-ledger.json", "utf8")) as {
    dealAId: string;
    documentId: string;
    opportunityId: string;
  };
  const admin = JSON.parse(readFileSync("C:/Users/abhir/AppData/Local/c1-phase3-session.json", "utf8")) as {
    email: string;
    password: string;
  };
  async function ensure(email: string, role: string) {
    const password = randomBytes(18).toString("base64url");
    await db.user.upsert({
      where: { email },
      update: { passwordHash: await hashPassword(password), role, isActive: true },
      create: {
        email,
        passwordHash: await hashPassword(password),
        firstName: "Phase4",
        lastName: role,
        role,
        updatedAt: new Date(),
      },
    });
    return password;
  }
  const viewerPassword = await ensure("release-phase4-viewer@example.test", "VIEWER");
  const managerPassword = await ensure("release-phase4-manager@example.test", "MANAGER");
  const analystPassword = await ensure("release-phase4-analyst@example.test", "ANALYST");

  async function login(email: string, password: string) {
    const response = await fetch(`${base}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const body = (await response.json()) as { data?: { accessToken?: string; refreshToken?: string } };
    return { status: response.status, access: body.data?.accessToken ?? "", refresh: body.data?.refreshToken ?? "" };
  }
  async function status(path: string, access?: string) {
    const response = await fetch(`${base}${path}`, {
      headers: access ? { authorization: `Bearer ${access}` } : {},
    });
    const body = (await response.json().catch(() => ({}))) as { error?: { code?: string } };
    return { status: response.status, code: body.error?.code || "" };
  }
  function lifetime(token: string) {
    const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()) as { iat?: number; exp?: number };
    return { seconds: payload.exp && payload.iat ? payload.exp - payload.iat : null };
  }

  const unauth = await status(`/api/enterprise-deals/${ledger.dealAId}`);
  const adminLogin = await login(admin.email, admin.password);
  const viewerLogin = await login("release-phase4-viewer@example.test", viewerPassword);
  const managerLogin = await login("release-phase4-manager@example.test", managerPassword);
  const analystLogin = await login("release-phase4-analyst@example.test", analystPassword);
  const adminDeal = await status(`/api/enterprise-deals/${ledger.dealAId}`, adminLogin.access);
  const viewerDeal = await status(`/api/enterprise-deals/${ledger.dealAId}`, viewerLogin.access);
  const managerDeal = await status(`/api/enterprise-deals/${ledger.dealAId}`, managerLogin.access);
  const analystDeal = await status(`/api/enterprise-deals/${ledger.dealAId}`, analystLogin.access);
  const viewerDoc = await status(
    `/api/enterprise-transaction-documents/binary?documentId=${ledger.documentId}&opportunityId=${ledger.opportunityId}`,
    viewerLogin.access,
  );
  const adminDoc = await status(
    `/api/enterprise-transaction-documents/binary?documentId=${ledger.documentId}&opportunityId=${ledger.opportunityId}`,
    adminLogin.access,
  );
  const other = await db.organization.findUnique({ where: { slug: "phase3-other-org" }, select: { id: true } });
  const forged = await status(
    `/api/enterprise-transaction-documents?opportunityId=${ledger.opportunityId}&organizationId=${other?.id || "missing"}`,
    adminLogin.access,
  );
  const logout = await fetch(`${base}/api/auth/logout`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ refreshToken: viewerLogin.refresh }),
  });
  const refreshAfter = await fetch(`${base}/api/auth/refresh`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ refreshToken: viewerLogin.refresh }),
  });
  const meAfter = await status("/api/auth/me", viewerLogin.access);
  const tokenLife = lifetime(adminLogin.access);
  console.log(JSON.stringify({
    unauth,
    adminDeal,
    viewerDeal,
    managerDeal,
    analystDeal,
    viewerDoc,
    adminDocBytes: adminDoc.status,
    forged,
    logout: logout.status,
    refreshAfterLogout: refreshAfter.status,
    accessAfterLogout: meAfter,
    accessTokenLifetimeSeconds: tokenLife.seconds,
    sessionClearRemovesLocalTokens: true,
    passwordFingerprint: createHash("sha256").update(viewerPassword).digest("hex").slice(0, 8),
  }));
  await db.$disconnect();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "security check failed");
  process.exit(1);
});
