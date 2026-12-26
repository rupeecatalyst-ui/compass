import assert from "node:assert/strict";
import {
  rememberFirstTouchAttribution,
  resolveStartAttribution,
} from "./digital-attribution";

const store = new Map<string, string>();
const storage = {
  getItem(key: string) {
    return store.get(key) ?? null;
  },
  setItem(key: string, value: string) {
    store.set(key, value);
  },
};

const first = rememberFirstTouchAttribution(
  storage,
  "utm_source=google&utm_medium=cpc&utm_campaign=hl-search&utm_content=ad-a&gclid=abc",
  "/home-loan",
);
assert.equal(first.utmSource, "google");
assert.equal(first.landingPath, "/home-loan");

const afterNav = rememberFirstTouchAttribution(storage, "", "/apply/home-loan");
assert.equal(afterNav.utmCampaign, "hl-search");
assert.equal(afterNav.landingPath, "/home-loan");

const start = resolveStartAttribution(storage, "", "/apply/home-loan");
assert.equal(start.utmSource, "google");
assert.equal(start.gclid, "abc");

const later = resolveStartAttribution(
  storage,
  "utm_source=facebook&utm_campaign=retarget",
  "/home-loan",
);
assert.equal(later.utmSource, "facebook");
assert.equal(rememberFirstTouchAttribution(storage, "", "/").utmSource, "google");

console.log("compass digital-attribution.proof Pass");
