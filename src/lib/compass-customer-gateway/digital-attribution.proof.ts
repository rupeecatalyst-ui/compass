import assert from "node:assert/strict";
import {
  hasFirstTouchAttribution,
  mergeFirstTouchAttribution,
  sanitizeDigitalAttribution,
  toQuickCompareAttributionJson,
} from "./digital-attribution";

const first = sanitizeDigitalAttribution({
  utm_source: "google",
  utm_medium: "cpc",
  utm_campaign: "hl-search",
  utm_content: "ad-a",
  landingPath: "/home-loan?utm_source=google",
  gclid: "abc",
});
assert.equal(first.utmSource, "google");
assert.equal(first.landingPath, "/home-loan");
assert.equal(hasFirstTouchAttribution(first), true);

const created = mergeFirstTouchAttribution({ current: { compassChannel: "website" }, incoming: first });
assert.equal(created.wroteFirstTouch, true);
assert.equal(created.snapshot.utmCampaign, "hl-search");
assert.equal(created.snapshot.compassChannel, "website");

const replay = mergeFirstTouchAttribution({ current: created.snapshot, incoming: first });
assert.equal(replay.wroteFirstTouch, false);
assert.equal(replay.wroteSubsequent, false);

const later = mergeFirstTouchAttribution({
  current: created.snapshot,
  incoming: { utmSource: "facebook", utmCampaign: "retarget" },
  capturedAt: "2026-12-26T00:00:00.000Z",
});
assert.equal(later.wroteSubsequent, true);
assert.equal(later.snapshot.utmSource, "google");
assert.equal(Array.isArray(later.snapshot.subsequentAttribution), true);

const duplicateLater = mergeFirstTouchAttribution({
  current: later.snapshot,
  incoming: { utmSource: "facebook", utmCampaign: "retarget" },
});
assert.equal(duplicateLater.wroteSubsequent, false);

const qc = toQuickCompareAttributionJson(first);
assert.equal(qc.utm_content, "ad-a");
assert.equal(qc.landing_path, "/home-loan");

console.log("digital-attribution.proof Pass");
