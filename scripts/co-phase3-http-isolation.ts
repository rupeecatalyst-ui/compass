/**
 * Listening HTTP isolation on the disposable server.
 * Status codes and error codes only.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl?.includes("127.0.0.1:54329/r06_commercial_test")) {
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

  const admin = JSON.parse(readFileSync("C:/Users/abhir/AppData/Local/c1-phase3-session.json", "utf8")) as {
    email: string;
    password: string;
  };
  const viewerPassword = randomBytes(18).toString("base64url");
  const viewer = await db.user.upsert({
    where: { email: "release-phase3-viewer@example.test" },
    update: { passwordHash: await hashPassword(viewerPassword), role: "VIEWER", isActive: true },
    create: {
      email: "release-phase3-viewer@example.test",
      passwordHash: await hashPassword(viewerPassword),
      firstName: "Release",
      lastName: "Viewer",
      role: "VIEWER",
      updatedAt: new Date(),
    },
  });
  writeFileSync(
    "C:/Users/abhir/AppData/Local/c1-phase3-viewer.json",
    JSON.stringify({ email: viewer.email, password: viewerPassword, userId: viewer.id }),
  );

  const owned = await db.enterpriseDeal.findFirst({
    where: {
      isDeleted: false,
      NOT: {
        OR: [
          { relationshipManagerUserId: viewer.id },
          { primaryOwnerUserId: viewer.id },
        ],
      },
    },
    select: { id: true, opportunityId: true, organizationId: true },
  });
  if (!owned) throw new Error("No restricted deal exists in the disposable database");

  const other = await db.organization.upsert({
    where: { slug: "phase3-other-org" },
    update: { isActive: true },
    create: { name: "Phase3 Other", slug: "phase3-other-org", isActive: true, updatedAt: new Date() },
  });
  const foreignDeal = await db.enterpriseDeal.findFirst({
    where: { organizationId: other.id, isDeleted: false },
    select: { id: true },
  });

  const base = "http://127.0.0.1:3018";
  async function login(email: string, password: string) {
    const response = await fetch(`${base}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const body = (await response.json()) as {
      data?: { accessToken?: string; refreshToken?: string };
    };
    return { status: response.status, access: body.data?.accessToken ?? "", refresh: body.data?.refreshToken ?? "" };
  }
  async function call(path: string, access: string) {
    const response = await fetch(`${base}${path}`, { headers: { authorization: `Bearer ${access}` } });
    const body = (await response.json().catch(() => ({}))) as { error?: { code?: string }; code?: string };
    return { status: response.status, code: body.error?.code ?? body.code ?? "" };
  }

  const adminLogin = await login(admin.email, admin.password);
  const viewerLogin = await login(viewer.email, viewerPassword);
  const viewerDeal = await call(`/api/enterprise-deals/${owned.id}`, viewerLogin.access);
  const adminDeal = await call(`/api/enterprise-deals/${owned.id}`, adminLogin.access);
  const forged = await call(
    `/api/enterprise-transaction-documents?opportunityId=${owned.opportunityId}&organizationId=${other.id}`,
    adminLogin.access,
  );
  const foreign = foreignDeal ? await call(`/api/enterprise-deals/${foreignDeal.id}`, adminLogin.access) : { status: 0, code: "NO_FOREIGN_DEAL" };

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
  const accessAfter = await call(`/api/enterprise-deals/${owned.id}`, viewerLogin.access);

  console.log(JSON.stringify({
    viewerDeal,
    adminDeal,
    forged,
    foreign,
    logout: logout.status,
    refreshAfterLogout: refreshAfter.status,
    accessAfterLogout: accessAfter,
    otherOrgCreated: other.id !== owned.organizationId,
  }));
  await db.$disconnect();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "isolation check failed");
  process.exit(1);
});
