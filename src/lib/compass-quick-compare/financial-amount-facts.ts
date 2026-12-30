/**
 * Semantic association of spoken financial amounts.
 * Loan, income, EMI, outstanding and turnover stay bound to their own cues.
 * A later unrelated amount must not overwrite a correctly identified field.
 */

import type { QuickCompareLoanObligation } from "@/types/compass-quick-compare";

export type ClassifiedFinancialFacts = {
  monthlyIncome?: number;
  annualTurnover?: number;
  additionalFunding?: number;
  loans?: QuickCompareLoanObligation[];
  hasExistingLoans?: boolean;
  ambiguousFunding?: boolean;
  ambiguousIncome?: boolean;
  ambiguousTurnover?: boolean;
};

type AmountField = "monthlyIncome" | "annualTurnover" | "additionalFunding" | "monthlyEmi" | "outstanding" | "unknown";

type AmountHit = {
  index: number;
  spoken: string;
  value: number;
  field: AmountField;
};

const HINDI_NUMBER_WORDS: ReadonlyArray<readonly [string, string]> = [
  ["निन्यानवे", "99"],
  ["अट्ठानवे", "98"],
  ["सत्तानवे", "97"],
  ["छियानवे", "96"],
  ["पचानवे", "95"],
  ["चौरानवे", "94"],
  ["तिरानवे", "93"],
  ["बानवे", "92"],
  ["इक्यानवे", "91"],
  ["नब्बे", "90"],
  ["नवासी", "89"],
  ["अट्ठासी", "88"],
  ["सत्तासी", "87"],
  ["छियासी", "86"],
  ["पचासी", "85"],
  ["चौरासी", "84"],
  ["तिरासी", "83"],
  ["बयासी", "82"],
  ["इक्यासी", "81"],
  ["अस्सी", "80"],
  ["उनासी", "79"],
  ["अठहत्तर", "78"],
  ["सतहत्तर", "77"],
  ["छिहत्तर", "76"],
  ["पचहत्तर", "75"],
  ["चौहत्तर", "74"],
  ["तिहत्तर", "73"],
  ["बहत्तर", "72"],
  ["इकहत्तर", "71"],
  ["सत्तर", "70"],
  ["उनहत्तर", "69"],
  ["अड़सठ", "68"],
  ["सड़सठ", "67"],
  ["छियासठ", "66"],
  ["पैंसठ", "65"],
  ["चौंसठ", "64"],
  ["तिरसठ", "63"],
  ["बासठ", "62"],
  ["इकसठ", "61"],
  ["साठ", "60"],
  ["उनसठ", "59"],
  ["अट्ठावन", "58"],
  ["सत्तावन", "57"],
  ["छप्पन", "56"],
  ["पचपन", "55"],
  ["चौवन", "54"],
  ["तिरेपन", "53"],
  ["बावन", "52"],
  ["इक्यावन", "51"],
  ["पचास", "50"],
  ["उनचास", "49"],
  ["अड़तालीस", "48"],
  ["सैंतालीस", "47"],
  ["छियालीस", "46"],
  ["पैंतालीस", "45"],
  ["चवालीस", "44"],
  ["तैंतालीस", "43"],
  ["बयालीस", "42"],
  ["इकतालीस", "41"],
  ["चालीस", "40"],
  ["उनतालीस", "39"],
  ["अड़तीस", "38"],
  ["सैंतीस", "37"],
  ["छत्तीस", "36"],
  ["पैंतीस", "35"],
  ["चौंतीस", "34"],
  ["तैंतीस", "33"],
  ["बत्तीस", "32"],
  ["इकतीस", "31"],
  ["तीस", "30"],
  ["उनतीस", "29"],
  ["अट्ठाईस", "28"],
  ["सत्ताईस", "27"],
  ["छब्बीस", "26"],
  ["पच्चीस", "25"],
  ["चौबीस", "24"],
  ["तेईस", "23"],
  ["बाईस", "22"],
  ["इक्कीस", "21"],
  ["बीस", "20"],
  ["उन्नीस", "19"],
  ["अठारह", "18"],
  ["सत्रह", "17"],
  ["सोलह", "16"],
  ["पंद्रह", "15"],
  ["पन्द्रह", "15"],
  ["चौदह", "14"],
  ["तेरह", "13"],
  ["बारह", "12"],
  ["ग्यारह", "11"],
  ["दस", "10"],
  ["नौ", "9"],
  ["आठ", "8"],
  ["सात", "7"],
  ["छह", "6"],
  ["छे", "6"],
  ["पाँच", "5"],
  ["पांच", "5"],
  ["चार", "4"],
  ["तीन", "3"],
  ["दो", "2"],
  ["एक", "1"],
  ["ढाई", "2.5"],
  ["डेढ़", "1.5"],
  ["डेढ", "1.5"],
];

const INCOME_CUE =
  /income|salary|earn(?:ing)?|सैलरी|वेतन|आय|तनख्वाह|कमाई|kamai|pagar|પગાર/i;
const TURNOVER_CUE = /turnover|टर्नओवर|टर्नओव्हर|karobar|कारोबार|व्यापार\s*का\s*टर्न/i;
const EMI_CUE = /\bemi\b|किस्त|instal+ments?|monthly\s+emi/i;
const OUTSTANDING_CUE =
  /outstanding(?:\s+(?:principal|loan|amount))?|principal\s+outstanding|balance\s+outstanding|बाकी|बकाया|बकाया राशि/i;
const FUNDING_CUE =
  /loan(?:\s+amount)?|\bneed\b|chahiye|चाहिए|requirement|funding|against\s+property|लोन|कर्ज|ऋण|home\s+loan|personal\s+loan|business\s+loan/i;
const TOP_UP_CUE = /top[-\s]?up|additional\s+(?:funding|amount)/i;
const PRODUCT_AFTER_AMOUNT =
  /^\s*(?:ka|ki|ke|का|की|के)?\s*(?:home\s+|होम\s+|personal\s+|पर्सनल\s+|business\s+|बिजनेस\s+)?(?:loan|लोन|कर्ज|ऋण)/i;
const CORRECTION_CUE =
  /\b(actually|correction|correct that|change|changed|update|instead|switch|galat|wrong)\b|असल में|दरअसल/i;
const ANNUAL_CUE =
  /(?:a year|per year|annual(?:ly)?|annum|yearly|saalana|salana|p\.?\s*a\.?|प्रति वर्ष|सालाना|वार्षिक)/i;

export function parseMoneyAmount(value: string): number | null {
  const cleaned = value.replace(/[₹,\s]/g, "").toLowerCase();
  if (!cleaned || cleaned === "unknown" || cleaned === "skip" || cleaned === "notsure") return null;
  const crore = cleaned.match(/^(\d+(?:\.\d+)?)(crores?|cr|करोड़)$/);
  if (crore) return Math.round(Number(crore[1]) * 10000000);
  const lakh = cleaned.match(/^(\d+(?:\.\d+)?)(lakhs?|lacs?|l|लाख)$/);
  if (lakh) return Math.round(Number(lakh[1]) * 100000);
  const numeric = Number(cleaned);
  return Number.isFinite(numeric) && numeric >= 0 ? numeric : null;
}

export function normalizeHindiAmountText(text: string): string {
  let next = text;
  const ranked = [...HINDI_NUMBER_WORDS].sort((left, right) => right[0].length - left[0].length);
  for (const [word, digits] of ranked) {
    const pattern = new RegExp(`${word}(?=\\s*(?:लाख|करोड़|lakhs?|crores?|lacs?))`, "g");
    next = next.replace(pattern, digits);
  }
  return next;
}

export function parseSpokenAmountToken(text: string): number | null {
  const normalized = normalizeHindiAmountText(text);
  const spoken =
    normalized.match(/(\d+(?:\.\d+)?)\s*(crores?|cr|करोड़|lakhs?|lacs?|लाख|l)\b/i) ??
    normalized.match(/(\d+(?:\.\d+)?)\s*(करोड़|लाख)/);
  if (spoken) return parseMoneyAmount(`${spoken[1]}${spoken[2]}`);
  const numeric = normalized.match(/(\d[\d,]*(?:\.\d+)?)/);
  return numeric ? parseMoneyAmount(numeric[1]) : null;
}

function looksLikeMoneyAmount(spoken: string, value: number, nearby: string, after: string): boolean {
  if (/^\s*(?:years?|yrs|साल|saal|months?|महीने|mahine)\b/i.test(after)) return false;
  if (/lakh|lac|crore|लाख|करोड़|₹|rs\.?/i.test(spoken)) return true;
  if (/,/.test(spoken) && value >= 10000) return true;
  if (value >= 10000) return true;
  if (value >= 1000 && EMI_CUE.test(nearby)) return true;
  return false;
}

function clauseBounds(text: string, index: number): { start: number; end: number } {
  let start = 0;
  let end = text.length;
  for (let cursor = index; cursor >= 0; cursor -= 1) {
    if (/[।.!?\n]/.test(text[cursor] ?? "")) {
      start = cursor + 1;
      break;
    }
  }
  for (let cursor = index; cursor < text.length; cursor += 1) {
    if (/[।.!?\n]/.test(text[cursor] ?? "")) {
      end = cursor;
      break;
    }
  }
  return { start, end };
}

function collectAmountHits(text: string): AmountHit[] {
  const normalized = normalizeHindiAmountText(text);
  const hits: AmountHit[] = [];
  const pattern =
    /(?:₹|rs\.?\s*)?(\d[\d,]*(?:\.\d+)?)\s*(crores?|cr|करोड़|lakhs?|lacs?|लाख)?/gi;
  for (const match of normalized.matchAll(pattern)) {
    const spoken = match[0];
    const index = match.index ?? 0;
    if (normalized.slice(index + spoken.length).startsWith("%")) continue;
    const token = match[2] ? `${match[1]}${match[2]}` : match[1];
    const value = parseMoneyAmount(token);
    if (value == null) continue;
    const nearby = normalized.slice(Math.max(0, index - 36), Math.min(normalized.length, index + spoken.length + 28));
    const after = normalized.slice(index + spoken.length, index + spoken.length + 16);
    if (!looksLikeMoneyAmount(spoken, value, nearby, after)) continue;
    hits.push({
      index,
      spoken,
      value,
      field: classifyAmount(normalized, index, spoken),
    });
  }
  return hits;
}

function nearestCueDistance(window: string, cue: RegExp, amountOffset: number): number | null {
  const flags = cue.flags.includes("g") ? cue.flags : `${cue.flags}g`;
  const global = new RegExp(cue.source, flags);
  let best: number | null = null;
  for (const match of window.matchAll(global)) {
    const cueIndex = match.index ?? 0;
    const distance = Math.abs(amountOffset - cueIndex);
    if (best == null || distance < best) best = distance;
  }
  return best;
}

function classifyAmount(text: string, index: number, spoken: string): AmountField {
  const clause = clauseBounds(text, index);
  const after = text.slice(index + spoken.length, Math.min(clause.end, index + spoken.length + 36));
  if (PRODUCT_AFTER_AMOUNT.test(after)) return "additionalFunding";

  const start = Math.max(clause.start, index - 42);
  const window = text.slice(start, Math.min(clause.end, index + spoken.length + 28));
  const amountOffset = index - start;
  const distances = {
    monthlyEmi: nearestCueDistance(window, EMI_CUE, amountOffset),
    outstanding: nearestCueDistance(window, OUTSTANDING_CUE, amountOffset),
    monthlyIncome: nearestCueDistance(window, INCOME_CUE, amountOffset),
    annualTurnover: nearestCueDistance(window, TURNOVER_CUE, amountOffset),
    additionalFunding: nearestCueDistance(window, FUNDING_CUE, amountOffset),
    topUp: nearestCueDistance(window, TOP_UP_CUE, amountOffset),
  };
  const prefix = text.slice(clause.start, index);
  if (OUTSTANDING_CUE.test(prefix.slice(-36)) && !INCOME_CUE.test(prefix.slice(-24)) && !TURNOVER_CUE.test(prefix.slice(-24))) {
    return "outstanding";
  }
  if (EMI_CUE.test(prefix.slice(-28))) return "monthlyEmi";
  if (/(?:loan(?:\s+amount)?|need|requirement|funding|chahiye|चाहिए)\s+(?:of\s+|for\s+)?$/i.test(prefix.slice(-28))) {
    return "additionalFunding";
  }
  const windowPrefix = prefix.slice(-42);
  let lastTurnover = -1;
  let lastIncome = -1;
  for (const match of windowPrefix.matchAll(/turnover|टर्नओवर|karobar|कारोबार/gi)) lastTurnover = match.index ?? lastTurnover;
  for (const match of windowPrefix.matchAll(/income|salary|earn(?:ing)?|सैलरी|वेतन|आय|कमाई|kamai/gi)) {
    lastIncome = match.index ?? lastIncome;
  }
  if (lastTurnover >= 0 && lastTurnover > lastIncome && !PRODUCT_AFTER_AMOUNT.test(after)) return "annualTurnover";
  if (lastIncome >= 0 && lastIncome > lastTurnover && !PRODUCT_AFTER_AMOUNT.test(after)) return "monthlyIncome";

  const specific: Array<{ field: AmountField; distance: number }> = [];
  if (distances.monthlyEmi != null) specific.push({ field: "monthlyEmi", distance: distances.monthlyEmi });
  if (distances.outstanding != null) specific.push({ field: "outstanding", distance: distances.outstanding });
  if (distances.annualTurnover != null) specific.push({ field: "annualTurnover", distance: distances.annualTurnover });
  if (distances.monthlyIncome != null) specific.push({ field: "monthlyIncome", distance: distances.monthlyIncome });
  specific.sort((left, right) => left.distance - right.distance);
  const fundingDistance =
    distances.additionalFunding == null
      ? distances.topUp
      : distances.topUp == null
        ? distances.additionalFunding
        : Math.min(distances.additionalFunding, distances.topUp);
  if (specific[0] && (fundingDistance == null || specific[0].distance <= fundingDistance + 8)) {
    return specific[0].field;
  }
  if (fundingDistance != null) return "additionalFunding";
  return specific[0]?.field ?? "unknown";
}

function uniqueFieldValue(hits: AmountHit[], field: AmountField): number | null | "ambiguous" {
  const values = [...new Set(hits.filter((hit) => hit.field === field).map((hit) => hit.value))];
  if (values.length === 0) return null;
  if (values.length === 1) return values[0] ?? null;
  return "ambiguous";
}

function incomeLooksAnnual(text: string, incomeHit?: AmountHit): boolean {
  if (!incomeHit) return ANNUAL_CUE.test(text) && INCOME_CUE.test(text);
  const clause = clauseBounds(text, incomeHit.index);
  const nearby = text.slice(
    Math.max(clause.start, incomeHit.index - 48),
    Math.min(clause.end, incomeHit.index + incomeHit.spoken.length + 32),
  );
  return ANNUAL_CUE.test(nearby);
}

function turnoverLooksAnnual(text: string, turnoverHit?: AmountHit): boolean {
  if (!turnoverHit) return !( /(?:per month|monthly|a month|महीने|mahine)/i.test(text) && TURNOVER_CUE.test(text));
  const clause = clauseBounds(text, turnoverHit.index);
  const nearby = text.slice(
    Math.max(clause.start, turnoverHit.index - 48),
    Math.min(clause.end, turnoverHit.index + turnoverHit.spoken.length + 32),
  );
  if (/(?:per month|monthly|a month|महीने|mahine)/i.test(nearby) && !ANNUAL_CUE.test(nearby)) return false;
  return true;
}

export function extractClassifiedFinancialFacts(text: string): ClassifiedFinancialFacts {
  const hits = collectAmountHits(text);
  const next: ClassifiedFinancialFacts = {};
  const incomeValue = uniqueFieldValue(hits, "monthlyIncome");
  const turnoverValue = uniqueFieldValue(hits, "annualTurnover");
  const fundingValue = uniqueFieldValue(hits, "additionalFunding");
  const emiValue = uniqueFieldValue(hits, "monthlyEmi");
  const outstandingValue = uniqueFieldValue(hits, "outstanding");
  const unknownHits = hits.filter((hit) => hit.field === "unknown");

  if (incomeValue === "ambiguous") {
    next.ambiguousIncome = true;
  } else if (typeof incomeValue === "number") {
    const incomeHit = hits.find((hit) => hit.field === "monthlyIncome");
    next.monthlyIncome = incomeLooksAnnual(text, incomeHit) ? Math.round(incomeValue / 12) : incomeValue;
  }

  if (turnoverValue === "ambiguous") {
    next.ambiguousTurnover = true;
  } else if (typeof turnoverValue === "number") {
    const turnoverHit = hits.find((hit) => hit.field === "annualTurnover");
    next.annualTurnover = turnoverLooksAnnual(text, turnoverHit) ? turnoverValue : Math.round(turnoverValue * 12);
  }

  if (fundingValue === "ambiguous") {
    if (CORRECTION_CUE.test(text)) {
      const fundingHits = hits.filter((hit) => hit.field === "additionalFunding");
      const latest = fundingHits[fundingHits.length - 1];
      if (latest) next.additionalFunding = latest.value;
    } else {
      next.ambiguousFunding = true;
    }
  } else if (typeof fundingValue === "number") {
    next.additionalFunding = fundingValue;
  }

  if (
    next.additionalFunding == null &&
    !next.ambiguousFunding &&
    unknownHits.length === 1 &&
    hits.length === 1 &&
    FUNDING_CUE.test(text) &&
    !INCOME_CUE.test(text) &&
    !TURNOVER_CUE.test(text) &&
    !EMI_CUE.test(text) &&
    !OUTSTANDING_CUE.test(text)
  ) {
    next.additionalFunding = unknownHits[0]?.value;
  }

  if (
    next.monthlyIncome == null &&
    unknownHits.length === 1 &&
    hits.length === 1 &&
    INCOME_CUE.test(text) &&
    !TURNOVER_CUE.test(text) &&
    !FUNDING_CUE.test(text)
  ) {
    const value = unknownHits[0]?.value;
    if (value != null) {
      next.monthlyIncome = incomeLooksAnnual(text) ? Math.round(value / 12) : value;
    }
  }

  if (
    next.additionalFunding == null &&
    !next.ambiguousFunding &&
    CORRECTION_CUE.test(text) &&
    unknownHits.length === 1 &&
    hits.filter((hit) => hit.field === "monthlyIncome" || hit.field === "annualTurnover" || hit.field === "monthlyEmi" || hit.field === "outstanding")
      .length === 0
  ) {
    next.additionalFunding = unknownHits[0]?.value;
  }

  const topUpHit = hits.find((hit) => TOP_UP_CUE.test(text.slice(Math.max(0, hit.index - 28), hit.index + hit.spoken.length)));
  if (
    next.additionalFunding == null &&
    !next.ambiguousFunding &&
    typeof outstandingValue === "number" &&
    topUpHit &&
    topUpHit.value !== outstandingValue
  ) {
    next.additionalFunding = outstandingValue + topUpHit.value;
  }

  if (typeof emiValue === "number" || typeof outstandingValue === "number") {
    next.loans = [
      {
        lender: null,
        monthlyEmi: typeof emiValue === "number" ? emiValue : null,
        roiPercent: null,
        outstanding: typeof outstandingValue === "number" ? outstandingValue : null,
        remainingTenureMonths: null,
      },
    ];
    next.hasExistingLoans = true;
  }

  return next;
}
