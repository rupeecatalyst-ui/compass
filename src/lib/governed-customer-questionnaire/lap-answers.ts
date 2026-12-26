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
import { LAP_PUBLIC_DISCOVERY } from "@/lib/lap-assessment";
import { addMoney } from "@/lib/published-programme-funding/exact";
import type { PublicCibilAnswer } from "@/lib/governed-customer-questionnaire/cibil-band";
import { lapJourneyDraft } from "@/lib/governed-customer-questionnaire/lap-draft";
import type { AnswerBag } from "@/lib/governed-customer-questionnaire/personal-loan-answers";
import { applyInitialResidentScope } from "@/lib/governed-customer-questionnaire/initial-programme-scope";
import { evaluateJourneyCondition } from "@/lib/product-journey/publication";

export type { AnswerBag };

export type LapTransaction = "fresh" | "balance_transfer" | "balance_transfer_top_up";

export type LapAnswerResult =
  | { ok: false; errors: string[] }
  | {
      ok: true;
      facts: FoundationCustomerFacts;
      firstTimeBorrower: boolean;
      cibilBand: PublicCibilAnswer;
      transaction: LapTransaction | null;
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

export function lapFieldVisible(fieldId: string, bag: AnswerBag): boolean {
  const field = lapJourneyDraft().fields.find((item) => item.fieldId === fieldId);
  return evaluateJourneyCondition(field?.visibleWhen, bag);
}

export function clearLapConditionalAnswers(bag: AnswerBag): AnswerBag {
  const next: AnswerBag = { ...bag };
  let changed = true;
  while (changed) {
    changed = false;
    for (const field of lapJourneyDraft().fields) {
      if (lapFieldVisible(field.fieldId, next)) continue;
      if (text(next, field.fieldId)) {
        delete next[field.fieldId];
        changed = true;
      }
    }
  }
  return next;
}

const TAKEOVER_FIELDS = ["currentLendingInstitution", "outstandingLoanAmount", "fundingIntent", "additionalFunding"];

export function validateLapAnswers(bag: AnswerBag, mode: "partial" | "complete"): LapAnswerResult {
  const errors: string[] = [];
  const draft = lapJourneyDraft();
  for (const field of draft.fields) {
    const value = text(bag, field.fieldId);
    if (!value) continue;
    if (!lapFieldVisible(field.fieldId, bag)) {
      errors.push(`CONDITIONAL_ANSWER_CONTRADICTION:${field.fieldId}`);
      continue;
    }
    if (field.options?.length && !field.options.some((option) => option.value === value)) {
      errors.push(`INVALID_OPTION:${field.fieldId}`);
    }
  }

  const mortgage = text(bag, "existingMortgage");
  if (mortgage === "no" && TAKEOVER_FIELDS.some((fieldId) => text(bag, fieldId))) {
    errors.push("FRESH_LAP_CONTRADICTS_MORTGAGE");
  }
  if (mortgage === "yes" && text(bag, "freshFunding")) errors.push("MORTGAGED_LAP_CONTRADICTS_FRESH_FUNDING");
  if (mortgage === "yes" && text(bag, "repaymentHistory") === "no_existing_loans") {
    errors.push("FIRST_TIME_CONTRADICTS_MORTGAGE");
  }

  const vintageRaw = text(bag, "businessVintageYears");
  const vintage = vintageRaw ? wholeNumber(vintageRaw) : null;
  if (vintageRaw && vintage == null) errors.push("VINTAGE_INVALID");

  const cityRaw = text(bag, "propertyCity");
  const city = cityRaw ? resolveCityMasterIdentity(cityRaw) : null;
  if (cityRaw && !city) errors.push("CITY_NOT_IN_MASTER");

  const turnover = text(bag, "annualTurnover") ? exactRupees(text(bag, "annualTurnover")) : null;
  const propertyValue = text(bag, "propertyMarketValue") ? exactRupees(text(bag, "propertyMarketValue")) : null;
  const outstanding = text(bag, "outstandingLoanAmount") ? exactRupees(text(bag, "outstandingLoanAmount")) : null;
  const additional = text(bag, "additionalFunding") ? exactRupees(text(bag, "additionalFunding")) : null;
  const fresh = text(bag, "freshFunding") ? exactRupees(text(bag, "freshFunding")) : null;
  for (const [key, amount] of [
    ["annualTurnover", turnover],
    ["propertyMarketValue", propertyValue],
    ["outstandingLoanAmount", outstanding],
    ["additionalFunding", additional],
    ["freshFunding", fresh],
  ] as const) {
    if (text(bag, key) && (!amount || amount === "0.00")) errors.push(`AMOUNT_INVALID:${key}`);
  }

  if (mode === "complete") {
    for (const field of draft.fields) {
      if (field.purpose === "identity") continue;
      if (!lapFieldVisible(field.fieldId, bag)) continue;
      const required =
        Boolean(field.required) ||
        (field.requiredWhen ? evaluateJourneyCondition(field.requiredWhen, bag) : false);
      if (!required) continue;
      if (!text(bag, field.fieldId)) errors.push(`MISSING_REQUIRED:${field.fieldId}`);
    }
    if (!text(bag, "mobile") || !text(bag, "displayName")) errors.push("MISSING_IDENTITY");
  }

  if (errors.length) return { ok: false, errors: [...new Set(errors)] };

  const intent = text(bag, "fundingIntent");
  const transaction: LapTransaction | null =
    mortgage === "no" ? "fresh"
    : intent === "balance_transfer" || intent === "balance_transfer_top_up" ? intent
    : null;

  const bandRaw = text(bag, "cibilBand");
  const cibilBand: PublicCibilAnswer =
    bandRaw === "not_known" || bandRaw === "band_750_plus" || bandRaw === "band_700_749" || bandRaw === "band_650_699" || bandRaw === "band_below_650"
      ? bandRaw
      : "missing";

  const facts = emptyFoundationFacts();
  const employment = text(bag, "employmentTypeCode");
  const constitution = text(bag, "businessConstitution") || text(bag, "constitution");
  if (employment === "salaried") facts.employmentType = knownFact("salaried");
  else if (employment === "self-employed-professional" || constitution === "individual") {
    facts.employmentType = knownFact("self-employed-professional");
  } else if (employment === "self-employed-business" || constitution) {
    facts.employmentType = knownFact("self-employed-business");
  }
  if (constitution) facts.legalConstitution = knownFact(constitution);
  else if (employment === "salaried") facts.legalConstitution = knownFact("individual");
  const nature = text(bag, "natureOfBusiness");
  if (nature) facts.natureOfBusiness = knownFact(nature);
  if (vintage != null) facts.businessVintageMonths = knownFact(vintage * 12);
  if (turnover) facts.annualTurnover = knownFact(turnover);
  const propertyType = text(bag, "propertyType");
  if (propertyType) facts.propertyCategory = knownFact(propertyType);
  const occupancy = text(bag, "propertyOccupancy");
  if (occupancy) facts.propertyOccupancy = knownFact(occupancy);
  if (city) {
    facts.geographyCity = knownFact(city.id);
    facts.geographyState = knownFact(city.stateCode);
  }
  if (propertyValue) facts.propertyValue = knownFact(propertyValue);
  if (mortgage) facts.existingMortgage = knownFact(mortgage);
  if (cibilBand === "not_known") facts.cibilScore = explicitlyUnknownFact();
  else facts.cibilScore = missingFact();

  let requested: string | null = null;
  if (transaction === "fresh") {
    facts.transactionType = knownFact("fresh");
    facts.outstandingPrincipal = notApplicableFact();
    facts.requestedAdditionalFunding = notApplicableFact();
    facts.existingLender = notApplicableFact();
    requested = fresh;
  } else if (transaction === "balance_transfer" && outstanding) {
    facts.transactionType = knownFact("balance_transfer");
    facts.outstandingPrincipal = knownFact(outstanding);
    facts.requestedAdditionalFunding = notApplicableFact();
    facts.existingLender = knownFact(text(bag, "currentLendingInstitution"));
    requested = outstanding;
  } else if (transaction === "balance_transfer_top_up" && outstanding && additional) {
    facts.transactionType = knownFact("balance_transfer_top_up");
    facts.outstandingPrincipal = knownFact(outstanding);
    facts.requestedAdditionalFunding = knownFact(additional);
    facts.existingLender = knownFact(text(bag, "currentLendingInstitution"));
    requested = addMoney(outstanding, additional);
  } else if (transaction) {
    facts.transactionType = knownFact(transaction);
  }
  if (requested) facts.requestedAmount = knownFact(requested);

  const repayment = text(bag, "repaymentHistory");
  const firstTimeBorrower = mortgage === "no" && repayment === "no_existing_loans";
  if (firstTimeBorrower) facts.repaymentHistory = notApplicableFact();
  else if (repayment) facts.repaymentHistory = knownFact(repayment);

  if (!lapFieldVisible("delayedEmiCount", bag)) facts.delayedEmiCount = notApplicableFact();
  else if (text(bag, "delayedEmiCount")) facts.delayedEmiCount = knownFact(text(bag, "delayedEmiCount"));
  applyInitialResidentScope(facts);

  if (requested) {
    const low = compareMoney(requested, LAP_PUBLIC_DISCOVERY.min);
    const high = compareMoney(requested, LAP_PUBLIC_DISCOVERY.max);
    if (low == null || high == null || low < 0 || high > 0) {
      return { ok: false, errors: ["OUTSIDE_PUBLIC_DISCOVERY_RANGE"] };
    }
  }

  const captured: Record<string, string> = {};
  if (nature === "other" && text(bag, "natureOfBusinessOther")) captured.natureOfBusinessOther = text(bag, "natureOfBusinessOther");
  if (facts.delayedEmiCount.state === "known" && facts.delayedEmiCount.value) {
    captured.delayedEmiCount = facts.delayedEmiCount.value;
  }
  return { ok: true, facts, firstTimeBorrower, cibilBand, transaction, captured };
}
