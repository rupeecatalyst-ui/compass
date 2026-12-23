import { readFileSync } from "node:fs";

const raw = readFileSync(".env.local", "utf8");
const line = raw.split(/\r?\n/).find((row) => /^\s*DATABASE_URL\s*=/.test(row));
if (!line) {
  console.log("DATABASE_URL=ABSENT");
  process.exit(1);
}
const value = line
  .slice(line.indexOf("=") + 1)
  .trim()
  .replace(/^['"]|['"]$/g, "");
let parsed;
try {
  parsed = new URL(value);
} catch {
  console.log("DATABASE_URL=UNPARSEABLE");
  process.exit(1);
}
const dbName = parsed.pathname.replace(/^\//, "").split("?")[0];
const isolated =
  parsed.hostname === "127.0.0.1" &&
  parsed.port === "51081" &&
  dbName === "c1_journey_cert";
console.log(`DB_HOST=${parsed.hostname}`);
console.log(`DB_PORT=${parsed.port || "default"}`);
console.log(`DB_NAME=${dbName}`);
console.log(`ISOLATED=${isolated}`);
if (!isolated) process.exit(1);
