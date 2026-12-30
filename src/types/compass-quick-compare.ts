export const QUICK_COMPARE_PRODUCTS = [
  "home-loan",
  "home-loan-balance-transfer",
  "personal-loan",
  "loan-against-property",
  "business-loan",
] as const;

export type QuickCompareProductCode = (typeof QUICK_COMPARE_PRODUCTS)[number];

export type QuickCompareUnknown = null;

export type QuickCompareLoanObligation = {
  lender: string | null;
  monthlyEmi: number | null;
  roiPercent: number | null;
  outstanding: number | null;
  remainingTenureMonths: number | null;
};

export type QuickCompareCardObligation = {
  issuingBank: string | null;
  monthlyEmi: number | null;
};

export type QuickCompareLanguage = "en" | "hi" | "mr" | "gu" | "hinglish";

export type QuickComparePendingAmount = {
  field: "monthlyIncome" | "monthlyEmi" | "additionalFunding" | "outstanding" | "annualTurnover";
  value: number;
  spoken: string;
  period?: "monthly" | "annual";
  displayValue?: number;
};

export type QuickComparePendingFact =
  | { kind: "name"; value: string }
  | { kind: "ageYears"; value: number }
  | { kind: "tenureMonths"; value: number };

export type QuickCompareProfile = {
  objective: string | null;
  employmentType: "salaried" | "self-employed" | null;
  fullName: string | null;
  mobile: string | null;
  email: string | null;
  monthlyIncome: number | null;
  annualTurnover?: number | null;
  monthlyExpenses: number | null;
  hasExistingLoans: boolean | null;
  loans: QuickCompareLoanObligation[];
  cards: QuickCompareCardObligation[];
  additionalFunding: number | null;
  hasProperty: boolean | null;
  requestedLaunchProduct: string | null;
  nextStep: string;
  entryMode?: "fitness" | "universal";
  language?: QuickCompareLanguage;
  pendingAmount?: QuickComparePendingAmount | null;
  ageYears?: number | null;
  requestedTenureMonths?: number | null;
  pendingFact?: QuickComparePendingFact | null;
  languageChosen?: boolean;
  city?: string | null;
  cityId?: string | null;
  cityState?: string | null;
  mobileVerified?: boolean;
  mobileVerificationKind?: "unverified" | "simulated" | "provider";
  consentContact?: boolean | null;
  assistedReview?: boolean;
  productUndecided?: boolean;
  conversationSummary?: string | null;
  businessNature?: string | null;
};

export type QuickCompareMessageDto = {
  id: string;
  role: "customer" | "saarathi" | "banker" | "system";
  body: string;
  createdAt: string;
};

export type QuickCompareControl =
  | { kind: "buttons"; field: string; options: { id: string; label: string }[] }
  | { kind: "text"; field: string; label: string; input: "text" | "tel" | "email" | "number" }
  | { kind: "city"; field: "city"; label: string }
  | { kind: "consent"; field: "consentContact" | "consentPromo"; label: string }
  | { kind: "none" };

export type QuickCompareReport = {
  status: "preliminary" | "indicative";
  currentPosition: string;
  monthlyObligations: number | null;
  debtBurdenPercent: number | null;
  surplusBeforeExpenses: number | null;
  surplusAfterExpenses: number | null;
  potentialMonthlySaving: number | null;
  potentialInterestSaving: number | null;
  strategies: string[];
  scenarios: { label: string; monthlyEmi: number | null; totalRepayment: number | null; note: string }[];
  products: { code: QuickCompareProductCode; label: string; href: string; reason: string }[];
  lenderRecommendations?: { displayName: string; interestRateLabel: string | null; reason: string }[];
  recommendationClarification?: string | null;
  assumptions: string[];
  limitations: string[];
  calculationRefs: string[];
};

export type QuickCompareUsage = {
  provider: "openai" | "test-double" | "deterministic";
  modelDialogue: string;
  modelAnalysis: string;
  promptTokens: number;
  completionTokens: number;
  reasoningTokens: number;
  dialoguePromptTokens: number;
  dialogueCompletionTokens: number;
  analysisPromptTokens: number;
  analysisCompletionTokens: number;
  estimatedCostInr: number;
  openaiCalls: number;
  liveOpenAi: boolean;
  lastTurnLatencyMs?: number | null;
  lastOverrideReason?: string | null;
};

export type QuickCompareSessionDto = {
  sessionToken: string;
  status: string;
  conversationStatus: string;
  assistanceStatus: string;
  contactId: string | null;
  profile: QuickCompareProfile;
  messages: QuickCompareMessageDto[];
  control: QuickCompareControl;
  report: QuickCompareReport | null;
  usage: QuickCompareUsage;
  disclosure: string;
  bankerAvailable: boolean;
};
