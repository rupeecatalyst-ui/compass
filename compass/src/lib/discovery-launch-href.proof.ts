import assert from "node:assert/strict";
import { discoveryLaunchHref, discoveryLaunchUrl } from "../discovery-template/launch-discovery";
import { readProductCodeFromPathname } from "../config/compass-lending-products";

assert.equal(discoveryLaunchHref(""), "?discovery=launch");
assert.equal(
  discoveryLaunchHref("product=home-loan-balance-transfer"),
  "?product=home-loan-balance-transfer&discovery=launch",
);
assert.equal(
  discoveryLaunchHref("?product=home-loan-balance-transfer"),
  "?product=home-loan-balance-transfer&discovery=launch",
);

assert.equal(
  readProductCodeFromPathname("/home-loan", "?discovery=launch"),
  "home-loan",
);
assert.equal(
  readProductCodeFromPathname("/home-loan", "?product=home-loan-balance-transfer&discovery=launch"),
  "home-loan-balance-transfer",
);
assert.equal(readProductCodeFromPathname("/", "?discovery=launch"), null);

assert.equal(
  discoveryLaunchUrl("/home-loan?product=home-loan-balance-transfer"),
  "/home-loan?product=home-loan-balance-transfer&discovery=launch",
);

console.log("discovery-launch-href.proof: ok");
