import { ROUTES } from "@/constants/routes";

export const SAARATHI_BRAND = {
  name: "SAARATHI",
  title: "Your Loan Specialist",
  line: "Guiding Every Loan Decision",
  cta: "Talk to Saarathi",
  asset: "/brand/saarathi-character.png",
} as const;

export const SAARATHI_OPENERS = {
  home: "Let's discover your financial advantage.",
  "home-loan": "Planning to buy your dream home?",
  "home-loan-balance-transfer": "Could you be saving on your existing home loan?",
  "personal-loan": "Let's explore your personal financing needs.",
  "loan-against-property": "Discover the financial potential of your property.",
  "business-loan": "Let's find funding options for your business.",
  "education-loan": "Planning for a brighter future?",
  "working-capital": "Let's understand your business funding requirements.",
} as const;

export type SaarathiContext = keyof typeof SAARATHI_OPENERS;

export function saarathiHref(context: SaarathiContext = "home") {
  const params = new URLSearchParams({ context, utm_campaign: "quick-compare", utm_source: context });
  return `${ROUTES.QUICK_COMPARE}?${params.toString()}`;
}

export function readSaarathiContext(value: string | null): SaarathiContext {
  if (value && value in SAARATHI_OPENERS) return value as SaarathiContext;
  return "home";
}
