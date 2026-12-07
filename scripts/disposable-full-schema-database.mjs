/**
 * Isolated full-schema PostgreSQL 17 for local certification.
 * Synthetic rows only. Refuses production and any non-loopback DATABASE_URL.
 * Trust authentication is limited to this disposable cluster bound to 127.0.0.1.
 * Leaves the cluster running and prints its loopback coordinates.
 */
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";
import { spawnSync } from "node:child_process";

if (process.env.NODE_ENV === "production") {
  console.error("Disposable provisioning is refused in production.");
  process.exit(2);
}
const incoming = process.env.DATABASE_URL ?? "";
if (incoming) {
  let host = "";
  try {
    host = new URL(incoming).hostname;
  } catch {
    console.error("DATABASE_URL could not be read. Full-schema provisioning stopped.");
    process.exit(2);
  }
  if (host !== "127.0.0.1" && host !== "localhost") {
    console.error("Remote DATABASE_URL is present. Full-schema provisioning stopped.");
    process.exit(2);
  }
}
delete process.env.DATABASE_URL;
delete process.env.DIRECT_URL;

const pgBin = "C:\\Program Files\\PostgreSQL\\17\\bin";
const dataDir = mkdtempSync(join(tmpdir(), "c1-full-schema-pg-"));

function reservePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("Could not reserve a loopback port"));
        return;
      }
      const { port } = address;
      server.close(() => resolve(port));
    });
  });
}

function run(bin, args, env = process.env) {
  const result = spawnSync(join(pgBin, bin), args, { stdio: "inherit", windowsHide: true, env });
  if (result.status !== 0) throw new Error(`${bin} failed (${result.status})`);
}

const port = await reservePort();
let started = false;
try {
  run("initdb.exe", ["-D", dataDir, "-U", "postgres", "--auth-local=trust", "--auth-host=trust", "-E", "UTF8"]);
  run("pg_ctl.exe", ["-D", dataDir, "-l", join(dataDir, "server.log"), "-w", "-o", `-p ${port} -h 127.0.0.1`, "start"]);
  started = true;
  run("psql.exe", ["-h", "127.0.0.1", "-p", String(port), "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-c", "CREATE DATABASE c1_journey_cert"]);
  const url = `postgresql://postgres@127.0.0.1:${port}/c1_journey_cert`;
  if (!url.includes("127.0.0.1")) throw new Error("Disposable URL is not loopback");
  const env = { ...process.env, DATABASE_URL: url, DIRECT_URL: url, PRISMA_MIGRATE_DEPLOY_ON_BUILD: "false" };
  const prisma = spawnSync(process.execPath, [join(process.cwd(), "node_modules", "prisma", "build", "index.js"), "migrate", "deploy"], {
    cwd: process.cwd(),
    env,
    stdio: "inherit",
    windowsHide: true,
  });
  if (prisma.status !== 0) throw new Error(`prisma migrate deploy failed (${prisma.status} ${prisma.error?.message ?? ""})`);
  run("psql.exe", [
    "-h", "127.0.0.1", "-p", String(port), "-U", "postgres", "-d", "c1_journey_cert", "-v", "ON_ERROR_STOP=1",
    "-c", "INSERT INTO organizations (id, slug, name, is_active, created_at, updated_at) VALUES ('org-cert-local', 'five-product-local', 'Certification Organisation', true, NOW(), NOW()) ON CONFLICT (id) DO NOTHING",
  ]);
  const state = { port, dataDir, database: "c1_journey_cert" };
  writeFileSync(join(dataDir, "cluster.json"), JSON.stringify(state));
  console.log(`FULL_SCHEMA_READY ${JSON.stringify(state)}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  if (started) {
    spawnSync(join(pgBin, "pg_ctl.exe"), ["-D", dataDir, "-m", "fast", "-w", "stop"], { stdio: "ignore", windowsHide: true });
  }
  process.exit(1);
}
