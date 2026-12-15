/**
 * Labelled assessment responses for isolated certification only.
 * They are not lender eligibility and are ignored unless the process
 * is started with COMPASS_TECHNICAL_FIXTURES=isolated.
 */

export const TECHNICAL_FIXTURE_HEADER = "x-compass-technical-fixture";

export const TECHNICAL_FIXTURE_LABELS = [
  "technical_failure",
  "assisted_offer",
  "incomplete_details",
  "eligible_without_advantage",
] as const;

export type TechnicalFixtureLabel = (typeof TECHNICAL_FIXTURE_LABELS)[number];

const FIXTURE_MARK = "Technical fixture";

export function technicalFixtureLabel(value: string | null | undefined): TechnicalFixtureLabel | null {
  const label = value?.trim();
  if (!label) return null;
  return TECHNICAL_FIXTURE_LABELS.find((item) => item === label) ?? null;
}

export function isolatedTechnicalFixture(input: {
  enabled: boolean;
  label: string | null | undefined;
}): Record<string, unknown> | null {
  if (!input.enabled) return null;
  const label = technicalFixtureLabel(input.label);
  if (!label) return null;
  if (label === "technical_failure") {
    return {
      assessmentOutcome: "technical_failure",
      missingPublicFieldKeys: [],
      advantage: null,
      roiCategoryStatement: null,
      sarathiMessages: [],
      recommendations: {
        status: "unavailable",
        message: `${FIXTURE_MARK}: technical failure`,
        cards: [],
        assistedOffer: null,
      },
    };
  }
  if (label === "assisted_offer") {
    return {
      assessmentOutcome: "assisted_offer",
      missingPublicFieldKeys: [],
      advantage: null,
      roiCategoryStatement: null,
      sarathiMessages: [],
      recommendations: {
        status: "pending",
        message: `${FIXTURE_MARK}: assisted offer`,
        cards: [],
        assistedOffer: {
          headline: "Talk to an Expert",
          body: `${FIXTURE_MARK}: assisted offer`,
          requestedAmountRupees: null,
          ltvSupportedAmountRupees: null,
          incomeSupportedAmountRupees: null,
          eligibilityGapRupees: null,
          enhancementRoutes: [],
        },
      },
    };
  }
  if (label === "incomplete_details") {
    return {
      assessmentOutcome: "not_ready",
      missingPublicFieldKeys: ["approxCibilScore"],
      advantage: null,
      roiCategoryStatement: null,
      sarathiMessages: [],
      recommendations: {
        status: "pending",
        message: `${FIXTURE_MARK}: incomplete details`,
        cards: [],
        assistedOffer: null,
      },
    };
  }
  return {
    assessmentOutcome: "lender_recommendations",
    missingPublicFieldKeys: [],
    advantage: {
      title: FIXTURE_MARK,
      amount: null,
      amountFormatted: null,
      eligible: false,
      status: "ineligible",
      disclaimer: `${FIXTURE_MARK}: eligible without displayable advantage`,
      requestedLoanAmount: null,
    },
    roiCategoryStatement: null,
    sarathiMessages: [],
    recommendations: {
      status: "ready",
      message: `${FIXTURE_MARK}: eligible without displayable advantage`,
      cards: [
        {
          lenderRef: "fixture:lender",
          displayName: "Technical Fixture Lender",
          rank: 1,
          tier: "best",
          interestRateLabel: "Indicative ROI 9%",
          estimatedEmiLabel: "Not available",
          processingTimeLabel: "Not available",
          reasons: [`${FIXTURE_MARK}: eligible without displayable advantage`],
          benefits: [],
          tentativeOfferLabel: "₹10,00,000",
          requestedAmountLabel: "₹10,00,000",
          programmeId: "FIXTURE_PROGRAMME",
          matchState: "eligible",
        },
      ],
      assistedOffer: null,
    },
  };
}
