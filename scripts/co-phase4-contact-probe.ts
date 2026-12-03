const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl?.includes("127.0.0.1:54329/r06_commercial_test")) {
  throw new Error("Refusing a database that is not the disposable target");
}

async function main() {
  const { PrismaClient } = await import("@prisma/client");
  const db = new PrismaClient();
  const org = await db.organization.findUnique({ where: { slug: "rupee-catalyst" }, select: { id: true } });
  if (!org) throw new Error("Pilot organisation missing");
  const mobile = `7${String(Math.floor(Math.random() * 1_000_000_000)).padStart(9, "0")}`;
  try {
    const row = await db.ecmContact.create({
      data: {
        organizationId: org.id,
        name: "Phase4 Probe",
        mobilePrimary: mobile,
        primaryRole: "borrower",
        roles: ["borrower"],
        status: "provisional",
        updatedAt: new Date(),
      },
    });
    console.log(`CREATED ${Boolean(row.id)}`);
    await db.ecmContact.delete({ where: { id: row.id } });
  } catch (error) {
    const known = error as { code?: string; meta?: { target?: unknown }; message?: string };
    const message = known.message || "";
    console.log(JSON.stringify({ code: known.code, target: known.meta?.target, tail: message.slice(-240) }));
  }
  await db.$disconnect();
}

main();
