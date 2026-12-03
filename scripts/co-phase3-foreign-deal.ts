/** Inserts one synthetic Deal into the other disposable organisation and reads it over HTTP. */
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl?.includes("127.0.0.1:54329/r06_commercial_test")) {
  throw new Error("Refusing a database that is not the disposable target");
}

async function main() {
  const { PrismaClient } = await import("@prisma/client");
  const { readFileSync } = await import("node:fs");
  const db = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  const source = await db.enterpriseDeal.findFirst({ where: { isDeleted: false } });
  if (!source) throw new Error("No source deal");
  const other = await db.organization.findUnique({ where: { slug: "phase3-other-org" }, select: { id: true } });
  if (!other) throw new Error("Other organisation missing");
  const id = `phase3-foreign-${Date.now()}`;
  const data = { ...source, id, organizationId: other.id, dealNumber: id, createdAt: new Date(), updatedAt: new Date() };
  await db.enterpriseDeal.create({ data });
  const admin = JSON.parse(readFileSync("C:/Users/abhir/AppData/Local/c1-phase3-session.json", "utf8")) as {
    email: string;
    password: string;
  };
  const login = await fetch("http://127.0.0.1:3018/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: admin.email, password: admin.password }),
  });
  const body = (await login.json()) as { data?: { accessToken?: string } };
  const token = body.data?.accessToken ?? "";
  const response = await fetch(`http://127.0.0.1:3018/api/enterprise-deals/${id}`, {
    headers: { authorization: `Bearer ${token}` },
  });
  const payload = (await response.json()) as { error?: { code?: string } };
  console.log(JSON.stringify({ status: response.status, code: payload.error?.code ?? "" }));
  await db.$disconnect();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "foreign deal check failed");
  process.exit(1);
});
