/**
 * Application-level ask-once enforcement.
 * Prompt instructions alone are not sufficient.
 * Knowing employment type does not imply salary has been captured.
 */

import type { QuickCompareLanguage, QuickCompareProfile } from "@/types/compass-quick-compare";

function languageOf(profile: QuickCompareProfile): QuickCompareLanguage {
  return profile.language === "hi" ||
    profile.language === "mr" ||
    profile.language === "gu" ||
    profile.language === "hinglish"
    ? profile.language
    : "en";
}

function asks(reply: string, patterns: RegExp[]): boolean {
  return patterns.some((pattern) => pattern.test(reply));
}

function nextMissingQuestion(profile: QuickCompareProfile, language: QuickCompareLanguage): string {
  if (profile.monthlyIncome == null) {
    if (language === "hi") return "आपकी मासिक आय कितनी है?";
    if (language === "mr") return "तुमचे मासिक उत्पन्न किती आहे?";
    if (language === "gu") return "તમારી માસિક આવક કેટલી છે?";
    if (language === "hinglish") return "Aapki monthly income kitni hai?";
    return "What is your monthly income?";
  }
  if (
    (profile.employmentType === "self-employed" ||
      profile.requestedLaunchProduct === "BUSINESS_LOAN_UNSECURED") &&
    profile.annualTurnover == null
  ) {
    if (language === "hinglish") return "Aapka annual business turnover kitna hai?";
    return "What is your annual business turnover?";
  }
  if (profile.hasExistingLoans == null) {
    if (language === "hinglish") return "Kya aapki koi existing EMI hai?";
    return "Do you have any existing EMIs?";
  }
  if (profile.hasExistingLoans && profile.loans[0]?.monthlyEmi == null) {
    if (language === "hinglish") return "Aapki existing monthly EMI kitni hai?";
    return "What is your existing monthly EMI amount?";
  }
  if (profile.additionalFunding == null) {
    if (language === "hi") return "आपको कितनी लोन राशि चाहिए?";
    if (language === "mr") return "तुम्हाला किती कर्ज रक्कम हवी आहे?";
    if (language === "gu") return "તમને કેટલી લોન રકમ જોઈએ છે?";
    if (language === "hinglish") return "Aapko kitni loan amount chahiye?";
    return "How much loan amount do you need?";
  }
  return "";
}

export function rewriteRepeatedConfirmedAsk(reply: string, profile: QuickCompareProfile): string {
  const text = reply.trim();
  if (!text) return reply;
  const language = languageOf(profile);
  const repeated =
    (Boolean(profile.employmentType) &&
      asks(text, [
        /are you salaried or self[- ]employed/i,
        /salaried or self[- ]employed/i,
        /क्या आप नौकरीपेशा हैं या स्व[- ]रोजगार/i,
      ])) ||
    (Boolean(profile.city) &&
      asks(text, [/which city/i, /what city/i, /city do you (live|stay)/i, /किस शहर/i, /कोणत्या शहरात/i])) ||
    (Boolean(profile.requestedLaunchProduct || profile.productUndecided) &&
      asks(text, [/which (loan )?product/i, /what loan (are you|do you)/i, /किस लोन/i])) ||
    (Boolean(profile.fullName) && asks(text, [/what is your (full )?name/i, /may i know your (full )?name/i, /आपका (पूरा )?नाम/i])) ||
    (Boolean(profile.mobile) && asks(text, [/what is your mobile/i, /mobile number/i, /मोबाइल नंबर/i])) ||
    (Boolean(profile.email) && asks(text, [/what is your email/i, /email address/i, /ईमेल/i])) ||
    (profile.monthlyIncome != null &&
      asks(text, [
        /what is your (monthly )?(salary|income)/i,
        /monthly (salary|income)/i,
        /मासिक (आय|वेतन)/i,
        /did you mean monthly income/i,
        /confirm.{0,24}(monthly )?income/i,
      ])) ||
    (profile.annualTurnover != null &&
      asks(text, [/annual (business )?turnover/i, /yearly turnover/i, /did you mean annual turnover/i])) ||
    (profile.hasExistingLoans != null &&
      asks(text, [/do you have (any )?existing (loans?|emis?)/i, /any existing emi/i, /kya aapki koi existing emi/i])) ||
    (profile.loans[0]?.monthlyEmi != null &&
      asks(text, [/existing monthly emi/i, /what is your (existing )?emi/i, /did you mean.{0,24}emi/i])) ||
    (profile.additionalFunding != null &&
      asks(text, [
        /how much (loan|funding|amount)/i,
        /what (loan )?amount do you need/i,
        /additional funding/i,
        /कितनी (लोन )?राशि/i,
        /did you mean.{0,24}(loan|funding)/i,
      ]));

  if (!repeated) return reply;
  const next = nextMissingQuestion(profile, language);
  if (next) return next;
  if (language === "hi") return "पुष्टि की गई जानकारी दर्ज है। आप लोन से जुड़ा कोई और प्रश्न पूछ सकते हैं।";
  if (language === "hinglish") return "Confirmed information save ho gayi hai. Aap loan se related koi aur sawal pooch sakte ho.";
  return "I have recorded the information you already confirmed. You can ask another loan question or continue.";
}
