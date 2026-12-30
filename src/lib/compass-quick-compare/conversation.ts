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
  const crore = cleaned.match(/^(\d+(?:\.\d+)?)(crores?|cr|करोड़)$/);
  if (crore) return Math.round(Number(crore[1]) * 10000000);
  const lakh = cleaned.match(/^(\d+(?:\.\d+)?)(lakhs?|lacs?|l|लाख)$/);
  if (lakh) return Math.round(Number(lakh[1]) * 100000);
  const numeric = Number(cleaned);
  return Number.isFinite(numeric) && numeric >= 0 ? numeric : null;
}

function parseSpokenAmountToken(text: string): number | null {
  const spoken =
    text.match(/(\d+(?:\.\d+)?)\s*(crores?|cr|करोड़|lakhs?|lacs?|लाख|l)\b/i) ??
    text.match(/(\d+(?:\.\d+)?)\s*(करोड़|लाख)/);
  if (spoken) return parseMoney(`${spoken[1]}${spoken[2]}`);
  const numeric = text.match(/(\d[\d,]*(?:\.\d+)?)/);
  return numeric ? parseMoney(numeric[1]) : null;
}

function incomeLooksAnnual(text: string): boolean {
  return /(?:income|salary|earn(?:ing)?|सैलरी|वेतन|आय).{0,48}(?:a year|per year|annual(?:ly)?|annum|yearly|p\.?\s*a\.?|प्रति वर्ष|सालाना)|(?:a year|per year|annual(?:ly)?|annum|yearly|प्रति वर्ष|सालाना).{0,24}(?:income|salary|earn)/i.test(
    text,
  );
}

export function extractNaturalFacts(text: string): Partial<QuickCompareProfile> {
  const next: Partial<QuickCompareProfile> = {};
  const income = text.match(/(?:income|salary|earn(?:ing)?|सैलरी|वेतन|आय)\D{0,28}([₹\d,.\s]+(?:crores?|cr|करोड़|lakhs?|lacs?|l|लाख)?)/i);
  const emi = text.match(/(?:emi|किस्त)\D{0,16}([₹\d,.\s]+(?:crores?|cr|करोड़|lakhs?|lacs?|l|लाख)?)/i);
  const funding = text.match(
    /(?:loan(?:\s+amount)?|need|chahiye|चाहिए|requirement|funding|against\s+property)\D{0,28}([₹\d,.\s]+(?:crores?|cr|करोड़|lakhs?|lacs?|l|लाख)?)/i,
  );
  const fundingBeforeProduct = text.match(
    /([₹\d,.\s]*\d+(?:\.\d+)?\s*(?:crores?|cr|करोड़|lakhs?|lacs?|लाख))\s*(?:ka|ki|ke|का|की|के)?\s*(?:home\s+|होम\s+|personal\s+|business\s+)?(?:loan|लोन|कर्ज)/i,
  );
  const outstanding = text.match(
    /(?:outstanding(?:\s+principal)?|principal\s+outstanding|balance\s+outstanding|बाकी|बकाया)\D{0,20}([₹\d,.\s]+(?:crores?|cr|करोड़|lakhs?|lacs?|l|लाख)?)/i,
  );
  const topUp = text.match(/(?:top[-\s]?up|additional\s+(?:funding|amount))\D{0,20}([₹\d,.\s]+(?:crores?|cr|करोड़|lakhs?|lacs?|l|लाख)?)/i);
  const roi = text.match(/(\d+(?:\.\d+)?)\s*%/);
  const incomeValue = income ? parseSpokenAmountToken(income[1]) : null;
  const fundingValue =
    (funding ? parseSpokenAmountToken(funding[1]) : null) ??
    (fundingBeforeProduct ? parseSpokenAmountToken(fundingBeforeProduct[1]) : null);
  const outstandingValue = outstanding ? parseSpokenAmountToken(outstanding[1]) : null;
  const topUpValue = topUp ? parseSpokenAmountToken(topUp[1]) : null;
  if (incomeValue != null) {
    next.monthlyIncome = incomeLooksAnnual(text) ? Math.round(incomeValue / 12) : incomeValue;
  }
  if (fundingValue != null) next.additionalFunding = fundingValue;
  else if (topUpValue != null && outstandingValue != null) next.additionalFunding = outstandingValue + topUpValue;
  if (/self[-\s]?employed|business\s*owner|I (?:run|own|have) a business/i.test(text)) {
    next.employmentType = "self-employed";
  }
  if (/salaried|salary/i.test(text) && !next.employmentType) next.employmentType = "salaried";
  if (/home\s*loan\s*balance\s*transfer|balance\s*transfer|होम लोन बैलेंस/i.test(text)) {
    next.requestedLaunchProduct = "HOME_LOAN_BT";
  } else if (/loan\s*against\s*property|\blap\b|लोन अगेंस्ट प्रॉपर्टी/i.test(text)) {
    next.requestedLaunchProduct = "LAP";
  } else if (/personal\s*loan|पर्सनल लोन|वैयक्तिक कर्ज|પર્સનલ લોન/i.test(text)) {
    next.requestedLaunchProduct = "PERSONAL_LOAN";
  } else if (/business\s*loan|unsecured(?:\s+business)?\s*loan|बिजनेस लोन|व्यवसाय कर्ज|બિઝનેસ લોન/i.test(text)) {
    next.requestedLaunchProduct = "BUSINESS_LOAN_UNSECURED";
  } else if (/education\s*loan|student\s*loan|शिक्षा ऋण/i.test(text)) {
    next.requestedLaunchProduct = "EDUCATION_LOAN";
  } else if (/working\s*capital/i.test(text)) {
    next.requestedLaunchProduct = "WORKING_CAPITAL_SECURED";
  } else if (/home\s*loan|होम लोन|गृहकर्ज|હોમ લોન|buy(?:ing)?\s+(?:a\s+)?(?:home|house|flat)/i.test(text)) {
    next.requestedLaunchProduct = "HOME_LOAN";
  }
  const emiValue = emi ? parseSpokenAmountToken(emi[1]) : null;
  const roiValue = roi ? Number(roi[1]) : null;
  const remainingTenureMonths = extractRequestedTenureMonths(text, null, /balance\s*transfer|existing\s+loan|outstanding/i.test(text));
  const lenderMatch = text.match(
    /(?:existing|current)\s+lender(?:\s+is)?\s+([A-Za-z][A-Za-z0-9 .&-]{1,40})/i,
  );
  if (
    emiValue != null ||
    outstandingValue != null ||
    remainingTenureMonths != null ||
    Boolean(lenderMatch?.[1]) ||
    (roiValue != null && Number.isFinite(roiValue) && /emi|outstanding|balance\s*transfer|existing\s+loan|interest\s+rate/i.test(text))
  ) {
    next.loans = [
      {
        lender: lenderMatch?.[1]?.trim() ?? null,
        monthlyEmi: emiValue,
        roiPercent: roiValue != null && Number.isFinite(roiValue) ? roiValue : null,
        outstanding: outstandingValue,
        remainingTenureMonths,
      },
    ];
    next.hasExistingLoans = true;
  }
  return next;
}

const NAME_STOP =
  /\b(loan|emi|salary|home|personal|business|lakh|crore|yes|no|hindi|hinglish|english|salaried|employed)\b/i;

export function extractVolunteeredName(text: string, lastAssistant?: string | null): string | null {
  const introduced = text.match(
    /(?:my name is|this is|mera naam|मेरा नाम)\s+([A-Za-z\u0900-\u097F][A-Za-z\u0900-\u097F\s.]{1,58})/i,
  );
  let raw = introduced?.[1]?.trim() ?? "";
  const askedName = Boolean(lastAssistant && /name|नाम|naam/i.test(lastAssistant));
  if (!raw && askedName) {
    const introducedAs = text.match(/^(?:i am|i'm)\s+([A-Za-z\u0900-\u097F][A-Za-z\u0900-\u097F\s.]{1,58})$/i);
    raw = introducedAs?.[1]?.trim() ?? "";
  }
  if (
    !raw &&
    askedName &&
    /^[A-Za-z\u0900-\u097F][A-Za-z\u0900-\u097F\s.]{1,58}$/.test(text.trim())
  ) {
    raw = text.trim();
  }
  if (!raw || raw.length < 2 || NAME_STOP.test(raw) || /\d/.test(raw) || /^ask\b/i.test(raw)) return null;
  return raw.replace(/\s+/g, " ").slice(0, 60);
}

export function extractAgeYears(text: string, lastAssistant?: string | null): number | null {
  const explicit =
    text.match(/(?:age|aged|years?\s*old|उम्र|umar)\D{0,8}(\d{2})/i) ??
    text.match(/\b(?:i am|i'm|main)\s+(\d{2})\b/i);
  const contextual =
    lastAssistant && /age|उम्र|umar|how old|kitni umar/i.test(lastAssistant)
      ? text.match(/^\s*(\d{2})\s*(?:years?|साल)?\.?\s*$/i)
      : null;
  const years = Number((explicit ?? contextual)?.[1]);
  return Number.isInteger(years) && years >= 18 && years <= 75 ? years : null;
}

export function extractRequestedTenureMonths(
  text: string,
  lastAssistant?: string | null,
  loanContext = false,
): number | null {
  const asked = Boolean(
    loanContext || (lastAssistant && /tenure|tenor|अवधि|kitne saal|how many years|कितने साल/i.test(lastAssistant)),
  );
  const months = text.match(/(\d{1,3})\s*(?:months?|महीने|mahine)/i);
  if (months) {
    const value = Number(months[1]);
    return value >= 6 && value <= 360 ? value : null;
  }
  const years = text.match(/(\d{1,2})\s*(?:years?|yrs|साल|saal)/i);
  if (years && (asked || /tenure|tenor|अवधि/i.test(text))) {
    const value = Number(years[1]) * 12;
    return value >= 6 && value <= 360 ? value : null;
  }
  if (asked) {
    const bare = text.match(/^\s*(\d{1,3})\s*$/);
    if (bare) {
      const value = Number(bare[1]);
      if (value >= 6 && value <= 40) return value * 12;
      if (value >= 41 && value <= 360) return value;
    }
  }
  return null;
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

export function normalizeQuickCompareProfile(profile: QuickCompareProfile): QuickCompareProfile {
  const next = { ...profile, loans: [...profile.loans], cards: [...profile.cards] };
  if (next.entryMode === "universal") {
    return next;
  }
  if (next.nextStep === "consentPromo") {
    next.nextStep = next.mobile ? "cardBank" : next.fullName ? "income" : "name";
  }
  if (next.nextStep === "mobile" && next.fullName && next.monthlyIncome == null && !next.mobile) {
    next.nextStep = "income";
  }
  if (
    (next.nextStep === "email" || next.nextStep === "consentContact") &&
    next.monthlyIncome == null &&
    Boolean(next.mobile)
  ) {
    next.nextStep = "income";
  }
  return advanceKnownSteps(next);
}

function advanceKnownSteps(profile: QuickCompareProfile): QuickCompareProfile {
  const next = { ...profile, loans: [...profile.loans], cards: [...profile.cards] };
  for (let guard = 0; guard < 24; guard += 1) {
    const step = next.nextStep;
    if (step === "objective" && next.objective) {
      next.nextStep = "employment";
      continue;
    }
    if (step === "employment" && next.employmentType) {
      next.nextStep = "name";
      continue;
    }
    if (step === "name" && next.fullName) {
      next.nextStep = "income";
      continue;
    }
    if (step === "income" && next.monthlyIncome != null) {
      next.nextStep = "expenses";
      continue;
    }
    if (step === "hasLoans" && next.hasExistingLoans != null) {
      next.nextStep = next.hasExistingLoans ? "lender" : "mobile";
      if (next.hasExistingLoans && next.loans.length === 0) next.loans = [emptyLoan()];
      continue;
    }
    if (step === "emi" && next.loans[0]?.monthlyEmi != null) {
      next.nextStep = "roi";
      continue;
    }
    if (step === "roi" && next.loans[0]?.roiPercent != null) {
      next.nextStep = "outstanding";
      continue;
    }
    if (step === "outstanding" && next.loans[0]?.outstanding != null) {
      next.nextStep = "tenure";
      continue;
    }
    if (step === "tenure" && next.loans[0]?.remainingTenureMonths != null) {
      next.nextStep = "mobile";
      continue;
    }
    if (step === "mobile" && next.mobile) {
      next.nextStep = "consentContact";
      continue;
    }
    if (step === "cardBank" && next.cards[0]?.issuingBank) {
      next.nextStep = "cardEmi";
      continue;
    }
    if (step === "cardEmi" && next.cards[0]?.monthlyEmi != null) {
      next.nextStep = "funding";
      continue;
    }
    if (step === "funding" && next.additionalFunding != null) {
      next.nextStep = "property";
      continue;
    }
    if (step === "property" && next.hasProperty != null) {
      next.nextStep = "email";
      continue;
    }
    if (step === "email" && next.email) {
      next.nextStep = "report";
      continue;
    }
    break;
  }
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
      return { kind: "text", field: "fullName", label: "Your name", input: "text" };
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
      return "May I know your name?";
    case "mobile":
      return "So I can save this assessment for you, what is your mobile number?";
    case "email":
      return "Before I share your detailed report, what email address should I use?";
    case "consentContact":
      return "Please confirm that Rupee Catalyst may contact you about this enquiry.";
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
      return "I have prepared your personalised Loan Fitness Check from the facts available.";
    default:
      return "How else can I help with this Loan Fitness Check?";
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
    return { profile: advanceKnownSteps(next) };
  }
  if (field === "employmentType") {
    if (value !== "salaried" && value !== "self-employed") return { profile, error: "Please choose salaried or self-employed." };
    next.employmentType = value;
    next.nextStep = "name";
    return { profile: advanceKnownSteps(next) };
  }
  if (field === "fullName") {
    if (value.length < 2) return { profile, error: "Please enter your name." };
    next.fullName = value;
    next.nextStep = "income";
    return { profile: advanceKnownSteps(next) };
  }
  if (field === "mobile") {
    const digits = value.replace(/\D/g, "");
    if (digits.length < 10) return { profile, error: "Please enter a valid mobile number." };
    next.mobile = digits;
    next.nextStep = "consentContact";
    return { profile: advanceKnownSteps(next) };
  }
  if (field === "email") {
    if (!EMAIL.test(value)) return { profile, error: "Please enter a valid email address." };
    next.email = value;
    next.nextStep = "report";
    return { profile: advanceKnownSteps(next) };
  }
  if (field === "consentContact") {
    next.nextStep = "cardBank";
    return { profile: advanceKnownSteps(next) };
  }
  if (field === "consentPromo") {
    next.nextStep = "cardBank";
    return { profile: advanceKnownSteps(next) };
  }
  if (field === "monthlyIncome") {
    const amount = parseMoney(value);
    if (amount == null) return { profile, error: "Please enter monthly income, or continue after a valid amount." };
    next.monthlyIncome = amount;
    next.nextStep = "expenses";
    return { profile: advanceKnownSteps(next) };
  }
  if (field === "monthlyExpenses") {
    next.monthlyExpenses = value.toLowerCase() === "skip" ? null : parseMoney(value);
    next.nextStep = "hasLoans";
    return { profile: advanceKnownSteps(next) };
  }
  if (field === "hasExistingLoans") {
    next.hasExistingLoans = value === "yes";
    next.nextStep = next.hasExistingLoans ? "lender" : "mobile";
    if (next.hasExistingLoans && next.loans.length === 0) {
      next.loans = [{ lender: null, monthlyEmi: null, roiPercent: null, outstanding: null, remainingTenureMonths: null }];
    }
    return { profile: advanceKnownSteps(next) };
  }
  if (field === "lender") {
    next.loans[0] = { ...(next.loans[0] ?? emptyLoan()), lender: value.toLowerCase() === "unknown" ? null : value };
    next.nextStep = "emi";
    return { profile: advanceKnownSteps(next) };
  }
  if (field === "emi") {
    const amount = parseMoney(value);
    if (amount == null) return { profile, error: "Please enter the monthly EMI." };
    next.loans[0] = { ...(next.loans[0] ?? emptyLoan()), monthlyEmi: amount };
    next.nextStep = "roi";
    return { profile: advanceKnownSteps(next) };
  }
  if (field === "roi") {
    next.loans[0] = { ...(next.loans[0] ?? emptyLoan()), roiPercent: value.toLowerCase() === "skip" ? null : parseMoney(value) };
    next.nextStep = "outstanding";
    return { profile: advanceKnownSteps(next) };
  }
  if (field === "outstanding") {
    next.loans[0] = { ...(next.loans[0] ?? emptyLoan()), outstanding: value.toLowerCase() === "skip" ? null : parseMoney(value) };
    next.nextStep = "tenure";
    return { profile: advanceKnownSteps(next) };
  }
  if (field === "tenure") {
    next.loans[0] = {
      ...(next.loans[0] ?? emptyLoan()),
      remainingTenureMonths: value.toLowerCase() === "skip" ? null : parseMoney(value),
    };
    next.nextStep = "mobile";
    return { profile: advanceKnownSteps(next) };
  }
  if (field === "cardBank") {
    if (value.toLowerCase() === "none" || value.toLowerCase() === "skip") {
      next.nextStep = "funding";
      return { profile: advanceKnownSteps(next) };
    }
    next.cards = [{ issuingBank: value, monthlyEmi: null }];
    next.nextStep = "cardEmi";
    return { profile: advanceKnownSteps(next) };
  }
  if (field === "cardEmi") {
    next.cards[0] = { issuingBank: next.cards[0]?.issuingBank ?? null, monthlyEmi: parseMoney(value) };
    next.nextStep = "funding";
    return { profile: advanceKnownSteps(next) };
  }
  if (field === "additionalFunding") {
    next.additionalFunding = parseMoney(value) ?? 0;
    next.nextStep = "property";
    return { profile: advanceKnownSteps(next) };
  }
  if (field === "hasProperty") {
    next.hasProperty = value === "yes";
    next.nextStep = "email";
    return { profile: advanceKnownSteps(next) };
  }
  return { profile, error: "Please use the current question control." };
}

function emptyLoan() {
  return { lender: null, monthlyEmi: null, roiPercent: null, outstanding: null, remainingTenureMonths: null };
}

export function welcomeProfile(): QuickCompareProfile {
  return emptyQuickCompareProfile();
}

export function welcomeUniversalProfile(language: QuickCompareProfile["language"] = "en"): QuickCompareProfile {
  return {
    ...emptyQuickCompareProfile(),
    entryMode: "universal",
    language,
    languageChosen: false,
    nextStep: "employment",
  };
}
