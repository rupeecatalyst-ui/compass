/**
 * Runs the existing COMPASS local integration against the disposable server.
 * Gateway credentials stay in the child environment and are not printed.
 */
import { readFileSync } from "node:fs";
import { spawn } from "node:child_process";

const secret = JSON.parse(readFileSync("C:/Users/abhir/AppData/Local/c1-phase5-compass.json", "utf8"));
const child = spawn(process.execPath, ["scripts/co-compass-local-integration.mjs"], {
  env: {
    ...process.env,
    CATALYST_ONE_API_URL: "http://127.0.0.1:3018",
    COMPASS_GATEWAY_API_KEY: secret.gatewayKey,
    COMPASS_JOURNEY_SESSION_SECRET: secret.sessionSecret,
    DATABASE_URL: "postgresql://postgres@127.0.0.1:54329/r06_commercial_test",
  },
  stdio: "inherit",
  windowsHide: true,
});
child.on("exit", (code) => process.exit(code ?? 1));
