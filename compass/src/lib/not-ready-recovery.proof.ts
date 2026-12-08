import assert from "node:assert/strict";
import { compassAssessmentOutcome } from "../../../src/lib/compass-customer-gateway/assessment-outcome";
import { advantageScreen } from "./advantage-navigation";
import {
  notReadyOpenFieldIds,
  shouldBypassEmptyConfiguredStage,
  storedAnswerHidesQuestion,
} from "./configured-stage-questions";
import { isVacantApplicationStage, type CompassJourneyConfig } from "./journey-config";

const config = {
  productCode: "home-loan",
  enterpriseProductCode: "HOME_LOAN",
  productLabel: "Home Loan",
  borrowerKind: "individual",
  configVersion: "proof",
  journeyVersion: 2,
  fields: [
    {
      fieldId: "propertyCity",
      label: "Property City",
      fieldType: "city",
      required: true,
      stageId: "recommendation",
      purpose: "recommendation",
      sequence: 1,
    },
  ],
} as CompassJourneyConfig;

const filled = { propertyCity: "Not a city master value" };
const open = notReadyOpenFieldIds({
  assessmentOutcome: "not_ready",
  missingPublicFieldKeys: ["propertyCity"],
});

assert.equal(shouldBypassEmptyConfiguredStage("recommendation", config, { propertyCity: "" }), false);
assert.equal(storedAnswerHidesQuestion("propertyCity", filled), true);
assert.equal(shouldBypassEmptyConfiguredStage("recommendation", config, filled), true);
assert.equal(storedAnswerHidesQuestion("propertyCity", filled, open), false);
assert.equal(shouldBypassEmptyConfiguredStage("recommendation", config, filled, open), false);
assert.equal(
  notReadyOpenFieldIds({
    assessmentOutcome: "technical_failure",
    missingPublicFieldKeys: ["propertyCity"],
  }).size,
  0,
);

function previousStage(openFields: ReadonlySet<string>): string | null {
  const order = ["displayName", "recommendation", "email", "application", "advantage"];
  const answers = { personalEmail: "meera@example.com" };
  for (let index = order.indexOf("advantage") - 1; index >= 0; index -= 1) {
    const candidate = order[index]!;
    if (candidate === "email" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(answers.personalEmail)) continue;
    if (isVacantApplicationStage(candidate, config)) continue;
    if (shouldBypassEmptyConfiguredStage(candidate, config, filled, openFields)) continue;
    return candidate;
  }
  return null;
}

assert.equal(previousStage(new Set()), "displayName");
assert.equal(previousStage(open), "recommendation");

const replaced = { propertyCity: "city-master-pune" };
assert.equal(storedAnswerHidesQuestion("propertyCity", replaced, open), false);
const reassessed = notReadyOpenFieldIds({
  assessmentOutcome: "lender_recommendations",
  missingPublicFieldKeys: ["propertyCity"],
});
assert.equal(reassessed.size, 0);
assert.equal(storedAnswerHidesQuestion("propertyCity", replaced, reassessed), true);
assert.equal(shouldBypassEmptyConfiguredStage("recommendation", config, replaced, reassessed), true);
assert.equal(previousStage(reassessed), "displayName");

const assisted = compassAssessmentOutcome({
  status: "pending",
  cards: [],
  assistedOffer: { headline: "Talk to an Expert" },
});
const failed = compassAssessmentOutcome({
  status: "unavailable",
  cards: [],
  assistedOffer: { headline: "Talk to an Expert" },
});
assert.equal(assisted, "assisted_offer");
assert.equal(advantageScreen({ assessmentOutcome: assisted, advantageDisplayable: false }), "assisted_offer");
assert.equal(failed, "technical_failure");
assert.equal(advantageScreen({ assessmentOutcome: failed, advantageDisplayable: false }), "retry");
assert.notEqual(failed, "assisted_offer");

console.log("NOT_READY_RECOVERY: PASS");
