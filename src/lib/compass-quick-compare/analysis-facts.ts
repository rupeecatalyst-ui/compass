/**
 * Selective Sarthi analysis proposals.
 * OpenAI may propose facts. Catalyst One validates before persistence.
 */

import { extractClassifiedFinancialFacts, parseMoneyAmount, parseSpokenAmountToken } from "@/lib/compass-quick-compare/financial-amount-facts";
import { extractNaturalFacts } from "@/lib/compass-quick-compare/conversation";
import { resolveCityAnswer } from "@/lib/compass-quick-compare/onboarding";
import type { QuickCompareProfile } from "@/types/compass-quick-compare";

export type SarthiAnalysisProposal = {
  requestedLoanAmount?: number | null;
  annualTurnover?: number | null;
  annualIncome?: number | null;
  monthlyIncome?: number | null;
  monthlyEmi?: number | null;
  outstanding?: number | null;
  employmentType?: "salaried" | "self-employed" | null;
  businessNature?: string | null;
  city?: string | null;
  intent?: string | null;
  correction?: boolean | null;
};

export type AuthorizedSarthiFacts = {
  additionalFunding?: number;
  annualTurnover?: number;
  monthlyIncome?: number;
  monthlyEmi?: number;
  outstanding?: number;
  employmentType?: "salaried" | "self-employed";
  businessNature?: string;
  city?: string;
  cityId?: string;
  cityState?: string;
  pendingPeriod?: "income" | "turnover";
};

const CORRECTION_CUE =
  /\b(actually|correction|correct that|change|changed|update|instead|switch|galat|wrong|nahi,?)\b|असल में|दरअसल/i;
const TURNOVER_CUE = /turnover|टर्नओवर|karobar|कारोबार/i;
const INCOME_CUE = /income|salary|earn|सैलरी|वेतन|आय|कमाई|kamai/i;
const COMPLEX_INTENT =
  /manufactur|business is|self[-\s]?employed|correction|instead|actually|mixed|both|and income|and turnover/i;

function spokenAmounts(text: string): number[] {
  const values = new Set<number>();
  const pattern = /(?:₹|rs\.?\s*)?(\d[\d,]*(?:\.\d+)?)\s*(crores?|cr|करोड़|lakhs?|lacs?|लाख|l)?/gi;
  for (const match of text.matchAll(pattern)) {
    const token = match[2] ? `${match[1]}${match[2]}` : match[1];
    const value = parseMoneyAmount(token);
    if (value != null && value > 0) values.add(value);
  }
  const spoken = parseSpokenAmountToken(text);
  if (spoken != null && spoken > 0) values.add(spoken);
  return [...values];
}

function matchesSpokenAmount(proposed: number, spoken: number[]): boolean {
  return spoken.some((value) => value === proposed || value * 12 === proposed || Math.round(value / 12) === proposed);
}

function asPositiveNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) return Math.round(value);
  if (typeof value === "string") {
    const parsed = parseMoneyAmount(value) ?? Number(value.replace(/[₹,\s]/g, ""));
    return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : null;
  }
  return null;
}

export function shouldInvokeSarthiAnalysis(text: string): boolean {
  const facts = extractClassifiedFinancialFacts(text);
  const natural = extractNaturalFacts(text);
  const amounts = spokenAmounts(text);
  const multiFact = amounts.length >= 2;
  const mixedTurnoverIncome = TURNOVER_CUE.test(text) && INCOME_CUE.test(text);
  const ambiguous = Boolean(facts.ambiguousFunding || facts.ambiguousIncome || facts.ambiguousTurnover);
  const correction = CORRECTION_CUE.test(text);
  const complex = COMPLEX_INTENT.test(text) && amounts.length >= 1;
  const turnoverWrittenAsIncome =
    TURNOVER_CUE.test(text) && natural.monthlyIncome != null && natural.annualTurnover == null;
  const unlabeledMulti = amounts.length >= 2 && natural.additionalFunding == null && natural.monthlyIncome == null;
  return multiFact || mixedTurnoverIncome || ambiguous || correction || complex || turnoverWrittenAsIncome || unlabeledMulti;
}

export function parseSarthiAnalysisProposal(text: string): SarthiAnalysisProposal | null {
  const trimmed = text.trim().replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const employment =
      parsed.employmentType === "salaried" || parsed.employmentType === "self-employed" ? parsed.employmentType : null;
    return {
      requestedLoanAmount: asPositiveNumber(parsed.requestedLoanAmount),
      annualTurnover: asPositiveNumber(parsed.annualTurnover),
      annualIncome: asPositiveNumber(parsed.annualIncome),
      monthlyIncome: asPositiveNumber(parsed.monthlyIncome),
      monthlyEmi: asPositiveNumber(parsed.monthlyEmi),
      outstanding: asPositiveNumber(parsed.outstanding),
      employmentType: employment,
      businessNature: typeof parsed.businessNature === "string" ? parsed.businessNature.trim().slice(0, 80) : null,
      city: typeof parsed.city === "string" ? parsed.city.trim().slice(0, 80) : null,
      intent: typeof parsed.intent === "string" ? parsed.intent.trim().slice(0, 160) : null,
      correction: parsed.correction === true,
    };
  } catch {
    return null;
  }
}

export function authorizeSarthiAnalysisProposal(input: {
  utterance: string;
  proposal: SarthiAnalysisProposal;
  profile: QuickCompareProfile;
}): AuthorizedSarthiFacts {
  const spoken = spokenAmounts(input.utterance);
  const deterministic = extractNaturalFacts(input.utterance);
  const next: AuthorizedSarthiFacts = {};
  const turnoverMentioned = TURNOVER_CUE.test(input.utterance);
  const incomeMentioned = INCOME_CUE.test(input.utterance);

  const loan = input.proposal.requestedLoanAmount;
  if (loan != null && matchesSpokenAmount(loan, spoken)) next.additionalFunding = loan;
  else if (deterministic.additionalFunding != null) next.additionalFunding = deterministic.additionalFunding;

  const turnover = input.proposal.annualTurnover;
  if (turnover != null && turnoverMentioned && matchesSpokenAmount(turnover, spoken)) {
    next.annualTurnover = turnover;
  } else if (deterministic.annualTurnover != null) {
    next.annualTurnover = deterministic.annualTurnover;
  }

  let monthlyIncome: number | null = null;
  if (input.proposal.monthlyIncome != null && matchesSpokenAmount(input.proposal.monthlyIncome, spoken)) {
    monthlyIncome = input.proposal.monthlyIncome;
  } else if (input.proposal.annualIncome != null && matchesSpokenAmount(input.proposal.annualIncome, spoken)) {
    monthlyIncome = Math.round(input.proposal.annualIncome / 12);
  } else if (deterministic.monthlyIncome != null) {
    monthlyIncome = deterministic.monthlyIncome;
  }
  if (monthlyIncome != null && turnoverMentioned && !incomeMentioned) {
    monthlyIncome = null;
  }
  if (monthlyIncome != null && next.annualTurnover != null && monthlyIncome === next.annualTurnover) {
    monthlyIncome = null;
  }
  if (monthlyIncome != null && incomeMentioned) next.monthlyIncome = monthlyIncome;

  const emi = input.proposal.monthlyEmi ?? deterministic.loans?.[0]?.monthlyEmi ?? null;
  if (emi != null && (matchesSpokenAmount(emi, spoken) || deterministic.loans?.[0]?.monthlyEmi === emi)) {
    next.monthlyEmi = emi;
  }
  const outstanding = input.proposal.outstanding ?? deterministic.loans?.[0]?.outstanding ?? null;
  if (outstanding != null && (matchesSpokenAmount(outstanding, spoken) || deterministic.loans?.[0]?.outstanding === outstanding)) {
    next.outstanding = outstanding;
  }

  if (input.proposal.employmentType) next.employmentType = input.proposal.employmentType;
  else if (deterministic.employmentType === "salaried" || deterministic.employmentType === "self-employed") {
    next.employmentType = deterministic.employmentType;
  }

  if (input.proposal.businessNature) next.businessNature = input.proposal.businessNature;
  const city = resolveCityAnswer(input.proposal.city || input.utterance);
  if (city) {
    next.city = city.city;
    next.cityId = city.cityId;
    next.cityState = city.cityState;
  }

  const annualIncomeAmbiguous =
    incomeMentioned &&
    next.monthlyIncome == null &&
    spoken.length > 0 &&
    !/(?:a year|per year|annual|monthly|a month|per month|महीने|सालाना)/i.test(input.utterance);
  if (annualIncomeAmbiguous) next.pendingPeriod = "income";
  return next;
}

export function applyAuthorizedSarthiFacts(profile: QuickCompareProfile, facts: AuthorizedSarthiFacts): QuickCompareProfile {
  const next = { ...profile, loans: [...profile.loans], cards: [...profile.cards] };
  if (facts.additionalFunding != null) next.additionalFunding = facts.additionalFunding;
  if (facts.annualTurnover != null) next.annualTurnover = facts.annualTurnover;
  if (facts.monthlyIncome != null) next.monthlyIncome = facts.monthlyIncome;
  if (facts.employmentType && !next.employmentType) next.employmentType = facts.employmentType;
  if (facts.businessNature) next.businessNature = facts.businessNature;
  if (facts.cityId && !next.cityId) {
    next.city = facts.city ?? next.city;
    next.cityId = facts.cityId;
    next.cityState = facts.cityState ?? next.cityState;
  }
  if (facts.monthlyEmi != null || facts.outstanding != null) {
    next.hasExistingLoans = true;
    next.loans = [
      {
        lender: next.loans[0]?.lender ?? null,
        monthlyEmi: facts.monthlyEmi ?? next.loans[0]?.monthlyEmi ?? null,
        roiPercent: next.loans[0]?.roiPercent ?? null,
        outstanding: facts.outstanding ?? next.loans[0]?.outstanding ?? null,
        remainingTenureMonths: next.loans[0]?.remainingTenureMonths ?? null,
      },
    ];
  }
  return next;
}

export function sarthiAnalysisExtractPrompt(utterance: string, profile: QuickCompareProfile): string {
  return [
    "Extract proposed customer loan facts as JSON only.",
    "Use null for unknown values. Do not invent amounts, lenders, rates, eligibility or approvals.",
    "Turnover is not income. Keep annualTurnover separate from annualIncome and monthlyIncome.",
    "Amounts must be rupee numbers matching figures in the customer message.",
    `Confirmed context: ${JSON.stringify({
      product: profile.requestedLaunchProduct,
      additionalFunding: profile.additionalFunding,
      monthlyIncome: profile.monthlyIncome,
      annualTurnover: profile.annualTurnover ?? null,
      city: profile.city,
    })}`,
    `Customer message: ${utterance}`,
  ].join(" ");
}

export function sarthiContinuitySummaryPrompt(input: {
  summary?: string | null;
  facts: Record<string, unknown>;
  olderMessages: string[];
}): string {
  return [
    "Summarise the older loan conversation for continuity.",
    "Keep confirmed amounts, product, city, corrections and outstanding questions.",
    "Do not invent lenders, rates, eligibility or approvals.",
    `Prior summary: ${input.summary ?? "none"}`,
    `Confirmed facts: ${JSON.stringify(input.facts)}`,
    `Older messages: ${input.olderMessages.join(" | ").slice(0, 1800)}`,
  ].join(" ");
}

export function shouldSummarizeSarthiContext(input: {
  messageCount: number;
  promptTokens: number;
  completionTokens: number;
  maxSessionTokens: number;
}): boolean {
  const used = input.promptTokens + input.completionTokens;
  return input.messageCount > 12 || used >= Math.round(input.maxSessionTokens * 0.7);
}

export function liveSarthiAiAllowed(input: {
  openaiCalls: number;
  maxCalls: number;
  spendToday: number;
  dailyBudget: number;
}): boolean {
  return input.openaiCalls < input.maxCalls && input.spendToday < input.dailyBudget;
}
