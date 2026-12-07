import assert from "node:assert/strict";
import { buildCompassAnswersPayload } from "./declarable-journey-answers";
import { clearInapplicablePublishedAnswers, ensurePublishedFieldsAreReached } from "./journey-config";
import { resolveDiscoveryLaunchProduct, shouldStartDiscoveryLaunch } from "./launch-product-code";

const click = { nativeEvent: {}, currentTarget: {}, preventDefault() {} };
const page = resolveDiscoveryLaunchProduct(click, "home-loan");
assert.equal(page.status, "resolved");
if (page.status === "resolved") {
  assert.equal(page.productCode, "home-loan");
  assert.equal(page.source, "page");
}
const explicit = resolveDiscoveryLaunchProduct("personal-loan", "home-loan");
assert.equal(explicit.status, "resolved");
if (explicit.status === "resolved") assert.equal(explicit.productCode, "personal-loan");
assert.equal(resolveDiscoveryLaunchProduct("not-a-published-product", "home-loan").status, "resolved");
assert.equal(resolveDiscoveryLaunchProduct("[object Object]", "home-loan").status, "invalid-explicit");
assert.equal(resolveDiscoveryLaunchProduct(undefined, "home-loan-balance-transfer").status, "resolved");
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

const cleared = clearInapplicablePublishedAnswers(
  [
    {
      fieldId: "monthlyIncomeLabel",
      label: "Salary",
      fieldType: "currency",
      required: true,
      visibleWhenField: "employmentTypeCode",
      visibleWhenValues: ["salaried"],
    },
    {
      fieldId: "annualTurnoverLabel",
      label: "Turnover",
      fieldType: "currency",
      required: true,
      visibleWhenField: "employmentTypeCode",
      visibleWhenValues: ["self-employed-business"],
    },
  ],
  {
    employmentTypeCode: "self-employed-business",
    monthlyIncomeLabel: "100000",
    annualTurnoverLabel: "5000000",
  },
);
assert.equal(cleared.monthlyIncomeLabel, undefined);
assert.equal(cleared.annualTurnoverLabel, "5000000");

const order = ensurePublishedFieldsAreReached(["welcome", "mobile", "recommendation", "advantage"], {
  productCode: "home-loan",
  enterpriseProductCode: "HOME_LOAN",
  productLabel: "Home Loan",
  borrowerKind: "individual",
  configVersion: "journey-v2",
  dtoSource: "published_product_journey",
  fields: [
    {
      fieldId: "propertyCity",
      label: "Property city",
      fieldType: "city",
      required: true,
      stageId: "missing-stage",
    },
  ],
});
assert.deepEqual(order, ["welcome", "mobile", "recommendation", "field:propertyCity", "advantage"]);

const publishedPayload = buildCompassAnswersPayload(
  {
    city: "Mumbai",
    fieldAnswers: { propertyCity: "city-master-mumbai" },
  },
  new Set(["propertyCity", "mobile"]),
);
assert.equal(publishedPayload.propertyCity, "city-master-mumbai");
assert.equal("city" in publishedPayload, false);

const typedTurnover = buildCompassAnswersPayload(
  {
    annualTurnover: 2_00_00_000,
    fieldAnswers: { annualTurnover: "12000000" },
  },
  new Set(["annualTurnover"]),
);
assert.equal(typedTurnover.annualTurnover, "12000000");
const visualTurnover = buildCompassAnswersPayload(
  { annualTurnover: 2_00_00_000 },
  new Set(["annualTurnover"]),
);
assert.equal("annualTurnover" in visualTurnover, false);

console.log("compass governed-customer-journey.proof: ok");
