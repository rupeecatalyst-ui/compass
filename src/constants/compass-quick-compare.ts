import type { QuickCompareProductCode, QuickCompareProfile, QuickCompareUsage } from "@/types/compass-quick-compare";

export const QUICK_COMPARE_DISCLOSURE =
  "Sarthi is an AI loan specialist from Rupee Catalyst. Indicative guidance only. Credit decisions remain with lenders and a Rupee Catalyst investment banker.";

export const QUICK_COMPARE_OBJECTIVES = [
  { id: "reduce-emi", label: "Reduce monthly EMI" },
  { id: "reduce-roi", label: "Reduce existing interest rates" },
  { id: "cash-flow", label: "Improve monthly cash flow" },
  { id: "consolidate", label: "Consolidate existing obligations" },
  { id: "balance-transfer", label: "Explore a balance transfer" },
  { id: "additional-funding", label: "Obtain additional funding" },
  { id: "retain", label: "Check whether keeping my current loan is better" },
] as const;

export const QUICK_COMPARE_PRODUCT_LABELS: Record<QuickCompareProductCode, string> = {
  "home-loan": "Home Loan",
  "home-loan-balance-transfer": "Home Loan Balance Transfer",
  "personal-loan": "Personal Loan",
  "loan-against-property": "Loan Against Property",
  "business-loan": "Unsecured Business Loan",
};

export const QUICK_COMPARE_PRODUCT_HREFS: Record<QuickCompareProductCode, string> = {
  "home-loan": "/apply/home-loan",
  "home-loan-balance-transfer": "/apply/home-loan-balance-transfer",
  "personal-loan": "/apply/personal-loan",
  "loan-against-property": "/apply/loan-against-property",
  "business-loan": "/apply/business-loan",
};

export const SARTHI_HANDOFF_HREFS: Record<string, string> = {
  ...QUICK_COMPARE_PRODUCT_HREFS,
  "education-loan": "/apply/education-loan",
  "working-capital": "/apply/working-capital",
};

export const SARTHI_HANDOFF_LABELS: Record<string, string> = {
  ...QUICK_COMPARE_PRODUCT_LABELS,
  "education-loan": "Education Loan",
  "working-capital": "Working Capital",
};

/** Saarathi dialogue default. GPT-4.1 Mini shuts down on 14 January 2027. */
export const QUICK_COMPARE_DEFAULT_DIALOGUE_MODEL = "gpt-6-luna";

/** Saarathi analysis default. GPT-4.1 shuts down on 14 January 2027. */
export const QUICK_COMPARE_DEFAULT_ANALYSIS_MODEL = "gpt-6.1-terra";

export const QUICK_COMPARE_LIMITS = {
  maxTurns: 40,
  maxUniversalOpenAiCalls: 24,
  maxSessionTokens: 8000,
  maxOutputTokens: 400,
  timeoutMs: 12000,
  retries: 1,
  dialogueInrPer1k: 0.15,
  analysisInrPer1k: 0.6,
  dailyBudgetInr: 300,
} as const;

export function emptyQuickCompareProfile(): QuickCompareProfile {
  return {
    objective: null,
    employmentType: null,
    fullName: null,
    mobile: null,
    email: null,
    monthlyIncome: null,
    annualTurnover: null,
    monthlyExpenses: null,
    hasExistingLoans: null,
    loans: [],
    cards: [],
    additionalFunding: null,
    hasProperty: null,
    requestedLaunchProduct: null,
    nextStep: "objective",
    entryMode: "fitness",
    language: "en",
    pendingAmount: null,
    ageYears: null,
    requestedTenureMonths: null,
    pendingFact: null,
    languageChosen: false,
    city: null,
    cityId: null,
    cityState: null,
    mobileVerified: false,
    consentContact: null,
    assistedReview: false,
    productUndecided: false,
    conversationSummary: null,
    businessNature: null,
  };
}

export function emptyQuickCompareUsage(): QuickCompareUsage {
  return {
    provider: "deterministic" as const,
    modelDialogue:
      process.env.QUICK_COMPARE_MODEL_DIALOGUE?.trim() || QUICK_COMPARE_DEFAULT_DIALOGUE_MODEL,
    modelAnalysis:
      process.env.QUICK_COMPARE_MODEL_ANALYSIS?.trim() || QUICK_COMPARE_DEFAULT_ANALYSIS_MODEL,
    promptTokens: 0,
    completionTokens: 0,
    reasoningTokens: 0,
    dialoguePromptTokens: 0,
    dialogueCompletionTokens: 0,
    analysisPromptTokens: 0,
    analysisCompletionTokens: 0,
    estimatedCostInr: 0,
    openaiCalls: 0,
    liveOpenAi: false,
    lastTurnLatencyMs: null,
    lastOverrideReason: null,
  };
}
