import { resolveCityMasterIdentity } from "@/lib/compass-customer-gateway/public-programme-match";
import {
  emptyFoundationFacts,
  explicitlyUnknownFact,
  knownFact,
  missingFact,
  notApplicableFact,
  type FoundationCustomerFacts,
} from "@/lib/lender-policy-evaluation/facts";
import { compareMoney } from "@/lib/lender-policy-evaluation/funding";
import { PERSONAL_LOAN_PUBLIC_DISCOVERY } from "@/lib/personal-loan-assessment";
import type { PublicCibilAnswer } from "@/lib/governed-customer-questionnaire/cibil-band";
import {
  PERSONAL_LOAN_PUBLIC_EMPLOYMENT_HIDDEN,
  personalLoanJourneyDraft,
} from "@/lib/governed-customer-questionnaire/personal-loan-draft";
import { applyInitialResidentScope } from "@/lib/governed-customer-questionnaire/initial-programme-scope";

export type AnswerBag = Record<string, string | number | boolean | null | undefined>;

export type PersonalLoanAnswerResult =
  | { ok: false; errors: string[] }
  | {
      ok: true;
      facts: FoundationCustomerFacts;
      firstTimeBorrower: boolean;
      cibilBand: PublicCibilAnswer;
      captured: Record<string, string>;
    };

function text(bag: AnswerBag, key: string): string {
  const value = bag[key];
  if (value == null || typeof value === "boolean") return "";
  return String(value).trim();
}

export const PERSONAL_LOAN_SALARIED_SCOPE_FIELD_ID = "salariedScopeConfirmation";

function wholeNumber(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  return Number(raw);
}

/** Years, optionally fractional, that land on a whole number of months. */
export function experienceMonthsFromYears(raw: string): number | null {
  if (!/^\d+(\.\d{1,4})?$/.test(raw)) return null;
  const months = Number(raw) * 12;
  const whole = Math.round(months);
  return Math.abs(months - whole) < 0.01 ? whole : null;
}

function exactRupees(raw: string): string | null {
  const normalised = raw.replace(/,/g, "").replace(/\.00$/, "");
  if (!/^\d+$/.test(normalised)) return null;
  return `${normalised}.00`;
}

export function personalLoanFieldVisible(fieldId: string, bag: AnswerBag): boolean {
  const field = personalLoanJourneyDraft().fields.find((item) => item.fieldId === fieldId);
  const condition = field?.visibleWhen;
  if (!condition) return true;
  if (condition.op === "equals") return text(bag, condition.fieldId ?? "") === String(condition.value ?? "");
  if (condition.op === "or") {
    return condition.conditions.some(
      (child) => child.op === "equals" && text(bag, child.fieldId ?? "") === String(child.value ?? ""),
    );
  }
  return false;
}

/** Drop answers whose parent no longer makes them visible. */
export function clearPersonalLoanConditionalAnswers(bag: AnswerBag): AnswerBag {
  const next: AnswerBag = { ...bag };
  let changed = true;
  while (changed) {
    changed = false;
    for (const field of personalLoanJourneyDraft().fields) {
      if (personalLoanFieldVisible(field.fieldId, next)) continue;
      if (text(next, field.fieldId)) {
        delete next[field.fieldId];
        changed = true;
      }
    }
  }
  return next;
}

export function validatePersonalLoanAnswers(bag: AnswerBag, mode: "partial" | "complete"): PersonalLoanAnswerResult {
  const errors: string[] = [];
  const draft = personalLoanJourneyDraft();
  for (const field of draft.fields) {
    const value = text(bag, field.fieldId);
    if (!value) continue;
    if (!personalLoanFieldVisible(field.fieldId, bag)) {
      errors.push(`CONDITIONAL_ANSWER_CONTRADICTION:${field.fieldId}`);
      continue;
    }
    if (field.options?.length && !field.options.some((option) => option.value === value)) {
      errors.push(`INVALID_OPTION:${field.fieldId}`);
    }
  }

  const totalYears = text(bag, "totalWorkExperienceYears");
  const currentYears = text(bag, "currentOrganisationExperienceYears");
  const total = totalYears ? experienceMonthsFromYears(totalYears) : null;
  const current = currentYears ? experienceMonthsFromYears(currentYears) : null;
  const scope = text(bag, PERSONAL_LOAN_SALARIED_SCOPE_FIELD_ID);
  if (scope && scope !== "yes" && scope !== "no") errors.push(`INVALID_OPTION:${PERSONAL_LOAN_SALARIED_SCOPE_FIELD_ID}`);
  if (totalYears && total == null) errors.push("EXPERIENCE_INVALID");
  if (currentYears && current == null) errors.push("EXPERIENCE_INVALID");
  if (total != null && current != null && current > total) errors.push("CURRENT_EXPERIENCE_EXCEEDS_TOTAL");

  const emiRaw = text(bag, "existingMonthlyEmi");
  const emi = emiRaw ? exactRupees(emiRaw) : null;
  if (emiRaw && emi == null) errors.push("AMOUNT_INVALID:existingMonthlyEmi");
  if (text(bag, "repaymentHistory") === "no_existing_loans" && emi != null && emi !== "0.00") {
    errors.push("FIRST_TIME_CONTRADICTS_EXISTING_EMI");
  }

  const cityRaw = text(bag, "residenceCity");
  const city = cityRaw ? resolveCityMasterIdentity(cityRaw) : null;
  if (cityRaw && !city) errors.push("CITY_NOT_IN_MASTER");

  const ageRaw = text(bag, "ageYears");
  const age = ageRaw ? wholeNumber(ageRaw) : null;
  if (ageRaw && (age == null || age < 1)) errors.push("AGE_INVALID");

  const salaryRaw = text(bag, "netMonthlySalary");
  const salary = salaryRaw ? exactRupees(salaryRaw) : null;
  if (salaryRaw && (salary == null || salary === "0.00")) errors.push("AMOUNT_INVALID:netMonthlySalary");

  const fundingRaw = text(bag, "fundingRequirement");
  const funding = fundingRaw ? exactRupees(fundingRaw) : null;
  if (fundingRaw && (funding == null || funding === "0.00")) errors.push("AMOUNT_INVALID:fundingRequirement");
  if (funding && outsideDiscovery(funding, PERSONAL_LOAN_PUBLIC_DISCOVERY.min, PERSONAL_LOAN_PUBLIC_DISCOVERY.max)) {
    errors.push("OUTSIDE_PUBLIC_DISCOVERY_RANGE");
  }

  if (mode === "complete") {
    for (const field of draft.fields) {
      if (!field.required || field.purpose !== "recommendation") continue;
      if (!personalLoanFieldVisible(field.fieldId, bag)) continue;
      if (!text(bag, field.fieldId)) errors.push(`MISSING_REQUIRED:${field.fieldId}`);
    }
    if (!text(bag, "mobile") || !text(bag, "displayName")) errors.push("MISSING_IDENTITY");
  }

  if (errors.length) return { ok: false, errors: [...new Set(errors)] };

  const bandRaw = text(bag, "cibilBand");
  const cibilBand: PublicCibilAnswer =
    bandRaw === "not_known" || bandRaw === "band_750_plus" || bandRaw === "band_700_749" || bandRaw === "band_650_699" || bandRaw === "band_below_650"
      ? bandRaw
      : "missing";

  const facts = emptyFoundationFacts();
  facts.employmentType = knownFact(PERSONAL_LOAN_PUBLIC_EMPLOYMENT_HIDDEN);
  facts.transactionType = knownFact("fresh");
  if (age != null) facts.ageYears = knownFact(age);
  const organisation = text(bag, "organisationType");
  if (organisation) facts.organisationClassification = knownFact(organisation);
  if (total != null) facts.totalWorkExperienceMonths = knownFact(total);
  if (current != null) facts.currentOrganisationExperienceMonths = knownFact(current);
  if (salary) facts.monthlyIncome = knownFact(salary);
  if (city) {
    facts.geographyCity = knownFact(city.id);
    facts.geographyState = knownFact(city.stateCode);
  }
  if (funding) facts.requestedAmount = knownFact(funding);
  if (emiRaw) facts.existingMonthlyObligations = emi ? knownFact(emi) : missingFact();
  if (cibilBand === "not_known") facts.cibilScore = explicitlyUnknownFact();
  else facts.cibilScore = missingFact();

  const repayment = text(bag, "repaymentHistory");
  const firstTimeBorrower = repayment === "no_existing_loans" && emi === "0.00";
  if (firstTimeBorrower) facts.repaymentHistory = notApplicableFact();
  else if (repayment) facts.repaymentHistory = knownFact(repayment);

  const residence = text(bag, "residenceAccommodation");
  if (residence) facts.residenceClassification = knownFact(residence);
  if (!personalLoanFieldVisible("delayedEmiCount", bag)) facts.delayedEmiCount = notApplicableFact();
  else if (text(bag, "delayedEmiCount")) facts.delayedEmiCount = knownFact(text(bag, "delayedEmiCount"));
  applyInitialResidentScope(facts, "individual");

  const captured: Record<string, string> = {};
  if (residence) captured.residenceAccommodation = residence;
  if (facts.delayedEmiCount.state === "known" && facts.delayedEmiCount.value) {
    captured.delayedEmiCount = facts.delayedEmiCount.value;
  }
  return { ok: true, facts, firstTimeBorrower, cibilBand, captured };
}

function outsideDiscovery(amount: string, minimum: string, maximum: string): boolean {
  const low = compareMoney(amount, minimum);
  const high = compareMoney(amount, maximum);
  return low == null || high == null || low < 0 || high > 0;
}
