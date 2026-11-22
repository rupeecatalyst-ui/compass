/**
 * Mutual Fund discovery journey governed by Catalyst One.
 * published is false. COMPASS public journey config serves only published product journeys.
 * Do not copy these questions into COMPASS. Publication is a later approval.
 */
export const MUTUAL_FUND_JOURNEY = {
  journeyCode: "mutual_fund_discovery",
  journeyVersion: 1,
  published: false,
  productLabel: "Mutual Funds",
  fields: [
    { key: "fullName", label: "Full name", required: true },
    { key: "mobile", label: "Mobile", required: true },
    { key: "objective", label: "Investment objective", required: true },
    { key: "amount", label: "Investment amount", required: true },
    { key: "contributionMode", label: "Lump sum or SIP", required: true },
    { key: "horizon", label: "Investment horizon", required: true },
    { key: "riskProfile", label: "Risk profile", required: true },
    { key: "liquidityNeeds", label: "Liquidity needs", required: true },
    { key: "suitabilityNotes", label: "Other suitability information", required: false },
    { key: "consent", label: "Customer consent and disclosures", required: true },
  ],
} as const;

export type MutualFundJourneyAnswers = Record<string, string>;

export function validateMutualFundJourney(answers: MutualFundJourneyAnswers): string[] {
  return MUTUAL_FUND_JOURNEY.fields
    .filter((field) => field.required && !String(answers[field.key] ?? "").trim())
    .map((field) => field.key);
}
