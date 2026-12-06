import assert from "node:assert/strict";
import {
  compassJourneyConfigQuery,
  isDiscoveryClickArgument,
  resolveDiscoveryLaunchProduct,
  shouldClearJourneyDefinitionOnLaunch,
  shouldStartDiscoveryLaunch,
} from "./launch-product-code";

const click = {
  nativeEvent: {},
  currentTarget: {},
  target: {},
  preventDefault() {},
};

assert.equal(isDiscoveryClickArgument(click), true);
assert.equal(isDiscoveryClickArgument(undefined), false);
assert.equal(isDiscoveryClickArgument("home-loan"), false);

const homeFromClick = resolveDiscoveryLaunchProduct(click, "home-loan");
assert.deepEqual(homeFromClick, { status: "resolved", productCode: "home-loan", source: "page" });

const hlbtFromClick = resolveDiscoveryLaunchProduct(click, "home-loan-balance-transfer");
assert.deepEqual(hlbtFromClick, {
  status: "resolved",
  productCode: "home-loan-balance-transfer",
  source: "page",
});

assert.deepEqual(resolveDiscoveryLaunchProduct(undefined, "home-loan"), {
  status: "resolved",
  productCode: "home-loan",
  source: "page",
});
assert.deepEqual(resolveDiscoveryLaunchProduct("  ", "home-loan-balance-transfer"), {
  status: "resolved",
  productCode: "home-loan-balance-transfer",
  source: "page",
});

assert.deepEqual(resolveDiscoveryLaunchProduct("home-loan-balance-transfer", "home-loan"), {
  status: "resolved",
  productCode: "home-loan-balance-transfer",
  source: "explicit",
});
assert.deepEqual(resolveDiscoveryLaunchProduct("personal-loan", "home-loan"), {
  status: "resolved",
  productCode: "personal-loan",
  source: "explicit",
});

const invalid = resolveDiscoveryLaunchProduct("not-a-published-product", "home-loan");
assert.equal(invalid.status, "resolved");
if (invalid.status === "resolved") {
  assert.equal(invalid.productCode, "not-a-published-product");
  assert.notEqual(invalid.productCode, "home-loan");
}

assert.deepEqual(resolveDiscoveryLaunchProduct("[object Object]", "home-loan"), {
  status: "invalid-explicit",
  productCode: "[object Object]",
});
assert.deepEqual(resolveDiscoveryLaunchProduct(click, null), { status: "missing" });

assert.equal(compassJourneyConfigQuery("home-loan"), "productCode=home-loan");
assert.equal(
  compassJourneyConfigQuery("home-loan-balance-transfer"),
  "productCode=home-loan-balance-transfer",
);
assert.throws(() => compassJourneyConfigQuery(click), /must be a string/);
assert.throws(() => compassJourneyConfigQuery("[object Object]"), /invalid/);
assert.equal(compassJourneyConfigQuery("home-loan").includes("[object Object]"), false);

assert.equal(
  shouldStartDiscoveryLaunch({
    requestedProductCode: "home-loan",
    openProductCode: "home-loan",
    isOpen: true,
    phase: "loading",
  }),
  false,
);
assert.equal(
  shouldStartDiscoveryLaunch({
    requestedProductCode: "home-loan",
    openProductCode: "home-loan",
    isOpen: true,
    phase: "ready",
  }),
  false,
);
assert.equal(
  shouldStartDiscoveryLaunch({
    requestedProductCode: "home-loan",
    openProductCode: "home-loan",
    isOpen: true,
    phase: "unavailable",
  }),
  true,
);
assert.equal(
  shouldStartDiscoveryLaunch({
    requestedProductCode: "home-loan-balance-transfer",
    openProductCode: "home-loan",
    isOpen: true,
    phase: "ready",
  }),
  true,
);
assert.equal(
  shouldStartDiscoveryLaunch({
    requestedProductCode: "home-loan",
    openProductCode: "",
    isOpen: false,
    phase: "loading",
  }),
  true,
);

assert.equal(shouldClearJourneyDefinitionOnLaunch("", "home-loan"), true);
assert.equal(shouldClearJourneyDefinitionOnLaunch("home-loan", "home-loan-balance-transfer"), true);
assert.equal(shouldClearJourneyDefinitionOnLaunch("home-loan", "home-loan"), false);

console.log("launch-product-code.proof: ok");
