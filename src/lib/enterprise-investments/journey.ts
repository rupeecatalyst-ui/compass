import {
  hashJourneyDefinition,
  missingRequiredJourneyAnswers,
  readProductJourneyAdmin,
  saveProductJourneyDraft,
  setProductJourneyPublicEnabled,
  validateJourneyDraft,
  type JourneyDraft,
  type JourneyFieldDraft,
  type JourneyStageDraft,
} from "@/lib/product-journey/publication";

/**
 * Unpublished Mutual Fund discovery journey.
 * Field and stage shapes reuse Product Journey governance.
 * COMPASS public config serves only published journeys, and this draft is not published.
 */
export const MUTUAL_FUND_JOURNEY = {
  journeyCode: "mutual_fund_discovery",
  journeyVersion: 2,
  published: false,
  publiclyEnabled: false,
  productLabel: "Mutual Funds",
  otpVerification: "off" as const,
  consentVersion: "mf-consent-v1",
  recommendationBinding: "unavailable" as const,
};

const VERSION_1_FIELDS = [
  { key: "fullName", required: true },
  { key: "mobile", required: true },
  { key: "objective", required: true },
  { key: "amount", required: true },
  { key: "contributionMode", required: true },
  { key: "horizon", required: true },
  { key: "riskProfile", required: true },
  { key: "liquidityNeeds", required: true },
  { key: "consent", required: true },
] as const;

export const MUTUAL_FUND_JOURNEY_STAGES: JourneyStageDraft[] = [
  { stageId: "identity", kind: "questions", label: "Customer identification", sequence: 1 },
  { stageId: "objective", kind: "questions", label: "Investment objective", sequence: 2 },
  { stageId: "amount", kind: "questions", label: "Amount and mode", sequence: 3 },
  { stageId: "suitability", kind: "questions", label: "Suitability discovery", sequence: 4 },
  { stageId: "consent", kind: "confirmation", label: "Consent", sequence: 5 },
];

export const MUTUAL_FUND_OBJECTIVE_OPTIONS = [
  { value: "wealth_creation", label: "Wealth creation" },
  { value: "retirement", label: "Retirement planning" },
  { value: "education", label: "Children's education" },
  { value: "regular_income", label: "Regular income" },
  { value: "tax_planning", label: "Tax planning" },
  { value: "other", label: "Other specified goal" },
] as const;

export const MUTUAL_FUND_JOURNEY_FIELDS: JourneyFieldDraft[] = [
  { fieldId: "mobile", stageId: "identity", label: "Mobile number", fieldType: "mobile", required: true, sequence: 1, purpose: "identity" },
  { fieldId: "fullName", stageId: "identity", label: "Full name", fieldType: "short_text", required: true, sequence: 2, purpose: "identity" },
  { fieldId: "email", stageId: "identity", label: "Email address", fieldType: "email", required: true, sequence: 3, purpose: "identity" },
  { fieldId: "objective", stageId: "objective", label: "Investment objective", fieldType: "single_select", required: true, sequence: 4, purpose: "recommendation", options: [...MUTUAL_FUND_OBJECTIVE_OPTIONS] },
  { fieldId: "objectiveDetail", stageId: "objective", label: "Describe the other goal", fieldType: "long_text", required: false, sequence: 5, purpose: "recommendation", requiredWhen: { op: "equals", fieldId: "objective", value: "other" } },
  { fieldId: "contributionMode", stageId: "amount", label: "Investment mode", fieldType: "single_select", required: true, sequence: 6, purpose: "application", options: [
    { value: "lump_sum", label: "Lump sum" },
    { value: "sip", label: "SIP" },
    { value: "both", label: "Lump sum and SIP" },
  ] },
  { fieldId: "amount", stageId: "amount", label: "Lump-sum amount", fieldType: "currency", required: false, sequence: 7, purpose: "application", visibleWhen: { op: "or", conditions: [{ op: "equals", fieldId: "contributionMode", value: "lump_sum" }, { op: "equals", fieldId: "contributionMode", value: "both" }] }, requiredWhen: { op: "or", conditions: [{ op: "equals", fieldId: "contributionMode", value: "lump_sum" }, { op: "equals", fieldId: "contributionMode", value: "both" }] } },
  { fieldId: "sipAmount", stageId: "amount", label: "SIP amount", fieldType: "currency", required: false, sequence: 8, purpose: "application", visibleWhen: { op: "or", conditions: [{ op: "equals", fieldId: "contributionMode", value: "sip" }, { op: "equals", fieldId: "contributionMode", value: "both" }] }, requiredWhen: { op: "or", conditions: [{ op: "equals", fieldId: "contributionMode", value: "sip" }, { op: "equals", fieldId: "contributionMode", value: "both" }] } },
  { fieldId: "frequency", stageId: "amount", label: "SIP frequency", fieldType: "single_select", required: false, sequence: 9, purpose: "application", options: [
    { value: "monthly", label: "Monthly" },
    { value: "quarterly", label: "Quarterly" },
  ], visibleWhen: { op: "or", conditions: [{ op: "equals", fieldId: "contributionMode", value: "sip" }, { op: "equals", fieldId: "contributionMode", value: "both" }] } },
  { fieldId: "horizon", stageId: "amount", label: "Intended duration", fieldType: "short_text", required: true, sequence: 10, purpose: "recommendation" },
  { fieldId: "startDate", stageId: "amount", label: "Approximate start date", fieldType: "date", required: false, sequence: 11, purpose: "application" },
  { fieldId: "riskProfile", stageId: "suitability", label: "Risk tolerance", helpText: "Discovery only. This is not an approved suitability score.", fieldType: "single_select", required: true, sequence: 12, purpose: "recommendation", options: [
    { value: "low", label: "Lower tolerance for loss" },
    { value: "moderate", label: "Moderate tolerance for loss" },
    { value: "high", label: "Higher tolerance for loss" },
  ] },
  { fieldId: "lossAbsorption", stageId: "suitability", label: "Ability to absorb losses", fieldType: "long_text", required: true, sequence: 13, purpose: "recommendation" },
  { fieldId: "liquidityNeeds", stageId: "suitability", label: "Liquidity requirements", fieldType: "long_text", required: true, sequence: 14, purpose: "recommendation" },
  { fieldId: "experience", stageId: "suitability", label: "Existing investment experience", fieldType: "long_text", required: true, sequence: 15, purpose: "recommendation" },
  { fieldId: "constraints", stageId: "suitability", label: "Investment constraints", fieldType: "long_text", required: false, sequence: 16, purpose: "enrichment" },
  { fieldId: "financialCapacity", stageId: "suitability", label: "Relevant financial capacity", fieldType: "long_text", required: false, sequence: 17, purpose: "enrichment" },
  { fieldId: "consentPersonalData", stageId: "consent", label: "Personal-data processing consent", fieldType: "consent", required: true, sequence: 18, purpose: "application" },
  { fieldId: "consentCommunication", stageId: "consent", label: "Contact and communication consent", fieldType: "consent", required: true, sequence: 19, purpose: "application" },
  { fieldId: "consentDisclosures", stageId: "consent", label: "Investment disclosure acknowledgement", fieldType: "consent", required: true, sequence: 20, purpose: "application" },
  { fieldId: "consentMarketing", stageId: "consent", label: "Optional marketing communication", helpText: "Optional. Leave unanswered to decline.", fieldType: "consent", required: false, sequence: 21, purpose: "enrichment" },
];

export type MutualFundJourneyAnswers = Record<string, string>;

function answered(answers: MutualFundJourneyAnswers, key: string): boolean {
  return String(answers[key] ?? "").trim().length > 0;
}

function isVersion1Submission(answers: MutualFundJourneyAnswers): boolean {
  const version2Keys = ["consentPersonalData", "email", "sipAmount", "lossAbsorption", "experience"];
  return !version2Keys.some((key) => answered(answers, key));
}

export function mutualFundJourneyVersion(answers: MutualFundJourneyAnswers): 1 | 2 {
  return isVersion1Submission(answers) ? 1 : 2;
}

export function validateMutualFundJourney(answers: MutualFundJourneyAnswers): string[] {
  if (isVersion1Submission(answers) || (!answered(answers, "consentPersonalData") && answered(answers, "consent"))) {
    return VERSION_1_FIELDS.filter((field) => field.required && !answered(answers, field.key)).map((field) => field.key);
  }
  return missingRequiredJourneyAnswers(MUTUAL_FUND_JOURNEY_FIELDS, answers);
}

/**
 * Seed for the Product Journey registry. The registry draft is the runtime authority.
 * lodSource stays the shared registry token. documentCollection "not_collected" records
 * that this unpublished journey does not open the Opportunity document checklist.
 */
export function mutualFundDiscoveryJourneyDraft(): JourneyDraft {
  return {
    productCode: MUTUAL_FUND_JOURNEY.journeyCode,
    productLabel: MUTUAL_FUND_JOURNEY.productLabel,
    lifecycle: "draft",
    previewed: false,
    publiclyEnabled: false,
    advantageEnabled: false,
    recommendationBinding: "unavailable",
    consentVersion: MUTUAL_FUND_JOURNEY.consentVersion,
    lodSource: "opportunity_lod",
    documentCollection: "not_collected",
    confirmation: {
      title: "Discovery recorded",
      body: "This unpublished draft records investor discovery only. It does not confirm a recommendation or publish the journey.",
    },
    sourceReference: "mutual-fund-discovery-seed",
    mobileCapture: "off",
    otpVerification: "off",
    stages: MUTUAL_FUND_JOURNEY_STAGES,
    fields: MUTUAL_FUND_JOURNEY_FIELDS,
  };
}

export async function ensureMutualFundDiscoveryDraft(organizationId: string, actorId: string) {
  const code = MUTUAL_FUND_JOURNEY.journeyCode;
  let current = await readProductJourneyAdmin(organizationId, code);
  if (!current.draft) {
    const draft = mutualFundDiscoveryJourneyDraft();
    const validation = validateJourneyDraft(draft);
    if (!validation.ok) {
      throw new Error(`Mutual Fund journey draft is invalid: ${validation.errors.join(", ")}`);
    }
    await saveProductJourneyDraft(organizationId, draft, actorId);
    current = await readProductJourneyAdmin(organizationId, code);
  }
  if (
    current.draft &&
    current.draft.sourceReference === "mutual-fund-discovery-seed" &&
    current.draft.documentCollection !== "not_collected" &&
    !current.published &&
    current.effectiveVersion == null
  ) {
    const marked = { ...current.draft, documentCollection: "not_collected" as const, publiclyEnabled: false };
    const validation = validateJourneyDraft(marked);
    if (!validation.ok) {
      throw new Error(`Mutual Fund journey draft is invalid: ${validation.errors.join(", ")}`);
    }
    await saveProductJourneyDraft(organizationId, marked, actorId);
    current = await readProductJourneyAdmin(organizationId, code);
  }
  if (current.publiclyEnabled) {
    await setProductJourneyPublicEnabled(organizationId, code, false, actorId);
    current = await readProductJourneyAdmin(organizationId, code);
  }
  if (!current.draft || current.published || current.publiclyEnabled || current.effectiveVersion != null) {
    throw new Error("The Mutual Fund journey must remain an unpublished draft.");
  }
  return {
    draft: current.draft,
    bookRevision: current.bookRevision,
    configurationHash: hashJourneyDefinition(current.draft),
  };
}
