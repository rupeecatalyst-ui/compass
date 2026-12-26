import assert from "node:assert/strict";
import { ageingBucket, conversionRate, previousPeriod, sumKnown } from "./derive";

const conversion = conversionRate({
  numerator: 2,
  denominator: 10,
  definition: "Opportunities with at least one Deal / Opportunities in period",
});
assert.equal(conversion.ratePct, 20);
assert.equal(conversionRate({ numerator: 1, denominator: 0, definition: "x" }).ratePct, null);

const requested = sumKnown([100, null, 50]);
assert.equal(requested.total, 150);
assert.equal(sumKnown([null, null]).total, null);

const prior = previousPeriod("2026-12-01", "2026-12-10");
assert.equal(prior.to, "2026-11-30");

assert.equal(ageingBucket(null, new Date("2026-12-26"), 100), "Due date unavailable");
assert.equal(ageingBucket(new Date("2026-12-01"), new Date("2026-12-26"), 100), "1-30");

console.log("mission-control-reports derive proof Pass");
