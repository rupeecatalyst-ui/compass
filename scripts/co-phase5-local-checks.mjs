/**
 * Local checks that do not use production or print secrets.
 */
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { classifyRadarOperationalDeal } from "../src/lib/chanakya-radar/operational-classification.ts";
import { resolveApprovedRadarWorkingDayPolicy } from "../src/lib/chanakya-radar/operational-policy.ts";
import { assertTokenPartnerIdentity } from "../server/services/partner-gateway/partner-entitlement-gate.ts";

const policy = resolveApprovedRadarWorkingDayPolicy();
const asOf = new Date("2026-12-18T04:00:00.000Z");
const deal = {
  dealId: "deal-preview",
  productCode: "LAP",
  createdAt: "2026-12-07T04:00:00.000Z",
  stageEnteredAt: "2026-12-07T04:00:00.000Z",
  grossStage: "logged_in_wip",
  events: [
    { id: "preview", eventType: "document_previewed", occurredAt: asOf.toISOString(), summary: "Preview" },
    { id: "download", eventType: "document_downloaded", occurredAt: asOf.toISOString(), summary: "Download" },
  ],
};
const preview = classifyRadarOperationalDeal(deal, policy, asOf);
assert.equal(preview.status, "classified");
assert.equal(preview.quadrant, "at_risk");

const secret = "phase5-local-expiry-secret-not-production";
const expired = jwt.sign({ userId: "local", email: "local@example.test", role: "VIEWER" }, secret, { expiresIn: "1s" });
await new Promise((resolve) => setTimeout(resolve, 1100));
assert.throws(() => jwt.verify(expired, secret), /jwt expired/);
const invalid = jwt.sign({ userId: "local", email: "local@example.test", role: "VIEWER" }, "other-secret", { expiresIn: "15m" });
assert.throws(() => jwt.verify(invalid, secret));

assert.doesNotThrow(() =>
  assertTokenPartnerIdentity(
    { partnerId: "partner-a", organizationId: "org", userId: "user-a", email: "a@example.test", role: "PARTNER" },
    "partner-a",
  ),
);
assert.throws(
  () =>
    assertTokenPartnerIdentity(
      { partnerId: "partner-a", organizationId: "org", userId: "user-a", email: "a@example.test", role: "PARTNER" },
      "partner-b",
    ),
  (error) => error.code === "FORBIDDEN" && error.statusCode === 403,
);

console.log(JSON.stringify({
  previewQuadrant: preview.quadrant,
  expiredRejected: true,
  invalidSignatureRejected: true,
  partnerIdentityMismatch: "FORBIDDEN",
}));
