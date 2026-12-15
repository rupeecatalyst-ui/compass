import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compassAssessmentOutcome } from "../../../src/lib/compass-customer-gateway/assessment-outcome";
import {
  advantageScreen,
  assessmentOutcomeFromExistingFields,
  publishedAdvantageIsDisplayable,
  shouldSkipUnavailableAdvantageStage,
} from "./advantage-navigation";
import { authoritativeRequestedAmountRupees, customerFactIdentity, presentsCurrency } from "./declarable-journey-answers";
import { isolatedTechnicalFixture } from "./technical-fixtures";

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

const outstandingOnly = authoritativeRequestedAmountRupees({
  fieldAnswers: { outstandingLoanAmountLabel: "4500000" },
});
assert.equal(outstandingOnly, 4500000);
assert.equal(
  authoritativeRequestedAmountRupees({
    fieldAnswers: { requestedAmountLabel: "7500000", outstandingLoanAmountLabel: "4500000" },
  }),
  7500000,
);
assert.equal(authoritativeRequestedAmountRupees({ outstandingLoanAmount: 4000000 }), null);
const readyAdvantage = {
  title: "Advantage",
  amount: 13500,
  amountFormatted: "₹13,500",
  eligible: true,
  status: "ready" as const,
  disclaimer: "Indicative",
  requestedLoanAmount: "4500000",
};
assert.equal(publishedAdvantageIsDisplayable(readyAdvantage, outstandingOnly), true);
assert.equal(publishedAdvantageIsDisplayable(readyAdvantage, null), true);
assert.equal(
  advantageScreen({ assessmentOutcome: "lender_recommendations", advantageDisplayable: true }),
  "show_advantage",
);
assert.equal(
  shouldSkipUnavailableAdvantageStage({
    assessmentOutcome: "lender_recommendations",
    advantageDisplayable: true,
  }),
  false,
);
assert.equal(publishedAdvantageIsDisplayable(readyAdvantage, 7500000), false);
assert.equal(
  publishedAdvantageIsDisplayable({ ...readyAdvantage, amount: null, amountFormatted: null, eligible: false }, null),
  false,
);

const sameFacts = {
  fieldAnswers: {
    approxCibilScore: "750 – 799",
    monthlyIncomeLabel: "200000",
    requestedAmountLabel: "5000000",
  },
};
const amountMissing = {
  fieldAnswers: {
    approxCibilScore: "750 – 799",
    monthlyIncomeLabel: "200000",
  },
};
const cibilChanged = {
  fieldAnswers: {
    approxCibilScore: "650 – 699",
    monthlyIncomeLabel: "200000",
    requestedAmountLabel: "5000000",
  },
};
assert.equal(presentsCurrency("delayedEmiCount", "currency"), false);
assert.equal(presentsCurrency("requestedAmountLabel", "currency"), true);
assert.equal(customerFactIdentity(sameFacts), customerFactIdentity(amountMissing));
assert.notEqual(customerFactIdentity(sameFacts), customerFactIdentity(cibilChanged));
assert.equal(isolatedTechnicalFixture({ enabled: false, label: "technical_failure" }), null);
assert.equal(isolatedTechnicalFixture({ enabled: true, label: "not-a-fixture" }), null);
assert.equal(
  (isolatedTechnicalFixture({ enabled: true, label: "technical_failure" }) as { assessmentOutcome: string })
    .assessmentOutcome,
  "technical_failure",
);
assert.equal(
  (isolatedTechnicalFixture({ enabled: true, label: "assisted_offer" }) as { assessmentOutcome: string })
    .assessmentOutcome,
  "assisted_offer",
);
assert.equal(
  (isolatedTechnicalFixture({ enabled: true, label: "incomplete_details" }) as { assessmentOutcome: string })
    .assessmentOutcome,
  "not_ready",
);
assert.equal(
  (isolatedTechnicalFixture({ enabled: true, label: "eligible_without_advantage" }) as { assessmentOutcome: string })
    .assessmentOutcome,
  "lender_recommendations",
);

const ranking = readFileSync(
  new URL("../../../src/lib/home-loan-recommendation/engine.ts", import.meta.url),
  "utf8",
);
assert.match(ranking, /tentativeOfferRupees/);
assert.match(ranking, /applicableRoiPercent/);
assert.match(ranking, /lenderScore/);

console.log("ADVANTAGE_NAVIGATION: PASS");
