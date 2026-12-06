import assert from "node:assert/strict";
import { POST } from "../src/app/api/journey/analyze/route.ts";

const missing = await POST(new Request("https://www.rupeecatalyst.com/api/journey/analyze", { method: "POST" }));
assert.equal(missing.status, 401);
const body = await missing.json();
assert.equal(body.error, "Missing journey session");
console.log("compass analyze route missing-session: 401");
