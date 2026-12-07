import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compassAssessmentOutcome } from "../../../src/lib/compass-customer-gateway/assessment-outcome";
import {
  advantageScreen,
  assessmentOutcomeFromExistingFields,
  shouldSkipUnavailableAdvantageStage,
} from "./advantage-navigation";

const engine = readFileSync(
  new URL("../../../src/lib/home-loan-recommendation/customer-analysis.ts", import.meta.url),
  "utf8",
);
assert.match(engine, /GOVERNED_HOME_LOAN_PRODUCTS = \["HOME_LOAN", "HOME_LOAN_BT"\]/);

const displayable = {
  eligible: true,
  status: "ready" as const,
  amount: 25000,
  amountFormatted: "₹25,000",
};

for (const product of ["HOME_LOAN", "HOME_LOAN_BT"] as const) {
  assert.match(engine, new RegExp(product));

  const recommendations = compassAssessmentOutcome({
    status: "ready",
    cards: [{ lenderRef: "lender:fixture" }],
  });
  assert.equal(recommendations, "lender_recommendations");
  assert.equal(
    advantageScreen({ assessmentOutcome: recommendations, advantageDisplayable: true }),
    "show_advantage",
  );
  assert.equal(
    shouldSkipUnavailableAdvantageStage({
      assessmentOutcome: recommendations,
      advantageDisplayable: true,
    }),
    false,
  );

  const withoutAdvantage = compassAssessmentOutcome({
    status: "ready",
    cards: [{ lenderRef: "lender:fixture" }],
    assistedOffer: null,
  });
  assert.equal(withoutAdvantage, "lender_recommendations");
  assert.equal(
    advantageScreen({ assessmentOutcome: withoutAdvantage, advantageDisplayable: false }),
    "lender_recommendations",
  );

  const assisted = compassAssessmentOutcome({
    status: "pending",
    cards: [],
    assistedOffer: { headline: "Talk to an Expert" },
  });
  assert.equal(assisted, "assisted_offer");
  assert.equal(advantageScreen({ assessmentOutcome: assisted, advantageDisplayable: false }), "assisted_offer");
  assert.equal(
    shouldSkipUnavailableAdvantageStage({ assessmentOutcome: assisted, advantageDisplayable: false }),
    true,
  );

  const failed = compassAssessmentOutcome({
    status: "unavailable",
    cards: [],
    assistedOffer: null,
  });
  assert.equal(failed, "technical_failure");
  assert.equal(advantageScreen({ assessmentOutcome: failed, advantageDisplayable: false }), "retry");
  assert.notEqual(failed, "assisted_offer");

  const incomplete = compassAssessmentOutcome({ status: "pending", cards: [], assistedOffer: null });
  assert.equal(incomplete, "not_ready");
  assert.equal(advantageScreen({ assessmentOutcome: incomplete, advantageDisplayable: false }), "not_ready");
  assert.notEqual(incomplete, "technical_failure");

  assert.equal(
    assessmentOutcomeFromExistingFields({ recommendationsStatus: "ready", lenderCount: 1, assistedOffer: false }),
    recommendations,
  );
  assert.equal(
    assessmentOutcomeFromExistingFields({ recommendationsStatus: "pending", lenderCount: 0, assistedOffer: true }),
    assisted,
  );
  assert.equal(
    assessmentOutcomeFromExistingFields({ recommendationsStatus: "unavailable", lenderCount: 0, assistedOffer: false }),
    failed,
  );
  assert.equal(
    assessmentOutcomeFromExistingFields({ recommendationsStatus: "pending", lenderCount: 0, assistedOffer: false }),
    incomplete,
  );
}

assert.equal(displayable.amount > 0, true);
console.log("ADVANTAGE_NAVIGATION: PASS");
