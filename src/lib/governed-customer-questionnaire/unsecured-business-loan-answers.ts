import { resolveCityMasterIdentity } from "@/lib/compass-customer-gateway/public-programme-match";
import {
  emptyFoundationFacts,
  explicitlyUnknownFact,
  knownFact,
  notApplicableFact,
  type FoundationCustomerFacts,
} from "@/lib/lender-policy-evaluation/facts";
import { compareMoney } from "@/lib/lender-policy-evaluation/funding";
import type { PublicCibilAnswer } from "@/lib/governed-customer-questionnaire/cibil-band";
import type { AnswerBag } from "@/lib/governed-customer-questionnaire/personal-loan-answers";
import { unsecuredBusinessLoanJourneyDraft } from "@/lib/governed-customer-questionnaire/unsecured-business-loan-draft";
import { applyInitialResidentScope } from "@/lib/governed-customer-questionnaire/initial-programme-scope";
import { UNSECURED_BUSINESS_LOAN_PUBLIC_DISCOVERY } from "@/lib/unsecured-business-loan-assessment/calculate";

export type { AnswerBag };

export type ExistingBusinessLoan = { id: string; lenderId: string; originalAmount: string };

export type UnsecuredBusinessLoanAnswerResult =
  | { ok: false; errors: string[] }
  | {
      ok: true;
      facts: FoundationCustomerFacts;
      firstTimeBorrower: boolean;
      cibilBand: PublicCibilAnswer;
      existingLoans: ExistingBusinessLoan[];
      captured: Record<string, string>;
    };

function text(bag: AnswerBag, key: string): string {
  const value = bag[key];
  if (value == null || typeof value === "boolean") return "";
  return String(value).trim();
}

function wholeNumber(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  return Number(raw);
}

function exactRupees(raw: string): string | null {
  const normalised = raw.replace(/,/g, "").replace(/\.00$/, "");
  if (!/^\d+$/.test(normalised)) return null;
  return `${normalised}.00`;
}

export function unsecuredBusinessLoanFieldVisible(fieldId: string, bag: AnswerBag): boolean {
  const field = unsecuredBusinessLoanJourneyDraft().fields.find((item) => item.fieldId === fieldId);
  const condition = field?.visibleWhen;
  if (!condition) return true;
  if (condition.op === "equals") return text(bag, condition.fieldId ?? "") === String(condition.value ?? "");
  if (condition.op === "or") {
    return condition.conditions.some((child) => child.op === "equals" && text(bag, child.fieldId ?? "") === String(child.value ?? ""));
  }
  return false;
}

function parseLoans(raw: string): ExistingBusinessLoan[] | null {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return null;
    const loans: ExistingBusinessLoan[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") return null;
      const row = item as Record<string, unknown>;
      const lenderId = String(row.lenderId ?? "").trim();
      const amount = exactRupees(String(row.originalAmount ?? ""));
      const id = String(row.id ?? "").trim() || `loan-${loans.length + 1}`;
      if (!lenderId || !amount || amount === "0.00") return null;
      loans.push({ id, lenderId, originalAmount: amount });
    }
    return loans;
  } catch {
    return null;
  }
}

export function validateUnsecuredBusinessLoanAnswers(
  bag: AnswerBag,
  mode: "partial" | "complete",
): UnsecuredBusinessLoanAnswerResult {
  const errors: string[] = [];
  const draft = unsecuredBusinessLoanJourneyDraft();
  for (const field of draft.fields) {
    const value = text(bag, field.fieldId);
    if (!value) continue;
    if (!unsecuredBusinessLoanFieldVisible(field.fieldId, bag)) {
      errors.push(`CONDITIONAL_ANSWER_CONTRADICTION:${field.fieldId}`);
      continue;
    }
    if (field.fieldType !== "repeatable_group" && field.options?.length && !field.options.some((option) => option.value === value)) {
      errors.push(`INVALID_OPTION:${field.fieldId}`);
    }
  }
  const loansRaw = text(bag, "existingBusinessLoans");
  const loans = loansRaw ? parseLoans(loansRaw) : [];
  if (loansRaw && loans == null) errors.push("EXISTING_LOAN_INVALID");
  if (text(bag, "hasExistingBusinessLoans") === "no" && loans && loans.length > 0) {
    errors.push("FRESH_PROFILE_CONTRADICTS_EXISTING_LOAN");
  }
  if (text(bag, "hasExistingBusinessLoans") === "yes" && text(bag, "repaymentHistory") === "no_existing_loans") {
    errors.push("FIRST_TIME_CONTRADICTS_EXISTING_LOAN");
  }
  const vintageRaw = text(bag, "businessVintageYears");
  const vintage = vintageRaw ? wholeNumber(vintageRaw) : null;
  if (vintageRaw && vintage == null) errors.push("VINTAGE_INVALID");
  const cityRaw = text(bag, "businessCity");
  const city = cityRaw ? resolveCityMasterIdentity(cityRaw) : null;
  if (cityRaw && !city) errors.push("CITY_NOT_IN_MASTER");
  const turnover = text(bag, "annualTurnover") ? exactRupees(text(bag, "annualTurnover")) : null;
  if (text(bag, "annualTurnover") && (!turnover || turnover === "0.00")) errors.push("AMOUNT_INVALID:annualTurnover");
  const funding = text(bag, "fundingRequirement") ? exactRupees(text(bag, "fundingRequirement")) : null;
  if (text(bag, "fundingRequirement") && (!funding || funding === "0.00")) errors.push("AMOUNT_INVALID:fundingRequirement");
  if (funding) {
    const low = compareMoney(funding, UNSECURED_BUSINESS_LOAN_PUBLIC_DISCOVERY.min);
    const high = compareMoney(funding, UNSECURED_BUSINESS_LOAN_PUBLIC_DISCOVERY.max);
    if (low == null || high == null || low < 0 || high > 0) errors.push("OUTSIDE_PUBLIC_DISCOVERY_RANGE");
  }
  if (mode === "complete") {
    for (const field of draft.fields) {
      if (!field.required || field.purpose === "identity") continue;
      if (!unsecuredBusinessLoanFieldVisible(field.fieldId, bag)) continue;
      if (!text(bag, field.fieldId)) errors.push(`MISSING_REQUIRED:${field.fieldId}`);
    }
    if (text(bag, "hasExistingBusinessLoans") === "yes" && (!loans || loans.length === 0)) {
      errors.push("MISSING_REQUIRED:existingBusinessLoans");
    }
    if (!text(bag, "mobile") || !text(bag, "displayName")) errors.push("MISSING_IDENTITY");
  }
  if (errors.length || loans == null) return { ok: false, errors: [...new Set(errors.length ? errors : ["EXISTING_LOAN_INVALID"])] };

  const bandRaw = text(bag, "cibilBand");
  const cibilBand: PublicCibilAnswer =
    bandRaw === "not_known" || bandRaw === "band_750_plus" || bandRaw === "band_700_749" || bandRaw === "band_650_699" || bandRaw === "band_below_650"
      ? bandRaw
      : "missing";
  const facts = emptyFoundationFacts();
  const constitution = text(bag, "businessConstitution");
  if (constitution === "individual") facts.employmentType = knownFact("self-employed-professional");
  else if (constitution) facts.employmentType = knownFact("self-employed-business");
  if (constitution) facts.legalConstitution = knownFact(constitution);
  if (text(bag, "natureOfBusiness")) facts.natureOfBusiness = knownFact(text(bag, "natureOfBusiness"));
  if (vintage != null) facts.businessVintageMonths = knownFact(vintage * 12);
  if (turnover) facts.annualTurnover = knownFact(turnover);
  if (city) {
    facts.geographyCity = knownFact(city.id);
    facts.geographyState = knownFact(city.stateCode);
  }
  if (funding) facts.requestedAmount = knownFact(funding);
  facts.transactionType = knownFact("fresh");
  facts.outstandingPrincipal = notApplicableFact();
  facts.existingLender = notApplicableFact();
  facts.requestedAdditionalFunding = notApplicableFact();
  if (cibilBand === "not_known") facts.cibilScore = explicitlyUnknownFact();
  const repayment = text(bag, "repaymentHistory");
  const firstTimeBorrower = text(bag, "hasExistingBusinessLoans") === "no" && repayment === "no_existing_loans";
  if (firstTimeBorrower) facts.repaymentHistory = notApplicableFact();
  else if (repayment) facts.repaymentHistory = knownFact(repayment);
  if (!unsecuredBusinessLoanFieldVisible("delayedEmiCount", bag)) facts.delayedEmiCount = notApplicableFact();
  else if (text(bag, "delayedEmiCount")) facts.delayedEmiCount = knownFact(text(bag, "delayedEmiCount"));
  applyInitialResidentScope(facts);
  return {
    ok: true,
    facts,
    firstTimeBorrower,
    cibilBand,
    existingLoans: loans,
    captured: loansRaw ? { existingBusinessLoans: loansRaw } : {},
  };
}
