/**
 * Starts the already built release against the disposable database.
 * Secrets stay in this process and are not printed.
 */
import { spawn, execSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";

const commit = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
console.log(`PHASE4_COMMIT ${commit}`);

const databaseUrl = "postgresql://postgres@127.0.0.1:54329/r06_commercial_test";
const compassGatewayKey = randomBytes(32).toString("base64url");
const compassSessionSecret = randomBytes(32).toString("base64url");
writeFileSync(
  "C:/Users/abhir/AppData/Local/c1-phase5-compass.json",
  JSON.stringify({ gatewayKey: compassGatewayKey, sessionSecret: compassSessionSecret }),
  { encoding: "utf8" },
);
const env = {
  ...process.env,
  DATABASE_URL: databaseUrl,
  DIRECT_URL: databaseUrl,
  ENTERPRISE_PERSISTENCE_MODE: "prisma",
  PRISMA_MIGRATE_DEPLOY_ON_BUILD: "false",
  ENTERPRISE_MARKETING_EXECUTION_ENABLED: "false",
  JWT_SECRET: randomBytes(36).toString("base64url"),
  JWT_REFRESH_SECRET: randomBytes(36).toString("base64url"),
  COMPASS_GATEWAY_API_KEY: compassGatewayKey,
  COMPASS_JOURNEY_SESSION_SECRET: compassSessionSecret,
  PORT: "3018",
};
const child = spawn(
  process.execPath,
  ["./node_modules/next/dist/bin/next", "start", "-p", "3018", "-H", "127.0.0.1"],
  { env, stdio: "inherit", windowsHide: true },
);
child.on("exit", (code) => process.exit(code ?? 1));
