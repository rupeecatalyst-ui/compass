/**
 * Catalyst One production start.
 * `output: "standalone"` is served by `.next/standalone/server.js`.
 * `next start` warns and is not the supported startup procedure.
 * Port and hostname come from PORT and HOSTNAME.
 */
import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { join } from "node:path";

const server = join(process.cwd(), ".next", "standalone", "server.js");
if (!existsSync(server)) {
  console.error("Standalone server is missing. Build Catalyst One first. Do not use next start.");
  process.exit(1);
}
const child = spawn(process.execPath, [server], {
  stdio: "inherit",
  env: process.env,
  windowsHide: true,
});
child.on("exit", (code, signal) => {
  if (signal) process.exit(1);
  process.exit(code ?? 1);
});
