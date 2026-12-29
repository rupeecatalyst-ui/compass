export const SARTHI_UNIVERSAL_BRAND = {
  name: "Sarthi",
  title: "Your Loan Specialist",
  line: "Guiding Every Loan Decision",
  poweredBy: "Powered by Rupee Catalyst",
  opening: "How can I help you today?",
  asset: "/brand/saarathi-character.png",
} as const;

export const SARTHI_UNIVERSAL_STARTERS = [
  { id: "get-loan", label: "Get me a loan.", text: "Get me a loan." },
  { id: "reduce-emi", label: "Reduce my existing loan EMI.", text: "Reduce my existing loan EMI." },
  { id: "grow-business", label: "Grow my business with capital.", text: "Grow my business with capital." },
  { id: "eligibility", label: "Explore my loan eligibility.", text: "Explore my loan eligibility." },
] as const;

export const SARTHI_UNIVERSAL_LANGUAGES = [
  { id: "en", label: "English", speech: "en-IN" },
  { id: "hi", label: "हिन्दी", speech: "hi-IN" },
  { id: "hinglish", label: "Hinglish", speech: "en-IN" },
] as const;

export const SARTHI_TOKEN_KEY = "compass.sarthi.token";
export const SARTHI_HANDOFF_KEY = "compass.sarthi.handoff";
export const SARTHI_LANGUAGE_KEY = "compass.sarthi.language";
export const SARTHI_CAMPAIGN_TOKEN_KEY = "compass.sarthi.campaignToken";

export const SARTHI_PRODUCT_BY_ENTERPRISE: Record<string, string> = {
  HOME_LOAN: "home-loan",
  HOME_LOAN_BT: "home-loan-balance-transfer",
  PERSONAL_LOAN: "personal-loan",
  LAP: "loan-against-property",
  BUSINESS_LOAN_UNSECURED: "business-loan",
};
