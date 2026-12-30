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
  if (profile.additionalFunding == null) {
    if (language === "hi") return "आपको कितनी लोन राशि चाहिए?";
    if (language === "mr") return "तुम्हाला किती कर्ज रक्कम हवी आहे?";
    if (language === "gu") return "તમને કેટલી લોન રકમ જોઈએ છે?";
    if (language === "hinglish") return "Aapko kitni loan amount chahiye?";
    return "How much loan amount do you need?";
  }
  if (language === "hi") return "मैं इसी जानकारी के साथ आपकी लोन आवश्यकता जारी रखता हूँ।";
  if (language === "mr") return "मी याच माहितीसह तुमची कर्ज गरज पुढे नेतो.";
  if (language === "gu") return "હું આ જ માહિતી સાથે તમારી લોન જરૂરિયાત આગળ વધારું છું.";
  if (language === "hinglish") return "Main isi confirmed information ke saath aapki loan requirement continue karta hoon.";
  return "I will continue with the information already confirmed for this loan requirement.";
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
      asks(text, [/what is your (monthly )?(salary|income)/i, /monthly (salary|income)/i, /मासिक (आय|वेतन)/i])) ||
    (profile.additionalFunding != null &&
      asks(text, [/how much (loan|funding|amount)/i, /loan amount/i, /कितनी (लोन )?राशि/i]));

  if (!repeated) return reply;
  return nextMissingQuestion(profile, language);
}
