/**
 * Isolated COMPASS development must have one compiler.
 * A second next dev/start process on the same compass directory shares
 * the generated cache and can serve an older client.
 */
import { execFileSync } from "node:child_process";

const command = [
  "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\"",
  "| Where-Object { $_.CommandLine -match 'compass' -and $_.CommandLine -match 'next' }",
  "| ForEach-Object { $_.CommandLine }",
].join(" ");

const output = execFileSync(
  "powershell.exe",
  ["-NoProfile", "-Command", command],
  { encoding: "utf8" },
);

const lines = output
  .split(/\r?\n/)
  .map((line) => line.trim())
  .filter((line) => line.includes("start-server.js") || /next(\.js)?["']?\s+(dev|start)/.test(line));

const servers = lines.filter((line) => line.includes("start-server.js"));
if (servers.length > 1) {
  console.error("COMPASS_DEV_RUNTIME: more than one compass Next server is running.");
  for (const line of servers) console.error(line);
  process.exit(1);
}

console.log(`COMPASS_DEV_RUNTIME: ${servers.length} server`);
