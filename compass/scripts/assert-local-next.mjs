/**
 * COMPASS must build and start with its own Next.js binary.
 * A parent Catalyst One binary is a different application and is refused.
 */
import { existsSync, realpathSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const compassRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const localNext = join(compassRoot, "node_modules", "next", "dist", "bin", "next");
if (!existsSync(localNext)) {
  console.error("COMPASS Next.js binary is missing. Install dependencies in the compass directory.");
  process.exit(1);
}
const localReal = realpathSync(localNext);
const parentNext = join(compassRoot, "..", "node_modules", "next", "dist", "bin", "next");
if (existsSync(parentNext) && realpathSync(parentNext) === localReal) {
  console.error("COMPASS resolved the Catalyst One Next.js binary.");
  process.exit(1);
}
const localRoot = realpathSync(join(compassRoot, "node_modules", "next"));
if (!localReal.startsWith(localRoot)) {
  console.error("COMPASS Next.js binary is outside compass/node_modules/next.");
  process.exit(1);
}
console.log("COMPASS_NEXT_BINARY_OK");
