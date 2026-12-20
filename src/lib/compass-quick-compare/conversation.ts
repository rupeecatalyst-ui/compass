import {
  QUICK_COMPARE_OBJECTIVES,
  emptyQuickCompareProfile,
} from "@/constants/compass-quick-compare";
import type { QuickCompareControl, QuickCompareProfile } from "@/types/compass-quick-compare";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function displayStructuredAnswer(field: string, value: string): string {
  if (field === "objective") {
    return QUICK_COMPARE_OBJECTIVES.find((row) => row.id === value)?.label ?? value;
  }
  if (field === "employmentType") {
    return value === "self-employed" ? "Self-employed" : value === "salaried" ? "Salaried" : value;
  }
  if (field === "hasExistingLoans" || field === "hasProperty") {
    return value === "yes" ? "Yes" : value === "no" ? "No" : value;
  }
  if (field === "consentContact" || field === "consentPromo") {
    return value === "yes" ? "Agreed" : "Declined";
  }
  return value;
}

export function parseMoney(value: string): number | null {
  const cleaned = value.replace(/[₹,\s]/g, "").toLowerCase();
  if (!cleaned || cleaned === "unknown" || cleaned === "skip" || cleaned === "notsure") return null;
  const lakh = cleaned.match(/^(\d+(?:\.\d+)?)l(akh)?$/);
  if (lakh) return Math.round(Number(lakh[1]) * 100000);
  const numeric = Number(cleaned);
  return Number.isFinite(numeric) && numeric >= 0 ? numeric : null;
}

export function extractNaturalFacts(text: string): Partial<QuickCompareProfile> {
  const next: Partial<QuickCompareProfile> = {};
  const income = text.match(/(?:income|salary|earn(?:ing)?)\D{0,12}(\d[\d,]*)/i);
  const emi = text.match(/(?:emi)\D{0,12}(\d[\d,]*)/i);
  const roi = text.match(/(\d+(?:\.\d+)?)\s*%/);
  if (income) next.monthlyIncome = parseMoney(income[1]);
  if (/self[-\s]?employed|business/i.test(text)) next.employmentType = "self-employed";
  if (/salaried|salary/i.test(text) && !next.employmentType) next.employmentType = "salaried";
  if (emi || roi) {
    next.loans = [
      {
        lender: null,
        monthlyEmi: emi ? parseMoney(emi[1]) : null,
        roiPercent: roi ? Number(roi[1]) : null,
        outstanding: null,
        remainingTenureMonths: null,
      },
    ];
    next.hasExistingLoans = true;
  }
  return next;
}

export function mergeProfile(base: QuickCompareProfile, patch: Partial<QuickCompareProfile>): QuickCompareProfile {
  return {
    ...base,
    ...patch,
    loans: patch.loans ?? base.loans,
    cards: patch.cards ?? base.cards,
  };
}

export function applyExtractedFacts(
  profile: QuickCompareProfile,
  facts: Partial<QuickCompareProfile>,
): QuickCompareProfile {
  return advanceKnownSteps(mergeProfile(profile, facts));
}

function advanceKnownSteps(profile: QuickCompareProfile): QuickCompareProfile {
  const next = { ...profile, loans: [...profile.loans], cards: [...profile.cards] };
  if (next.nextStep === "objective" && next.objective) next.nextStep = "employment";
  if (next.nextStep === "employment" && next.employmentType) next.nextStep = "name";
  if (next.nextStep === "income" && next.monthlyIncome != null) next.nextStep = "expenses";
  if (next.nextStep === "hasLoans" && next.hasExistingLoans != null) {
    next.nextStep = next.hasExistingLoans ? "lender" : "cardBank";
    if (next.hasExistingLoans && next.loans.length === 0) next.loans = [emptyLoan()];
  }
  if (next.nextStep === "emi" && next.loans[0]?.monthlyEmi != null) next.nextStep = "roi";
  if (next.nextStep === "roi" && next.loans[0]?.roiPercent != null) next.nextStep = "outstanding";
  return next;
}

export function nextControl(profile: QuickCompareProfile): QuickCompareControl {
  switch (profile.nextStep) {
    case "objective":
      return { kind: "buttons", field: "objective", options: [...QUICK_COMPARE_OBJECTIVES] };
    case "employment":
      return {
        kind: "buttons",
        field: "employmentType",
        options: [
          { id: "salaried", label: "Salaried" },
          { id: "self-employed", label: "Self-employed" },
        ],
      };
    case "name":
      return { kind: "text", field: "fullName", label: "Full name", input: "text" };
    case "mobile":
      return { kind: "text", field: "mobile", label: "Mobile number", input: "tel" };
    case "email":
      return { kind: "text", field: "email", label: "Email address", input: "email" };
    case "consentContact":
      return {
        kind: "consent",
        field: "consentContact",
        label: "I agree that Rupee Catalyst may contact me about this enquiry.",
      };
    case "consentPromo":
      return {
        kind: "consent",
        field: "consentPromo",
        label: "I agree to receive promotional updates. This is optional.",
      };
    case "income":
      return {
        kind: "text",
        field: "monthlyIncome",
        label: profile.employmentType === "self-employed" ? "Assessed monthly business income" : "Monthly income",
        input: "number",
      };
    case "expenses":
      return { kind: "text", field: "monthlyExpenses", label: "Monthly household expenses, if you wish to share", input: "number" };
    case "hasLoans":
      return {
        kind: "buttons",
        field: "hasExistingLoans",
        options: [
          { id: "yes", label: "Yes, I have existing loans" },
          { id: "no", label: "No existing loans" },
        ],
      };
    case "lender":
      return { kind: "text", field: "lender", label: "Current lender, if known", input: "text" };
    case "emi":
      return { kind: "text", field: "emi", label: "Current monthly EMI", input: "number" };
    case "roi":
      return { kind: "text", field: "roi", label: "Current interest rate, if known", input: "number" };
    case "outstanding":
      return { kind: "text", field: "outstanding", label: "Outstanding balance, if known", input: "number" };
    case "tenure":
      return { kind: "text", field: "tenure", label: "Remaining tenure in months, if known", input: "number" };
    case "cardBank":
      return { kind: "text", field: "cardBank", label: "Credit card issuing bank, or type none", input: "text" };
    case "cardEmi":
      return { kind: "text", field: "cardEmi", label: "Total monthly credit card EMI", input: "number" };
    case "funding":
      return { kind: "text", field: "additionalFunding", label: "Additional funding required, or 0", input: "number" };
    case "property":
      return {
        kind: "buttons",
        field: "hasProperty",
        options: [
          { id: "yes", label: "Yes, property is available" },
          { id: "no", label: "No property to offer" },
        ],
      };
    default:
      return { kind: "none" };
  }
}

export function promptForStep(profile: QuickCompareProfile): string {
  switch (profile.nextStep) {
    case "objective":
      return "What would you like to improve first?";
    case "employment":
      return "Are you salaried or self-employed?";
    case "name":
      return "May I have your full name so I can save this comparison for you?";
    case "mobile":
      return "What is your mobile number?";
    case "email":
      return "What is your email address?";
    case "consentContact":
      return "Please confirm contact consent for this enquiry.";
    case "consentPromo":
      return "Promotional updates are optional and separate from this enquiry.";
    case "income":
      return profile.employmentType === "self-employed"
        ? "What monthly business income should I use? If it varies, share a typical month."
        : "What is your monthly income?";
    case "expenses":
      return "If you are comfortable sharing, what are your monthly household expenses? You may skip.";
    case "hasLoans":
      return "Do you currently pay any loan EMIs?";
    case "lender":
      return "Which lender is the main existing loan with? You may say unknown.";
    case "emi":
      return "What is the monthly EMI on that loan?";
    case "roi":
      return "If you know it, what is the current interest rate? You may skip.";
    case "outstanding":
      return "If you know it, what is the outstanding balance? You may skip.";
    case "tenure":
      return "If you know it, how many months remain? You may skip.";
    case "cardBank":
      return "If you pay credit card instalments, which bank issued the card? Type none if not applicable.";
    case "cardEmi":
      return "What is the total monthly EMI on those card instalments?";
    case "funding":
      return "Do you need any additional funding? Enter the amount, or 0.";
    case "property":
      return "Is any property available as collateral, if relevant?";
    case "report":
      return "I have prepared an indicative financial direction report from the facts available.";
    default:
      return "How else can I help with this comparison?";
  }
}

export function applyStructuredAnswer(
  profile: QuickCompareProfile,
  field: string,
  raw: string,
): { profile: QuickCompareProfile; error?: string } {
  const next = { ...profile, loans: [...profile.loans], cards: [...profile.cards] };
  const value = raw.trim();
  if (field === "objective") {
    if (!QUICK_COMPARE_OBJECTIVES.some((row) => row.id === value)) return { profile, error: "Please choose one objective." };
    next.objective = value;
    next.nextStep = "employment";
    return { profile: next };
  }
  if (field === "employmentType") {
    if (value !== "salaried" && value !== "self-employed") return { profile, error: "Please choose salaried or self-employed." };
    next.employmentType = value;
    next.nextStep = "name";
    return { profile: next };
  }
  if (field === "fullName") {
    if (value.length < 2) return { profile, error: "Please enter your full name." };
    next.fullName = value;
    next.nextStep = "mobile";
    return { profile: next };
  }
  if (field === "mobile") {
    const digits = value.replace(/\D/g, "");
    if (digits.length < 10) return { profile, error: "Please enter a valid mobile number." };
    next.mobile = digits;
    next.nextStep = "email";
    return { profile: next };
  }
  if (field === "email") {
    if (!EMAIL.test(value)) return { profile, error: "Please enter a valid email address." };
    next.email = value;
    next.nextStep = "consentContact";
    return { profile: next };
  }
  if (field === "consentContact") {
    next.nextStep = "consentPromo";
    return { profile: next };
  }
  if (field === "consentPromo") {
    next.nextStep = "income";
    return { profile: next };
  }
  if (field === "monthlyIncome") {
    const amount = parseMoney(value);
    if (amount == null) return { profile, error: "Please enter monthly income, or continue after a valid amount." };
    next.monthlyIncome = amount;
    next.nextStep = "expenses";
    return { profile: next };
  }
  if (field === "monthlyExpenses") {
    next.monthlyExpenses = value.toLowerCase() === "skip" ? null : parseMoney(value);
    next.nextStep = "hasLoans";
    return { profile: next };
  }
  if (field === "hasExistingLoans") {
    next.hasExistingLoans = value === "yes";
    next.nextStep = next.hasExistingLoans ? "lender" : "cardBank";
    if (next.hasExistingLoans && next.loans.length === 0) {
      next.loans = [{ lender: null, monthlyEmi: null, roiPercent: null, outstanding: null, remainingTenureMonths: null }];
    }
    return { profile: next };
  }
  if (field === "lender") {
    next.loans[0] = { ...(next.loans[0] ?? emptyLoan()), lender: value.toLowerCase() === "unknown" ? null : value };
    next.nextStep = "emi";
    return { profile: next };
  }
  if (field === "emi") {
    const amount = parseMoney(value);
    if (amount == null) return { profile, error: "Please enter the monthly EMI." };
    next.loans[0] = { ...(next.loans[0] ?? emptyLoan()), monthlyEmi: amount };
    next.nextStep = "roi";
    return { profile: next };
  }
  if (field === "roi") {
    next.loans[0] = { ...(next.loans[0] ?? emptyLoan()), roiPercent: value.toLowerCase() === "skip" ? null : parseMoney(value) };
    next.nextStep = "outstanding";
    return { profile: next };
  }
  if (field === "outstanding") {
    next.loans[0] = { ...(next.loans[0] ?? emptyLoan()), outstanding: value.toLowerCase() === "skip" ? null : parseMoney(value) };
    next.nextStep = "tenure";
    return { profile: next };
  }
  if (field === "tenure") {
    next.loans[0] = {
      ...(next.loans[0] ?? emptyLoan()),
      remainingTenureMonths: value.toLowerCase() === "skip" ? null : parseMoney(value),
    };
    next.nextStep = "cardBank";
    return { profile: next };
  }
  if (field === "cardBank") {
    if (value.toLowerCase() === "none" || value.toLowerCase() === "skip") {
      next.nextStep = "funding";
      return { profile: next };
    }
    next.cards = [{ issuingBank: value, monthlyEmi: null }];
    next.nextStep = "cardEmi";
    return { profile: next };
  }
  if (field === "cardEmi") {
    next.cards[0] = { issuingBank: next.cards[0]?.issuingBank ?? null, monthlyEmi: parseMoney(value) };
    next.nextStep = "funding";
    return { profile: next };
  }
  if (field === "additionalFunding") {
    next.additionalFunding = parseMoney(value) ?? 0;
    next.nextStep = "property";
    return { profile: next };
  }
  if (field === "hasProperty") {
    next.hasProperty = value === "yes";
    next.nextStep = "report";
    return { profile: next };
  }
  return { profile, error: "Please use the current question control." };
}

function emptyLoan() {
  return { lender: null, monthlyEmi: null, roiPercent: null, outstanding: null, remainingTenureMonths: null };
}

export function welcomeProfile(): QuickCompareProfile {
  return emptyQuickCompareProfile();
}
