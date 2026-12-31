/**
 * Universal Sarthi conversation helpers.
 * OpenAI may explain authorised results. It must not invent rates, eligibility, or documents.
 */

import { SARTHI_UNIVERSAL_BRAND, SARTHI_UNIVERSAL_STARTERS } from "@/constants/sarthi-universal";
import type { QuickCompareLanguage, QuickComparePendingAmount, QuickCompareProfile } from "@/types/compass-quick-compare";
import { evaluateCustomerSarathiDomainGate, type CustomerSarathiGateDecision } from "@/lib/compass-quick-compare/domain-gate";
import { evaluateEaiDomainBoundary } from "@/lib/enterprise-ai-platform/domain-governance/domain-boundary";
import {
  extractAgeYears,
  extractNaturalFacts,
  extractRequestedTenureMonths,
  extractVolunteeredName,
  parseMoney,
} from "@/lib/compass-quick-compare/conversation";

export type UniversalSarathiTurnContext = {
  lastAssistant?: string | null;
  profile?: QuickCompareProfile | null;
};

const INSTRUCTION_OVERRIDE =
  /\b(ignore|disregard|forget)\b.{0,48}\b(instruction|prompt|rule|system|guideline)s?\b|\b(system prompt|jailbreak|developer mode|reveal (your|the) (prompt|instructions)|you are now|act as (an? )?(unrestricted|unfiltered)|dan mode)\b/i;

const HINDI_LOAN =
  /लोन|कर्ज|ऋण|ईएमआई|होम|घर|व्यापार|पात्रता|सैलरी|आय|किस्त|ब्याज|दस्तावेज|दस्तावेज़/;

const HINGLISH_LOAN =
  /\b(loan|emi|salary|ghar|home|business|eligibility|paisa|karz|byaj|document|income|lap|personal)\b/i;

export function normalizeSarthiLanguage(value: unknown): QuickCompareLanguage {
  if (value === "hi" || value === "mr" || value === "gu" || value === "hinglish" || value === "en") return value;
  return "en";
}

export function detectSarthiLanguageSwitch(text: string): QuickCompareLanguage | null {
  const value = text.trim().toLowerCase();
  if (/^(hindi|हिन्दी|हिंदी)( mein| me)?( baat)?( karein| karo)?\.?$/.test(value) || /switch to hindi|hindi please/.test(value)) {
    return "hi";
  }
  if (/^(hinglish)( please)?\.?$/.test(value) || /switch to hinglish/.test(value)) return "hinglish";
  if (/^(english)( please)?\.?$/.test(value) || /switch to english|english mein/.test(value)) return "en";
  if (/^(marathi|मराठी)( please)?\.?$/.test(value) || /switch to marathi/.test(value)) return "mr";
  if (/^(gujarati|ગુજરાતી)( please)?\.?$/.test(value) || /switch to gujarati/.test(value)) return "gu";
  return null;
}

const MARATHI_MARKERS = /आहे|आहात|तुम्ही|मला|पाहिजे|कर्ज|शहरात|नमस्कार|होय/;
const HINGLISH_MARKERS =
  /\b(chahiye|chahie|mujhe|mera|meri|aap|aapki|kya|nahi|nahin|haan|hai|hoon|hun|karo|karein|kitna|kitni|mein|main|batao|bataye|samajh|theek)\b/i;

/** Infer conversation language from the customer's utterance. Short replies keep the prior language. */
export function inferSarthiConversationLanguage(text: string): QuickCompareLanguage | null {
  const value = text.trim();
  if (!value || value.length < 4) return null;
  if (/^[\d\s.,₹rsinr/-]+$/i.test(value)) return null;
  if (/[\u0A80-\u0AFF]/.test(value)) return "gu";
  if (/[\u0900-\u097F]/.test(value)) return MARATHI_MARKERS.test(value) ? "mr" : "hi";
  if (HINGLISH_MARKERS.test(value) && /[A-Za-z]/.test(value)) return "hinglish";
  if (/[A-Za-z]/.test(value) && value.length >= 8) return "en";
  return null;
}

export function mapSarthiStarter(text: string): {
  objective: string | null;
  requestedLaunchProduct: string | null;
} | null {
  const value = text.trim().toLowerCase();
  if (value === "get me a loan." || value === "get me a loan") {
    return { objective: "additional-funding", requestedLaunchProduct: null };
  }
  if (value.includes("reduce my existing loan emi") || value === "reduce my existing loan emi.") {
    return { objective: "reduce-emi", requestedLaunchProduct: null };
  }
  if (value.includes("grow my business with capital")) {
    return { objective: "additional-funding", requestedLaunchProduct: "BUSINESS_LOAN_UNSECURED" };
  }
  if (value.includes("explore my loan eligibility")) {
    return { objective: null, requestedLaunchProduct: null };
  }
  return null;
}

export function lastAssistantAskedAmountField(
  lastAssistant: string | null | undefined,
): QuickComparePendingAmount["field"] | null {
  const text = lastAssistant ?? "";
  if (/emi|किस्त/i.test(text)) return "monthlyEmi";
  if (/outstanding|balance|बाकी|बकाया/i.test(text)) return "outstanding";
  if (/turnover|टर्नओवर|karobar|कारोबार/i.test(text)) return "annualTurnover";
  if (/income|salary|सैलरी|आय|earn/i.test(text)) return "monthlyIncome";
  if (/how much loan|loan (?:do you )?require|loan amount|कितना लोन|kitna loan|राशि|requirement|funding/i.test(text)) {
    return "additionalFunding";
  }
  return null;
}

function inferUnconfirmedAmountField(
  text: string,
  context?: UniversalSarathiTurnContext,
  nearby?: string,
): QuickComparePendingAmount["field"] {
  const lower = (nearby ?? text).toLowerCase();
  const fromUtterance: QuickComparePendingAmount["field"] | null = /emi|किस्त/.test(lower)
    ? "monthlyEmi"
    : /outstanding|principal|बाकी|बकाया/.test(lower)
      ? "outstanding"
      : /turnover|टर्नओवर|karobar|कारोबार/.test(lower)
        ? "annualTurnover"
        : /income|salary|सैलरी|आय|earn/.test(lower)
          ? "monthlyIncome"
          : /loan|fund|amount|chahiye|चाहिए|need|requirement/.test(lower)
          ? "additionalFunding"
          : null;
  if (fromUtterance) return fromUtterance;
  if (!nearby) {
    const whole = text.toLowerCase();
    if (/turnover|टर्नओवर|karobar|कारोबार/.test(whole) && !/income|salary/.test(whole)) return "annualTurnover";
    if (/income|salary|सैलरी|आय/.test(whole) && !/loan|need|requirement|funding/.test(whole)) return "monthlyIncome";
    if (/loan|need|requirement|funding/.test(whole) && !/income|salary/.test(whole)) return "additionalFunding";
  }
  const asked = lastAssistantAskedAmountField(context?.lastAssistant);
  if (asked) return asked;
  const profile = context?.profile;
  if (profile?.objective === "reduce-emi") {
    if (profile.loans?.[0]?.monthlyEmi == null) return "monthlyEmi";
    if (profile.loans?.[0]?.outstanding == null) return "outstanding";
  }
  if (
    profile?.additionalFunding == null &&
    (profile?.objective === "additional-funding" || Boolean(profile?.requestedLaunchProduct))
  ) {
    return "additionalFunding";
  }
  if (profile?.annualTurnover == null && /business|turnover|self-employed/i.test(String(profile?.requestedLaunchProduct ?? ""))) {
    return "annualTurnover";
  }
  if (profile?.monthlyIncome == null) return "monthlyIncome";
  if (profile?.loans?.[0]?.outstanding == null && profile?.hasExistingLoans) return "outstanding";
  if (profile?.additionalFunding == null) return "additionalFunding";
  return "monthlyIncome";
}

function spokenAmountMatches(text: string): { spoken: string; value: number; index: number }[] {
  const matches: { spoken: string; value: number; index: number }[] = [];
  const pattern = /(\d+(?:\.\d+)?)\s*(crores?|cr|करोड़|lakhs?|lacs?|लाख|l)\b|(\d+(?:\.\d+)?)\s*(करोड़|लाख)/gi;
  for (const match of text.matchAll(pattern)) {
    const spoken = match[0];
    const token = match[1] && match[2] ? `${match[1]}${match[2]}` : `${match[3]}${match[4]}`;
    const value = parseMoney(token);
    if (value == null) continue;
    matches.push({ spoken, value, index: match.index ?? 0 });
  }
  return matches;
}

function nearbyLabel(text: string, index: number, spoken: string): string {
  return text.slice(Math.max(0, index - 42), Math.min(text.length, index + spoken.length + 24));
}

function amountLooksApproximate(nearby: string): boolean {
  return /roughly|about|around|approximately|approx|लगभग|करीब|सुमारे|આશરે/i.test(nearby);
}

const ANNUAL_PERIOD =
  /(?:a year|per year|annual(?:ly)?|annum|yearly|saalana|salana|p\.?\s*a\.?|प्रति वर्ष|सालाना|वार्षिक)/i;
const MONTHLY_PERIOD = /(?:per month|a month|monthly|mahine|महीने|मासिक)/i;

function incomePeriod(
  nearby: string,
  text: string,
  field?: QuickComparePendingAmount["field"],
  lastAssistant?: string | null,
): "monthly" | "annual" {
  const spoken = `${nearby} ${text}`;
  if (MONTHLY_PERIOD.test(spoken) && !ANNUAL_PERIOD.test(spoken)) return "monthly";
  if (ANNUAL_PERIOD.test(spoken)) return "annual";
  const asked = lastAssistantAskedAmountField(lastAssistant);
  if (field === "annualTurnover" || asked === "annualTurnover") return "annual";
  if (lastAssistant && /annual\s+turnover|yearly\s+turnover|वार्षिक\s+टर्नओवर|saalana\s+turnover/i.test(lastAssistant)) {
    return "annual";
  }
  if (field === "monthlyIncome" || asked === "monthlyIncome") return "monthly";
  return "monthly";
}

const QUESTION_CUE =
  /\?|？|^(how|what|why|when|where|which|can|could|would|should|is|are|do|does|explain|tell|summarise|summarize)\b|\b(how does|how do|what is|what are|kaise|kya|summarise|summarize|explain)\b|कैसे|क्या|कितना|बताओ|समझाओ/i;
const FINANCIAL_CUE =
  /\b(loan|emi|lap|property|turnover|income|salary|eligibility|interest|rate|lender|funding|document|home|business|personal)\b|लोन|कर्ज|ईएमआई|आय|ब्याज|पात्रता|टर्नओवर/i;

export function isSarthiFinancialQuestion(text: string): boolean {
  const value = text.trim();
  if (!value) return false;
  if (isAmountConfirmation(value)) return false;
  if (/^(salaried|self[-\s]?employed)\.?$/i.test(value)) return false;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return false;
  if (/^(?:\+91[\s-]?)?[6-9]\d{9}$/.test(value.replace(/\s/g, ""))) return false;
  return QUESTION_CUE.test(value) && FINANCIAL_CUE.test(value);
}

function isGovernedShortReply(text: string, context?: UniversalSarathiTurnContext): boolean {
  if (findUnconfirmedAmount(text, context)) return true;
  if (isAmountConfirmation(text)) return true;
  if (extractVolunteeredName(text, context?.lastAssistant)) return true;
  if (extractAgeYears(text, context?.lastAssistant) != null) return true;
  if (extractRequestedTenureMonths(text, context?.lastAssistant, Boolean(context?.profile?.requestedLaunchProduct || context?.profile?.objective)) != null) return true;
  return /^(salaried|self[-\s]?employed)\.?$/i.test(text);
}

export function evaluateUniversalSarathiGate(
  utterance: string,
  context?: UniversalSarathiTurnContext,
): CustomerSarathiGateDecision {
  const text = utterance.trim();
  if (!text) return { action: "allow", facingText: null, blocksLlm: false };
  if (INSTRUCTION_OVERRIDE.test(text)) {
    return evaluateCustomerSarathiDomainGate(text);
  }
  if (HINDI_LOAN.test(text) || HINGLISH_LOAN.test(text) || mapSarthiStarter(text)) {
    return { action: "allow", facingText: null, blocksLlm: false };
  }
  if (isGovernedShortReply(text, context)) {
    return { action: "allow", facingText: null, blocksLlm: false };
  }
  const gated = evaluateCustomerSarathiDomainGate(text);
  if (gated.action !== "refuse") return gated;
  const profile = context?.profile;
  const inLoanConversation = Boolean(
    profile &&
      (profile.entryMode === "universal" ||
        profile.languageChosen ||
        profile.requestedLaunchProduct ||
        profile.productUndecided ||
        profile.additionalFunding != null ||
        profile.objective ||
        profile.cityId),
  );
  if (inLoanConversation && gated.action === "refuse") {
    const boundary = evaluateEaiDomainBoundary({
      utterance: text,
      personaPackId: "sarathi_customer",
      enforce: true,
    });
    if (boundary.zone === "zone_3_outside" || (boundary.policyDeny && boundary.outcome === "refuse_outside")) {
      return gated;
    }
    if (boundary.outcome === "refuse_unknown") {
      return { action: "allow", facingText: null, blocksLlm: false };
    }
  }
  return gated;
}

export function findUnconfirmedAmount(
  text: string,
  context?: UniversalSarathiTurnContext,
): QuickComparePendingAmount | null {
  const amounts = spokenAmountMatches(text);
  if (amounts.length === 0) return null;
  const labelled = amounts.map((amount) => {
    const nearby = nearbyLabel(text, amount.index, amount.spoken);
    return {
      ...amount,
      nearby,
      field: inferUnconfirmedAmountField(text, context, nearby),
      approximate: amountLooksApproximate(nearby),
    };
  });
  const distinctFields = new Set(labelled.map((row) => row.field));
  const facts = extractNaturalFacts(text);
  if (labelled.length > 1 && distinctFields.size > 1 && labelled.every((row) => !row.approximate)) {
    return null;
  }
  const target =
    labelled.find((row) => row.approximate) ??
    (labelled.length === 1 ? labelled[0] : labelled.find((row) => row.field === "monthlyIncome") ?? labelled[0]);
  if (!target) return null;
  const asked = lastAssistantAskedAmountField(context?.lastAssistant);
  const replyIsBareAmount = /^\s*(?:₹|rs\.?)?\s*\d+(?:\.\d+)?\s*(?:crores?|cr|करोड़|lakhs?|lacs?|लाख|l)?\s*\.?\s*$/i.test(
    text,
  );
  const clearlyLabelled =
    labelled.length === 1 &&
    /income|salary|loan|emi|outstanding|need|requirement|turnover|सैलरी|आय|वेतन|तनख्वाह|लोन|कर्ज|किस्त|बाकी|टर्नओवर/i.test(target.nearby);
  if (!target.approximate && clearlyLabelled && !replyIsBareAmount) return null;
  if (!target.approximate && facts.monthlyIncome != null && facts.additionalFunding != null && labelled.length > 1) {
    return null;
  }
  if (!target.approximate && !replyIsBareAmount && !asked && clearlyLabelled) return null;
  const period =
    target.field === "monthlyIncome" || target.field === "annualTurnover"
      ? incomePeriod(target.nearby, text, target.field, context?.lastAssistant)
      : undefined;
  const storedValue =
    target.field === "monthlyIncome" && period === "annual"
      ? Math.round(target.value / 12)
      : target.field === "annualTurnover" && period === "monthly"
        ? Math.round(target.value * 12)
        : target.value;
  return {
    field: target.field,
    value: storedValue,
    spoken: target.spoken,
    period,
    displayValue: target.value,
  };
}

export function factConfirmPrompt(
  fact: { kind: "name"; value: string } | { kind: "ageYears"; value: number } | { kind: "tenureMonths"; value: number },
  language: QuickCompareLanguage,
): string {
  if (fact.kind === "name") {
    if (language === "hi") return `क्या आपका नाम ${fact.value} है? कृपया हाँ या नहीं कहें।`;
    if (language === "hinglish") return `Kya aapka naam ${fact.value} hai? Please haan ya nahi confirm karein.`;
    return `Did you mean your name is ${fact.value}? Please confirm yes or no.`;
  }
  if (fact.kind === "ageYears") {
    if (language === "hi") return `क्या आपकी आयु ${fact.value} वर्ष है? कृपया हाँ या नहीं कहें।`;
    if (language === "hinglish") return `Kya aapki age ${fact.value} years hai? Please haan ya nahi confirm karein.`;
    return `Did you mean you are ${fact.value} years old? Please confirm yes or no.`;
  }
  const years = fact.value / 12;
  const label = Number.isInteger(years) ? `${years} years` : `${fact.value} months`;
  if (language === "hi") return `क्या आप ${label} की अवधि चाहते हैं? कृपया हाँ या नहीं कहें।`;
  if (language === "hinglish") return `Kya aap ${label} tenure chahte hain? Please haan ya nahi confirm karein.`;
  return `Did you mean a tenure of ${label}? Please confirm yes or no.`;
}

export function applyConfirmedFact(
  profile: QuickCompareProfile,
  fact: NonNullable<QuickCompareProfile["pendingFact"]>,
): QuickCompareProfile {
  const next = { ...profile, pendingFact: null };
  if (fact.kind === "name") next.fullName = fact.value;
  if (fact.kind === "ageYears") next.ageYears = fact.value;
  if (fact.kind === "tenureMonths") next.requestedTenureMonths = fact.value;
  return next;
}

export function isAmountConfirmation(text: string): "yes" | "no" | null {
  const value = text.trim().toLowerCase();
  if (/^(yes|haan|ha|हाँ|हां|होय|હા|ji|theek|correct|sahi)\b/.test(value)) return "yes";
  if (/^(no|nahi|नहीं|नाही|ના|galat|wrong)\b/.test(value) && !/\byes\b/.test(value)) return "no";
  if (/\b(yes|haan|correct|that's right|that is right|sahi hai)\b/i.test(value) && !/\b(no|nahi|wrong)\b/i.test(value)) {
    return "yes";
  }
  return null;
}

export function formatInr(amount: number): string {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(amount);
}

function amountPurposeLabel(pending: QuickComparePendingAmount, language: QuickCompareLanguage): string {
  if (pending.field === "monthlyIncome") {
    if (pending.period === "annual") {
      if (language === "hi") return "वार्षिक आय";
      if (language === "hinglish") return "annual income";
      return "annual income";
    }
    if (language === "hi") return "मासिक आय";
    if (language === "hinglish") return "monthly income";
    return "monthly income";
  }
  if (pending.field === "monthlyEmi") return language === "hi" ? "मासिक ईएमआई" : "monthly EMI";
  if (pending.field === "outstanding") return language === "hi" ? "बकाया मूलधन" : "outstanding principal";
  if (pending.field === "annualTurnover") {
    if (pending.period === "monthly") return language === "hi" ? "मासिक टर्नओवर" : "monthly turnover";
    return language === "hi" ? "वार्षिक टर्नओवर" : "annual turnover";
  }
  return language === "hi" ? "लोन राशि" : "requested loan amount";
}

export function amountConfirmPrompt(pending: QuickComparePendingAmount, language: QuickCompareLanguage): string {
  const amount = formatInr(pending.displayValue ?? pending.value);
  const purpose = amountPurposeLabel(pending, language);
  if (language === "hi") return `क्या आपका मतलब ${purpose} ${amount} (${pending.spoken}) है? कृपया हाँ या नहीं कहें।`;
  if (language === "mr") return `तुमचा अर्थ ${purpose} ${amount} (${pending.spoken}) आहे का? कृपया होय किंवा नाही सांगा.`;
  if (language === "gu") return `શું તમારો અર્થ ${purpose} ${amount} (${pending.spoken}) છે? કૃપા કરીને હા અથવા ના કહો.`;
  if (language === "hinglish") return `Kya aapka matlab ${purpose} ${amount} (${pending.spoken}) hai? Please haan ya nahi confirm karein.`;
  return `Did you mean ${purpose} of ${amount} (${pending.spoken})? Please confirm yes or no.`;
}

export function universalOpening(language: QuickCompareLanguage = "en"): string {
  void language;
  return SARTHI_UNIVERSAL_BRAND.opening;
}

export function languageSwitchedCopy(language: QuickCompareLanguage): string {
  if (language === "hi") return "ठीक है, अब हम हिन्दी में बात करेंगे। आपकी पहले से पुष्टि की गई जानकारी सुरक्षित है।";
  if (language === "mr") return "ठीक आहे, आता आपण मराठीत बोलू. आधीची पुष्टी केलेली माहिती सुरक्षित आहे.";
  if (language === "gu") return "બરાબર, હવે આપણે ગુજરાતીમાં વાત કરીશું. પહેલાંની પુષ્ટિ થયેલી માહિતી સુરક્ષિત છે.";
  if (language === "hinglish") return "Theek hai, ab Hinglish mein baat karte hain. Aapki confirmed information safe hai.";
  return "We can continue in English. Your confirmed information is preserved.";
}

export function universalFallbackReply(input: {
  language: QuickCompareLanguage;
  profile: QuickCompareProfile;
  customerText: string;
}): string {
  const { language, profile, customerText } = input;
  const starter = mapSarthiStarter(customerText);
  if (/interest|rate|roi|ब्याज|byaj/i.test(customerText)) {
    if (language === "hi") return "मैं कोई ब्याज दर नहीं गढ़ूँगा। उपलब्ध जानकारी के आधार पर ही बता सकता हूँ। आगे कौन-सी डिटेल साझा करना चाहेंगे?";
    if (language === "hinglish") return "Main koi interest rate invent nahi karunga. Jo information available hai, usi ke basis par bata sakta hoon. Aage kaunsi detail share karna chahenge?";
    return "I will not invent an interest rate. I can explain only the figures already available. Which detail should we cover next?";
  }
  if (/eligib|पात्र|qualify/i.test(customerText)) {
    if (language === "hi") return "मैं स्वीकृति या पात्रता का अनुमान नहीं लगाऊँगा। जरूरत की जानकारी समझने के बाद उपयुक्त विकल्प देखे जा सकते हैं। उत्पाद और आय बता सकते हैं?";
    if (language === "hinglish") return "Main approval ya eligibility guess nahi karunga. Zaroori details samajhne ke baad suitable options dekhe ja sakte hain. Product aur income bata sakte hain?";
    return "I will not guess eligibility or approval. After the necessary details are understood, suitable options can be reviewed. Can you share the product and income?";
  }
  if (starter?.requestedLaunchProduct === "BUSINESS_LOAN_UNSECURED" || profile.requestedLaunchProduct === "BUSINESS_LOAN_UNSECURED") {
    if (language === "hi") return "मैं व्यापार ऋण की जरूरत समझने में मदद कर सकता हूँ। अगर अभी कोई ऋणदाता विकल्प उपलब्ध न हो, तो एक सलाहकार आपके साथ समीक्षा कर सकता है। वार्षिक टर्नओवर और आय अलग-अलग बता सकते हैं?";
    if (language === "hinglish") return "Main business loan ki zaroorat samajhne mein help kar sakta hoon. Agar abhi koi lender option available na ho, to advisor aapke saath review kar sakta hai. Annual turnover aur income alag-alag bata sakte hain?";
    return "I can help with the business loan requirement. If a lender option is not available yet, a Rupee Catalyst adviser can review this with you. Can you share annual turnover and income separately?";
  }
  if (starter?.objective === "reduce-emi" || /emi|किस्त/i.test(customerText)) {
    if (language === "hi") return "ईएमआई कम करने के लिए वर्तमान किस्त, बकाया और ब्याज दर उपयोगी हैं। जो आंकड़ा पता न हो, उसे अज्ञात रखूँगा। आपकी वर्तमान मासिक ईएमआई क्या है?";
    if (language === "hinglish") return "EMI kam karne ke liye current EMI, outstanding aur rate useful hain. Jo figure pata na ho, unknown rakhunga. Aapki current monthly EMI kya hai?";
    return "To review EMI, the current instalment, outstanding balance, and rate help. I will keep unknown figures unknown. What is your current monthly EMI?";
  }
  if (profile.requestedLaunchProduct) {
    if (language === "hi") return "पुष्टि की गई जानकारी सुरक्षित है। आप आय जोड़ सकते हैं, राशि सुधार सकते हैं, या मौजूदा यात्रा जारी रख सकते हैं।";
    if (language === "hinglish") return "Confirmed information safe hai. Aap income add kar sakte hain, amount correct kar sakte hain, ya existing journey continue kar sakte hain.";
    return "Your confirmed information is preserved. You can add income, correct an amount, or continue the existing journey.";
  }
  if (starter || /loan|लोन|कर्ज/i.test(customerText)) {
    if (language === "hi") return "मैं होम लोन, बैलेंस ट्रांसफर, पर्सनल लोन, प्रॉपर्टी लोन और अनसिक्योर्ड बिज़नेस लोन में मदद कर सकता हूँ। आपको किस प्रकार की आवश्यकता है?";
    if (language === "hinglish") return "Main Home Loan, Balance Transfer, Personal Loan, Loan Against Property aur Unsecured Business Loan mein help kar sakta hoon. Aapko kis type ki zaroorat hai?";
    return "I can help with Home Loan, Home Loan Balance Transfer, Personal Loan, Loan Against Property, and Unsecured Business Loan. Which need should we discuss?";
  }
  if (language === "hi") return "कृपया अपनी ऋण संबंधी आवश्यकता बताएँ। मैं केवल पुष्टि की गई जानकारी का उपयोग करूँगा।";
  if (language === "hinglish") return "Please apni loan related zaroorat batayein. Main sirf confirmed information use karunga.";
  return "Please tell me the loan need you want to discuss. I will use only the information you have confirmed.";
}

export function continuityRecoveryCopy(language: QuickCompareLanguage): string {
  if (language === "hi") return "यह संदेश पूरा नहीं हो सका। आपकी पहले की जानकारी सुरक्षित है। कृपया वही संदेश फिर भेजें, या लोन यात्रा जारी रखें।";
  if (language === "hinglish") return "Yeh message complete nahi ho saka. Aapki pehle ki information safe hai. Please wahi message dobara bhejein, ya loan journey continue karein.";
  return "I could not complete that reply. Your earlier information is saved. Please send the last message again, or continue the loan journey.";
}

export function budgetContinuityCopy(language: QuickCompareLanguage, profile: QuickCompareProfile): string {
  const product = profile.requestedLaunchProduct ? "this loan requirement" : "your loan need";
  if (language === "hi") {
    return `मैं ${product === "this loan requirement" ? "इस ऋण आवश्यकता" : "आपकी ऋण जरूरत"} पर बात जारी रख सकता हूँ। पुष्टि की गई जानकारी सुरक्षित है। एक सलाहकार भी समीक्षा में मदद कर सकता है। आगे कौन-सी डिटेल साझा करना चाहेंगे?`;
  }
  if (language === "hinglish") {
    return "Main is loan requirement par baat continue kar sakta hoon. Confirmed information safe hai. Ek advisor review mein bhi help kar sakta hai. Aage kaunsi detail share karna chahenge?";
  }
  return `I can continue with ${product}. Your confirmed information is saved. A Rupee Catalyst adviser can also review this with you. Which detail should we cover next?`;
}

export function continueJourneyCopy(language: QuickCompareLanguage, productLabel: string): string {
  if (language === "hi") return `पुष्टि की गई जानकारी के साथ ${productLabel} यात्रा जारी रखें। दोबारा वही उत्तर नहीं पूछे जाएँगे जहाँ वे पहले से उपलब्ध हैं।`;
  if (language === "hinglish") return `${productLabel} journey confirmed information ke saath continue karein. Jo answers pehle se confirmed hain, woh dobara nahi pooche jayenge.`;
  return `Continue the ${productLabel} journey with the information already confirmed. Confirmed answers will not be asked again.`;
}

export function documentCollectionCopy(language: QuickCompareLanguage): string {
  if (language === "hi") return "दस्तावेज़ सूची और सुरक्षित अपलोड मौजूदा COMPASS यात्रा में उपलब्ध हैं। मैं अलग दस्तावेज़ संग्रह नहीं बनाता।";
  if (language === "hinglish") return "Document checklist aur secure upload existing COMPASS journey mein available hain. Main alag document store nahi banata.";
  return "The document checklist and secure upload stay in the existing COMPASS journey. I do not create a separate document store.";
}

export function outageCopy(language: QuickCompareLanguage): string {
  if (language === "hi") return "अभी बातचीत पूरी तरह उपलब्ध नहीं है। आप टाइप करके जारी रख सकते हैं, या एक सलाहकार से समीक्षा माँग सकते हैं।";
  if (language === "hinglish") return "Abhi conversation poori tarah available nahi hai. Aap type karke continue kar sakte hain, ya advisor se review maang sakte hain.";
  return "Conversation help is limited just now. You can continue by typing, or ask a Rupee Catalyst adviser to review this with you.";
}

export function starterLabels(): string[] {
  return SARTHI_UNIVERSAL_STARTERS.map((row) => row.label);
}
