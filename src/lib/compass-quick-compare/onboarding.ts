/**
 * Sarthi Phase 1 Stage A — governed onboarding over existing Catalyst One masters.
 * Language preference is welcome-only. Product identifiers come from Product Master
 * through the existing COMPASS product registry.
 */

import {
  COMPASS_PRODUCT_REGISTRY,
  getCompassProductDefinition,
  type CompassProductCode,
} from "@/constants/compass-customer-gateway/product-registry";
import { CITY_MASTER_SEED, searchCities } from "@/constants/city-master";
import { SARTHI_UNIVERSAL_LANGUAGES } from "@/constants/sarthi-universal";
import { resolveCityMasterIdentity } from "@/lib/compass-customer-gateway/public-programme-match";
import { parseCompassDisplayName, parseCompassMobile, parseCompassOptionalEmail } from "@/lib/compass-customer-gateway/customer-identity";
import { compassOtpChallengeAvailable, compassOtpMode } from "@/lib/compass-otp/adapter";
import { extractAgeYears, extractNaturalFacts, parseMoney } from "@/lib/compass-quick-compare/conversation";
import {
  isSarthiFinancialQuestion,
  lastAssistantAskedAmountField,
  mapSarthiStarter,
} from "@/lib/compass-quick-compare/universal";
import type {
  QuickCompareControl,
  QuickCompareLanguage,
  QuickCompareProfile,
} from "@/types/compass-quick-compare";

export const SARTHI_ONBOARDING_COMPASS_CODES = [
  "home-loan",
  "home-loan-balance-transfer",
  "personal-loan",
  "loan-against-property",
  "business-loan",
  "education-loan",
  "working-capital",
] as const satisfies readonly CompassProductCode[];

export const SARTHI_ASSISTED_ENTERPRISE_CODES = new Set(["EDUCATION_LOAN", "WORKING_CAPITAL_SECURED"]);

const LANGUAGE_IDS = new Set(SARTHI_UNIVERSAL_LANGUAGES.map((row) => row.id));

type Copy = Record<QuickCompareLanguage, string>;

const COPY = {
  employment: {
    en: "Are you salaried or self-employed?",
    hi: "क्या आप नौकरीपेशा हैं या स्व-रोज़गार?",
    mr: "तुम्ही पगारदार आहात की स्वयंरोजगार?",
    gu: "તમે પગારદાર છો કે સ્વ-રોજગાર?",
    hinglish: "Aap salaried hain ya self-employed?",
  },
  city: {
    en: "Which city are you based in?",
    hi: "आप किस शहर में रहते हैं?",
    mr: "तुम्ही कोणत्या शहरात राहता?",
    gu: "તમે કયા શહેરમાં રહો છો?",
    hinglish: "Aap kis city mein rehte ho?",
  },
  product: {
    en: "Which loan product are you interested in?",
    hi: "आप किस लोन उत्पाद में रुचि रखते हैं?",
    mr: "तुम्हाला कोणत्या कर्ज उत्पादनात रस आहे?",
    gu: "તમને કયા લોન ઉત્પાદનમાં રસ છે?",
    hinglish: "Aap kis loan product mein interested ho?",
  },
  name: {
    en: "May I know your full name?",
    hi: "क्या मैं आपका पूरा नाम जान सकता हूँ?",
    mr: "मी तुमचे पूर्ण नाव जाणून घेऊ शकतो का?",
    gu: "શું હું તમારું પૂરું નામ જાણી શકું?",
    hinglish: "Kya main aapka full name jaan sakta hoon?",
  },
  mobile: {
    en: "What is your mobile number?",
    hi: "आपका मोबाइल नंबर क्या है?",
    mr: "तुमचा मोबाइल नंबर काय आहे?",
    gu: "તમારો મોબાઇલ નંબર શું છે?",
    hinglish: "Aapka mobile number kya hai?",
  },
  mobileOtp: {
    en: "Please enter the OTP sent to your mobile number.",
    hi: "कृपया अपने मोबाइल पर भेजा गया ओटीपी दर्ज करें।",
    mr: "कृपया तुमच्या मोबाइलवर पाठवलेला ओटीपी टाका.",
    gu: "કૃપા કરીને તમારા મોબાઇલ પર મોકલેલો OTP દાખલ કરો.",
    hinglish: "Please mobile par aaya OTP enter karein.",
  },
  mobileOtpStaging: {
    en: "Please enter the 4-digit staging test code for this enquiry. No SMS has been sent.",
    hi: "कृपया इस पूछताछ के लिए 4 अंकों का स्टेजिंग टेस्ट कोड दर्ज करें। कोई एसएमएस नहीं भेजा गया है।",
    mr: "कृपया या चौकशीसाठी 4 अंकी स्टेजिंग टेस्ट कोड टाका. कोणताही एसएमएस पाठवलेला नाही.",
    gu: "કૃપા કરીને આ પૂછપરછ માટે 4 અંકનો સ્ટેજિંગ ટેસ્ટ કોડ દાખલ કરો. કોઈ SMS મોકલ્યો નથી.",
    hinglish: "Please is enquiry ke liye 4-digit staging test code enter karein. Koi SMS nahi bheja gaya hai.",
  },
  mobileOtpRejected: {
    en: "That code was not accepted. Please try the correct code again.",
    hi: "यह कोड स्वीकार नहीं हुआ। कृपया सही कोड फिर से दर्ज करें।",
    mr: "हा कोड स्वीकारला गेला नाही. कृपया योग्य कोड पुन्हा टाका.",
    gu: "આ કોડ સ્વીકાર્યો નથી. કૃપા કરીને સાચો કોડ ફરી દાખલ કરો.",
    hinglish: "Yeh code accept nahi hua. Please sahi code dobara enter karein.",
  },
  email: {
    en: "What is your email address? I use it only for this loan enquiry.",
    hi: "आपका ईमेल पता क्या है? मैं इसका उपयोग केवल इस लोन पूछताछ के लिए करूँगा।",
    mr: "तुमचा ईमेल पत्ता काय आहे? मी तो फक्त या कर्ज चौकशीसाठी वापरेन.",
    gu: "તમારું ઈમેલ સરનામું શું છે? હું તેનો ઉપયોગ ફક્ત આ લોન પૂછપરછ માટે કરીશ.",
    hinglish: "Aapka email address kya hai? Main isse sirf is loan enquiry ke liye use karunga.",
  },
  consent: {
    en: "May Rupee Catalyst contact you about this loan enquiry?",
    hi: "क्या रूपी कैटालिस्ट इस लोन पूछताछ के बारे में आपसे संपर्क कर सकता है?",
    mr: "रूपी कॅटालिस्ट या कर्ज चौकशीबाबत तुमच्याशी संपर्क करू शकते का?",
    gu: "શું રૂપી કેટાલિસ્ટ આ લોન પૂછપરછ વિશે તમારો સંપર્ક કરી શકે?",
    hinglish: "Kya Rupee Catalyst is loan enquiry ke baare mein aapse contact kar sakta hai?",
  },
  cityUnknown: {
    en: "Please choose a city from the city list, or type the city name again.",
    hi: "कृपया सूची से शहर चुनें, या शहर का नाम फिर से लिखें।",
    mr: "कृपया यादीतून शहर निवडा, किंवा शहराचे नाव पुन्हा लिहा.",
    gu: "કૃપા કરીને યાદીમાંથી શહેર પસંદ કરો, અથવા શહેરનું નામ ફરી લખો.",
    hinglish: "Please list se city choose karein, ya city ka naam dobara likhein.",
  },
  assisted: {
    en: "I have noted this enquiry. A published lender option is not available for this product yet, so a Rupee Catalyst adviser can review it with you.",
    hi: "मैंने यह पूछताछ नोट कर ली है। इस उत्पाद के लिए अभी कोई ऋणदाता विकल्प उपलब्ध नहीं है, इसलिए एक सलाहकार आपके साथ समीक्षा कर सकता है।",
    mr: "मी ही चौकशी नोंदवली आहे. या उत्पादनासाठी आत्ता कर्जदार पर्याय उपलब्ध नाही, म्हणून सल्लागार तुमच्यासोबत पुनरावलोकन करू शकतो.",
    gu: "મેં આ પૂછપરછ નોંધી છે. આ ઉત્પાદન માટે હમણાં લેન્ડર વિકલ્પ ઉપલબ્ધ નથી, તેથી સલાહકાર તમારી સાથે સમીક્ષા કરી શકે છે.",
    hinglish: "Maine yeh enquiry note kar li hai. Is product ke liye abhi koi lender option available nahi hai, isliye advisor aapke saath review kar sakta hai.",
  },
} as const satisfies Record<string, Copy>;

export function sarthiLanguage(value: unknown): QuickCompareLanguage {
  if (value === "hi" || value === "mr" || value === "gu" || value === "hinglish" || value === "en") return value;
  return "en";
}

export function sarthiOnboardingProducts(): {
  compassCode: CompassProductCode | "undecided";
  enterpriseProductCode: string | null;
  label: string;
}[] {
  const products = SARTHI_ONBOARDING_COMPASS_CODES.map((compassCode) => {
    const definition = getCompassProductDefinition(compassCode);
    return {
      compassCode,
      enterpriseProductCode: definition.enterpriseProductCode,
      label:
        compassCode === "loan-against-property"
          ? "Loan Against Property"
          : compassCode === "working-capital"
            ? "Working Capital"
            : definition.productLabel,
    };
  });
  return [
    ...products,
    { compassCode: "undecided", enterpriseProductCode: null, label: "I'm not sure — help me choose" },
  ];
}

export function mapLanguageChoice(text: string): QuickCompareLanguage | null {
  const value = text.trim().toLowerCase();
  if (LANGUAGE_IDS.has(value as QuickCompareLanguage)) return value as QuickCompareLanguage;
  if (/^(english|अंग्रेजी|इंग्रजी|અંગ્રેજી)\.?$/i.test(text.trim())) return "en";
  if (/^(hindi|हिन्दी|हिंदी)\.?$/i.test(text.trim())) return "hi";
  if (/^(marathi|मराठी)\.?$/i.test(text.trim())) return "mr";
  if (/^(gujarati|ગુજરાતી)\.?$/i.test(text.trim())) return "gu";
  if (/^hinglish\.?$/i.test(text.trim())) return "hinglish";
  return null;
}

export function mapProductUtterance(text: string): {
  enterpriseProductCode: string | null;
  undecided: boolean;
  assisted: boolean;
} | null {
  const value = text.trim().toLowerCase();
  if (!value) return null;
  const products = sarthiOnboardingProducts().filter((row) => row.enterpriseProductCode);
  const byLabel = products.find(
    (row) => value === row.label.toLowerCase() || value === row.compassCode || value === row.enterpriseProductCode?.toLowerCase(),
  );
  if (byLabel?.enterpriseProductCode) {
    return {
      enterpriseProductCode: byLabel.enterpriseProductCode,
      undecided: false,
      assisted: SARTHI_ASSISTED_ENTERPRISE_CODES.has(byLabel.enterpriseProductCode),
    };
  }
  if (/education\s*loan|student\s*loan|शिक्षा|શિક્ષણ|शिक्षण/.test(value)) {
    return { enterpriseProductCode: "EDUCATION_LOAN", undecided: false, assisted: true };
  }
  if (/working\s*capital|cash\s*credit|वर्किंग|વર્કિંગ/.test(value)) {
    return { enterpriseProductCode: "WORKING_CAPITAL_SECURED", undecided: false, assisted: true };
  }
  if (/home\s*loan\s*balance\s*transfer|balance\s*transfer|होम लोन बैलेंस|ગૃહ લોન બેલેન્સ/.test(value)) {
    return { enterpriseProductCode: "HOME_LOAN_BT", undecided: false, assisted: false };
  }
  if (/loan\s*against\s*property|\blap\b|प्रॉपर्टी|પ્રોપર્ટી/.test(value)) {
    return { enterpriseProductCode: "LAP", undecided: false, assisted: false };
  }
  if (/personal\s*loan|पर्सनल लोन|वैयक्तिक कर्ज|પર્સનલ લોન/.test(value)) {
    return { enterpriseProductCode: "PERSONAL_LOAN", undecided: false, assisted: false };
  }
  if (/business\s*loan|unsecured|बिजनेस लोन|व्यवसाय कर्ज|બિઝનેસ લોન|^business\.?$/.test(value)) {
    return { enterpriseProductCode: "BUSINESS_LOAN_UNSECURED", undecided: false, assisted: false };
  }
  if (/home\s*loan|होम लोन|गृहकर्ज|હોમ લોન|घर कर्ज/.test(value)) {
    return { enterpriseProductCode: "HOME_LOAN", undecided: false, assisted: false };
  }
  if (
    /not sure|help me choose|undecided|पता नहीं|माहित नाही|ખબર નથી|help me with a loan|get me a loan|need a loan|loan chahiye/.test(
      value,
    )
  ) {
    return { enterpriseProductCode: null, undecided: true, assisted: true };
  }
  return null;
}

const CITY_SCRIPT_ALIASES: ReadonlyArray<readonly [string, string]> = [
  ["नई दिल्ली", "New Delhi"],
  ["नव दिल्ली", "New Delhi"],
  ["नयी दिल्ली", "New Delhi"],
  ["दिल्ली", "Delhi"],
  ["मुंबई", "Mumbai"],
  ["मुम्बई", "Mumbai"],
  ["पुणे", "Pune"],
  ["पुना", "Pune"],
  ["नागपुर", "Nagpur"],
  ["नाशिक", "Nashik"],
  ["अहमदाबाद", "Ahmedabad"],
  ["सूरत", "Surat"],
  ["वडोदरा", "Vadodara"],
  ["बेंगलुरु", "Bangalore"],
  ["बंगलौर", "Bangalore"],
  ["हैदराबाद", "Hyderabad"],
  ["चेन्नई", "Chennai"],
  ["कोलकाता", "Kolkata"],
  ["जयपुर", "Jaipur"],
  ["लखनऊ", "Lucknow"],
  ["नोएडा", "Noida"],
  ["गुड़गांव", "Gurgaon"],
  ["गुरुग्राम", "Gurgaon"],
  ["અમદાવાદ", "Ahmedabad"],
  ["સુરત", "Surat"],
  ["મુંબઈ", "Mumbai"],
  ["પુણે", "Pune"],
];

function englishCityFromScriptAlias(text: string): string | null {
  const haystack = text.trim();
  if (!haystack) return null;
  const ranked = [...CITY_SCRIPT_ALIASES].sort((left, right) => right[0].length - left[0].length);
  for (const [alias, english] of ranked) {
    if (haystack === alias || haystack.includes(alias)) return english;
  }
  return null;
}

type ResolvedCity = { city: string; cityId: string; cityState: string };

function cityIdentity(value: string | null | undefined): ResolvedCity | null {
  const direct = resolveCityMasterIdentity(value);
  return direct ? { city: direct.city, cityId: direct.id, cityState: direct.state } : null;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function collectCityMasterHits(text: string): ResolvedCity[] {
  const haystack = text.trim();
  if (!haystack) return [];
  const catalog: Array<{ token: string; english: string }> = [
    ...CITY_SCRIPT_ALIASES.map(([alias, english]) => ({ token: alias, english })),
    ...CITY_MASTER_SEED.map((entry) => ({ token: entry.city, english: entry.city })),
  ].sort((left, right) => right.token.length - left.token.length);
  const occupied: Array<{ start: number; end: number }> = [];
  const hits: ResolvedCity[] = [];
  const lower = haystack.toLowerCase();
  for (const row of catalog) {
    const token = row.token;
    const latin = /^[A-Za-z][A-Za-z .'-]*$/.test(token);
    const pattern = latin
      ? new RegExp(`(^|[^A-Za-z])(${escapeRegExp(token)})(?=$|[^A-Za-z])`, "ig")
      : new RegExp(escapeRegExp(token), "g");
    const source = latin ? lower : haystack;
    const needle = latin ? token.toLowerCase() : token;
    for (const match of source.matchAll(pattern)) {
      const rawIndex = match.index ?? 0;
      const start = latin ? rawIndex + (match[1]?.length ?? 0) : rawIndex;
      const end = start + needle.length;
      if (occupied.some((span) => start < span.end && end > span.start)) continue;
      const identity = cityIdentity(row.english);
      if (!identity) continue;
      occupied.push({ start, end });
      if (!hits.some((hit) => hit.cityId === identity.cityId)) hits.push(identity);
    }
  }
  return hits;
}

function firstCityIn(text: string): ResolvedCity | null {
  const hits = collectCityMasterHits(text);
  if (hits.length === 1) return hits[0] ?? null;
  if (hits.length > 1) {
    const ranked = [...CITY_SCRIPT_ALIASES.map(([alias, english]) => ({ token: alias, english })), ...CITY_MASTER_SEED.map((entry) => ({ token: entry.city, english: entry.city }))];
    let best: { index: number; city: ResolvedCity } | null = null;
    const lower = text.toLowerCase();
    for (const row of ranked) {
      const latin = /^[A-Za-z]/.test(row.token);
      const index = latin ? lower.indexOf(row.token.toLowerCase()) : text.indexOf(row.token);
      if (index < 0) continue;
      const identity = cityIdentity(row.english);
      if (!identity) continue;
      if (!best || index < best.index) best = { index, city: identity };
    }
    return best?.city ?? null;
  }
  return cityIdentity(englishCityFromScriptAlias(text) ?? text.replace(/[.?!।]+$/g, "").trim());
}

function cityAfterCue(text: string, cue: RegExp): ResolvedCity | null {
  const match = cue.exec(text);
  if (!match || match.index == null) return null;
  const rest = text.slice(match.index + match[0].length, match.index + match[0].length + 48);
  return firstCityIn(rest);
}

export function resolveCityAnswer(text: string): ResolvedCity | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const raw = trimmed
    .replace(/^(i stay in|i live in|i am from|i am based in|मैं|मी|હું)\s+/i, "")
    .replace(/[.?!।]+$/g, "")
    .trim();
  const cityToken = raw.split(",")[0]?.trim() ?? raw;
  const exactAlias =
    CITY_SCRIPT_ALIASES.find(([alias]) => alias === raw || alias === cityToken)?.[1] ?? null;
  const exact =
    cityIdentity(exactAlias) ??
    cityIdentity(raw) ??
    cityIdentity(cityToken);
  if (exact) return exact;

  const residence = cityAfterCue(
    trimmed,
    /(?:stay(?:ing)? in|live(?:s|ing)? in|based in|i am from|i'm from|residing in|शहर|शहरात|શહેર)\s+/i,
  );
  const property = cityAfterCue(
    trimmed,
    /(?:property(?:\s+(?:is|in|at))?|ghar|flat|house|मकान|प्रॉपर्टी)\s+(?:in|at|mein|में)?\s*/i,
  );
  const business = cityAfterCue(
    trimmed,
    /(?:business(?:\s+(?:is|in|at))?|office|दुकान|व्यापार)\s+(?:is\s+)?(?:in|at|mein|में)\s*/i,
  );
  const located = [residence, property, business].filter((row): row is ResolvedCity => Boolean(row));
  const locatedIds = [...new Set(located.map((row) => row.cityId))];
  if (locatedIds.length > 1) return null;
  if (locatedIds.length === 1) return located[0] ?? null;

  const hits = collectCityMasterHits(trimmed);
  if (hits.length === 1) return hits[0] ?? null;
  if (hits.length > 1) return null;

  const stay = trimmed.match(/(?:stay in|live in|based in|from|शहर|शहरात|શહેર)\s+([A-Za-z\u0900-\u097F\u0A80-\u0AFF ]{2,40})/i);
  const token = (stay?.[1] ?? raw).replace(/[.?!।]+$/g, "").trim();
  const matches = searchCities(token).filter((row) => row.city.toLowerCase() === token.toLowerCase());
  if (matches.length === 1) {
    return { city: matches[0].city, cityId: matches[0].id, cityState: matches[0].state };
  }
  if (matches.length === 0 && token.length >= 3 && token.split(/\s+/).length === 1) {
    const partial = searchCities(token);
    if (partial.length === 1) {
      return { city: partial[0].city, cityId: partial[0].id, cityState: partial[0].state };
    }
  }
  return null;
}

export function applyVolunteeredOnboardingFacts(profile: QuickCompareProfile, text: string): QuickCompareProfile {
  const next = { ...profile, loans: [...profile.loans], cards: [...profile.cards] };
  const facts = extractNaturalFacts(text);
  if (!next.employmentType && facts.employmentType) next.employmentType = facts.employmentType;
  if (next.monthlyIncome == null && facts.monthlyIncome != null) next.monthlyIncome = facts.monthlyIncome;
  if (next.annualTurnover == null && facts.annualTurnover != null) next.annualTurnover = facts.annualTurnover;
  if (next.additionalFunding == null && facts.additionalFunding != null) next.additionalFunding = facts.additionalFunding;
  if (facts.loans?.length) {
    const current = next.loans[0];
    next.loans = [
      {
        lender: current?.lender ?? facts.loans[0]?.lender ?? null,
        monthlyEmi: current?.monthlyEmi ?? facts.loans[0]?.monthlyEmi ?? null,
        roiPercent: current?.roiPercent ?? facts.loans[0]?.roiPercent ?? null,
        outstanding: current?.outstanding ?? facts.loans[0]?.outstanding ?? null,
        remainingTenureMonths: current?.remainingTenureMonths ?? facts.loans[0]?.remainingTenureMonths ?? null,
      },
    ];
    next.hasExistingLoans = true;
  }
  const product = mapProductUtterance(text);
  if (product && !next.requestedLaunchProduct && !next.productUndecided) {
    next.requestedLaunchProduct = product.enterpriseProductCode;
    next.productUndecided = product.undecided;
    next.assistedReview = product.assisted;
  }
  const starter = mapSarthiStarter(text);
  if (starter?.objective && !next.objective) next.objective = starter.objective;
  if (starter?.requestedLaunchProduct && !next.requestedLaunchProduct) {
    next.requestedLaunchProduct = starter.requestedLaunchProduct;
  }
  const city = resolveCityAnswer(text);
  const cityRestated =
    /(?:stay in|live in|based in|from|शहर|शहरात|શહેર)\s+/i.test(text) ||
    /\b(?:in|mein)\s+[A-Za-z]/i.test(text) ||
    /में/.test(text);
  if (city && (!next.cityId || cityRestated)) {
    next.city = city.city;
    next.cityId = city.cityId;
    next.cityState = city.cityState;
  }
  const ageYears = extractAgeYears(text);
  if (ageYears != null && next.ageYears == null) next.ageYears = ageYears;
  const email = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0];
  if (email && !next.email) {
    const parsed = parseCompassOptionalEmail(email);
    if (parsed.ok && parsed.value) next.email = parsed.value;
  }
  const mobile = text.match(/(?:\+91[\s-]?)?[6-9]\d{9}/)?.[0];
  if (mobile && !next.mobile) {
    const parsed = parseCompassMobile(mobile);
    if (parsed.ok) next.mobile = parsed.value;
  }
  return next;
}

export function nextOnboardingStep(profile: QuickCompareProfile): string {
  if (!profile.employmentType) return "employment";
  if (!profile.cityId) return "city";
  if (!profile.requestedLaunchProduct && !profile.productUndecided) return "product";
  if (!profile.fullName) return "name";
  if (!profile.mobile) return "mobile";
  if (compassOtpChallengeAvailable() && !profile.mobileVerified) return "mobileOtp";
  if (!profile.email) return "email";
  if (profile.consentContact == null) return "consentContact";
  return "dialogue";
}

export function onboardingComplete(profile: QuickCompareProfile): boolean {
  return nextOnboardingStep(profile) === "dialogue";
}

export function onboardingPrompt(profile: QuickCompareProfile): string {
  const language = sarthiLanguage(profile.language);
  const step = nextOnboardingStep(profile);
  if (step === "employment") return COPY.employment[language];
  if (step === "city") return COPY.city[language];
  if (step === "product") return COPY.product[language];
  if (step === "name") return COPY.name[language];
  if (step === "mobile") return COPY.mobile[language];
  if (step === "mobileOtp") {
    return compassOtpMode() === "staging_test" ? COPY.mobileOtpStaging[language] : COPY.mobileOtp[language];
  }
  if (step === "email") return COPY.email[language];
  if (step === "consentContact") return COPY.consent[language];
  return COPY.product[language];
}

export function otpRejectedCopy(language: QuickCompareLanguage): string {
  return COPY.mobileOtpRejected[language];
}

export function cityUnknownCopy(language: QuickCompareLanguage): string {
  return COPY.cityUnknown[language];
}

export function assistedReviewCopy(language: QuickCompareLanguage): string {
  return COPY.assisted[language];
}

export function onboardingControl(profile: QuickCompareProfile): QuickCompareControl {
  const language = sarthiLanguage(profile.language);
  const step = nextOnboardingStep(profile);
  if (step === "employment") {
    return {
      kind: "buttons",
      field: "employmentType",
      options: [
        {
          id: "salaried",
          label:
            language === "hi" ? "नौकरीपेशा" : language === "mr" ? "पगारदार" : language === "gu" ? "પગારદાર" : "Salaried",
        },
        {
          id: "self-employed",
          label:
            language === "hi"
              ? "स्व-रोज़गार"
              : language === "mr"
                ? "स्वयंरोजगार"
                : language === "gu"
                  ? "સ્વ-રોજગાર"
                  : "Self-employed",
        },
      ],
    };
  }
  if (step === "city") return { kind: "city", field: "city", label: COPY.city[language] };
  if (step === "product") {
    return {
      kind: "buttons",
      field: "product",
      options: sarthiOnboardingProducts().map((row) => ({ id: row.compassCode, label: row.label })),
    };
  }
  if (step === "name") return { kind: "text", field: "fullName", label: COPY.name[language], input: "text" };
  if (step === "mobile") return { kind: "text", field: "mobile", label: COPY.mobile[language], input: "tel" };
  if (step === "mobileOtp") {
    const label = compassOtpMode() === "staging_test" ? COPY.mobileOtpStaging[language] : COPY.mobileOtp[language];
    return { kind: "text", field: "mobileOtp", label, input: "number" };
  }
  if (step === "email") return { kind: "text", field: "email", label: COPY.email[language], input: "email" };
  if (step === "consentContact") {
    return { kind: "consent", field: "consentContact", label: COPY.consent[language] };
  }
  return { kind: "none" };
}

export function applyOnboardingAnswer(
  profile: QuickCompareProfile,
  text: string,
): { profile: QuickCompareProfile; error?: string; requestOtp?: boolean } {
  const language = sarthiLanguage(profile.language);
  const next = applyVolunteeredOnboardingFacts(profile, text);
  const step = nextOnboardingStep(profile);
  const value = text.trim();

  if (step === "employment") {
    if (/self[-\s]?employed|स्वयं|સ્વ|business owner|स्व-रोज़गार/i.test(value) || value === "self-employed") {
      next.employmentType = "self-employed";
    } else if (/salaried|salary|नौकरी|पगार|પગાર/i.test(value) || value === "salaried") {
      next.employmentType = "salaried";
    } else if (!next.employmentType) {
      return { profile: next, error: COPY.employment[language] };
    }
  } else if (step === "city") {
    const city = resolveCityAnswer(value);
    if (!city) return { profile: next, error: cityUnknownCopy(language) };
    next.city = city.city;
    next.cityId = city.cityId;
    next.cityState = city.cityState;
  } else if (step === "product") {
    const product = mapProductUtterance(value);
    if (!product) return { profile: next, error: COPY.product[language] };
    next.requestedLaunchProduct = product.enterpriseProductCode;
    next.productUndecided = product.undecided;
    next.assistedReview = product.assisted;
    if (product.enterpriseProductCode === "BUSINESS_LOAN_UNSECURED" && !next.objective) {
      next.objective = "additional-funding";
    }
  } else if (step === "name") {
    if (isSarthiFinancialQuestion(value)) return { profile: next, error: COPY.name[language] };
    const parsed = parseCompassDisplayName(value.replace(/^(my name is|i am|this is)\s+/i, ""));
    if (!parsed.ok) return { profile: next, error: parsed.message };
    if (/^ask\b/i.test(parsed.value) || mapProductUtterance(parsed.value) || resolveCityAnswer(parsed.value)) {
      return { profile: next, error: COPY.name[language] };
    }
    next.fullName = parsed.value;
  } else if (step === "mobile") {
    const parsed = parseCompassMobile(value);
    if (!parsed.ok) return { profile: next, error: parsed.message };
    next.mobile = parsed.value;
    next.mobileVerified = false;
    next.nextStep = nextOnboardingStep(next);
    return { profile: next, requestOtp: compassOtpChallengeAvailable() };
  } else if (step === "email") {
    const parsed = parseCompassOptionalEmail(value);
    if (!parsed.ok || !parsed.value) return { profile: next, error: COPY.email[language] };
    next.email = parsed.value;
  } else if (step === "consentContact") {
    if (/^(yes|haan|ha|हाँ|हां|होय|હા|agree|ok)\.?$/i.test(value) || value === "yes") next.consentContact = true;
    else if (/^(no|nahi|नहीं|नाही|ના)\.?$/i.test(value) || value === "no") {
      next.consentContact = false;
    } else return { profile: next, error: COPY.consent[language] };
  }

  next.nextStep = nextOnboardingStep(next);
  return { profile: next };
}

export function applyOnboardingCorrections(profile: QuickCompareProfile, text: string): QuickCompareProfile {
  const next = { ...profile, loans: [...profile.loans], cards: [...profile.cards] };
  const correction = /\b(actually|correction|correct that|change|changed|update|instead|switch|galat|wrong)\b/i.test(text);
  const product = mapProductUtterance(text);
  const productChanged = Boolean(
    product?.enterpriseProductCode &&
      next.requestedLaunchProduct &&
      product.enterpriseProductCode !== next.requestedLaunchProduct,
  );
  if (!correction && !productChanged) return next;
  const facts = extractNaturalFacts(text);
  if (facts.employmentType) next.employmentType = facts.employmentType;
  if (facts.monthlyIncome != null) next.monthlyIncome = facts.monthlyIncome;
  if (facts.annualTurnover != null) next.annualTurnover = facts.annualTurnover;
  if (facts.additionalFunding != null) next.additionalFunding = facts.additionalFunding;
  if (facts.loans?.length) {
    next.loans = [
      {
        lender: facts.loans[0]?.lender ?? next.loans[0]?.lender ?? null,
        monthlyEmi: facts.loans[0]?.monthlyEmi ?? next.loans[0]?.monthlyEmi ?? null,
        roiPercent: facts.loans[0]?.roiPercent ?? next.loans[0]?.roiPercent ?? null,
        outstanding: facts.loans[0]?.outstanding ?? next.loans[0]?.outstanding ?? null,
        remainingTenureMonths: facts.loans[0]?.remainingTenureMonths ?? next.loans[0]?.remainingTenureMonths ?? null,
      },
    ];
    next.hasExistingLoans = true;
  }
  if (product) {
    next.requestedLaunchProduct = product.enterpriseProductCode;
    next.productUndecided = product.undecided;
    next.assistedReview = product.assisted;
  }
  const city = resolveCityAnswer(text);
  if (city) {
    next.city = city.city;
    next.cityId = city.cityId;
    next.cityState = city.cityState;
  }
  const named = text.match(/(?:my name is|name is|i am)\s+([A-Za-z][A-Za-z .'-]{1,80})/i);
  if (named?.[1]) {
    const parsed = parseCompassDisplayName(named[1].trim());
    if (parsed.ok) next.fullName = parsed.value;
  }
  const email = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0];
  if (email) {
    const parsed = parseCompassOptionalEmail(email);
    if (parsed.ok && parsed.value) next.email = parsed.value;
  }
  return next;
}

export function applySarthiDialogueFacts(
  profile: QuickCompareProfile,
  text: string,
  lastAssistant?: string | null,
): QuickCompareProfile {
  let next = applyVolunteeredOnboardingFacts(profile, text);
  const facts = extractNaturalFacts(text);
  if (facts.monthlyIncome != null && (profile.monthlyIncome == null || /income|salary|earn|सैलरी|आय|वेतन|પગાર|कमाई/i.test(text))) {
    next.monthlyIncome = facts.monthlyIncome;
  }
  if (facts.annualTurnover != null && (profile.annualTurnover == null || /turnover|टर्नओवर|karobar|कारोबार/i.test(text))) {
    next.annualTurnover = facts.annualTurnover;
  }
  const asked = lastAssistantAskedAmountField(lastAssistant);
  const bareAmount = text.match(/^\s*(?:₹|rs\.?)?\s*(\d+(?:\.\d+)?)\s*(crores?|cr|करोड़|lakhs?|lacs?|लाख|l)?\s*\.?\s*$/i);
  const bareValue = bareAmount
    ? parseMoney(bareAmount[2] ? `${bareAmount[1]}${bareAmount[2]}` : bareAmount[1] ?? "")
    : null;
  if (bareValue != null && asked === "annualTurnover" && (next.annualTurnover == null || asked === "annualTurnover")) {
    next.annualTurnover = /(?:per month|monthly|a month|mahine|महीने)/i.test(text) ? Math.round(bareValue * 12) : bareValue;
  }
  if (bareValue != null && asked === "monthlyIncome" && next.monthlyIncome == null) {
    next.monthlyIncome = /(?:a year|annual|yearly|saalana|सालाना)/i.test(text) ? Math.round(bareValue / 12) : bareValue;
  }
  if (bareValue != null && asked === "monthlyEmi") {
    next.hasExistingLoans = true;
    next.loans = [
      {
        lender: next.loans[0]?.lender ?? null,
        monthlyEmi: bareValue,
        roiPercent: next.loans[0]?.roiPercent ?? null,
        outstanding: next.loans[0]?.outstanding ?? null,
        remainingTenureMonths: next.loans[0]?.remainingTenureMonths ?? null,
      },
    ];
  }
  if (bareValue != null && asked === "additionalFunding" && next.additionalFunding == null) {
    next.additionalFunding = bareValue;
  }
  const loanRestated =
    /loan|need|requirement|funding|लोन|कर्ज|ऋण|chahiye|चाहिए/i.test(text) ||
    /\b(actually|correction|correct that|change|changed|update|instead|switch|galat|wrong)\b/i.test(text);
  if (facts.additionalFunding != null && (profile.additionalFunding == null || loanRestated)) {
    next.additionalFunding = facts.additionalFunding;
  }
  if (
    /\b(no additional funding|no extra (?:loan|funding)|do not need (?:any )?(?:more |additional )?(?:loan|funding)|nahi chahiye|कोई अतिरिक्त)\b/i.test(
      text,
    )
  ) {
    next.additionalFunding = next.additionalFunding ?? 0;
  }
  if (lastAssistant && /existing (?:loan|emi)|any emi|current emi|मौजूदा|pehle se emi/i.test(lastAssistant)) {
    if (/^(yes|haan|ha|हाँ|हां|होय|હા)\b/i.test(text.trim())) next.hasExistingLoans = true;
    if (/^(no|nahi|नहीं|नाही|ના)\b/i.test(text.trim())) next.hasExistingLoans = false;
  }
  if (facts.requestedLaunchProduct) next.requestedLaunchProduct = facts.requestedLaunchProduct;
  if (facts.loans?.length) {
    next.loans = [
      {
        lender: facts.loans[0]?.lender ?? next.loans[0]?.lender ?? null,
        monthlyEmi: facts.loans[0]?.monthlyEmi ?? next.loans[0]?.monthlyEmi ?? null,
        roiPercent: facts.loans[0]?.roiPercent ?? next.loans[0]?.roiPercent ?? null,
        outstanding: facts.loans[0]?.outstanding ?? next.loans[0]?.outstanding ?? null,
        remainingTenureMonths: facts.loans[0]?.remainingTenureMonths ?? next.loans[0]?.remainingTenureMonths ?? null,
      },
    ];
    next.hasExistingLoans = true;
  }
  next = applyOnboardingCorrections(next, text);
  return next;
}

export function publishedHandoffCode(enterpriseProductCode: string | null | undefined): CompassProductCode | null {
  if (!enterpriseProductCode) return null;
  const row = COMPASS_PRODUCT_REGISTRY.find((entry) => entry.enterpriseProductCode === enterpriseProductCode);
  if (!row) return null;
  if (!(SARTHI_ONBOARDING_COMPASS_CODES as readonly string[]).includes(row.compassCode)) return null;
  return row.compassCode;
}
