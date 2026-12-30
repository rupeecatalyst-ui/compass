/**
 * Founder Phase 1 universal Sarthi entry. Conversational prompts, not questionnaire steps.
 * Customer-facing spelling is Sarthi. Catalyst One remains the financial SSOT.
 */

export const SARTHI_UNIVERSAL_BRAND = {
  name: "Sarthi",
  title: "Your Loan Specialist",
  line: "Guiding Every Loan Decision",
  poweredBy: "Powered by Rupee Catalyst",
  opening:
    "Hello! Welcome to Rupee Catalyst. I'm Sarthi, your loan specialist.\n\nWhich language would you prefer to chat with me in?",
} as const;

export const SARTHI_UNIVERSAL_STARTERS = [
  { id: "get-loan", label: "Get me a loan.", text: "Get me a loan." },
  { id: "reduce-emi", label: "Reduce my existing loan EMI.", text: "Reduce my existing loan EMI." },
  { id: "grow-business", label: "Grow my business with capital.", text: "Grow my business with capital." },
  { id: "eligibility", label: "Explore my loan eligibility.", text: "Explore my loan eligibility." },
] as const;

export const SARTHI_UNIVERSAL_LANGUAGES = [
  { id: "en", label: "English" },
  { id: "hi", label: "हिन्दी" },
  { id: "mr", label: "मराठी" },
  { id: "gu", label: "ગુજરાતી" },
  { id: "hinglish", label: "Hinglish" },
] as const;

export const SARTHI_STAGING_PATH = "/sarthi";
export const SARTHI_PROPOSED_CANONICAL_HOST = "sarthi.rupeecatalyst.com";
export const SARTHI_STAGING_HOST = "staging-sarthi.rupeecatalyst.com";
