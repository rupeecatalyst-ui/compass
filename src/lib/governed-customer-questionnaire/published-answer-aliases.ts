/**
 * Map published COMPASS field ids onto governed assessment ids.
 * This copies captured answers only. It never invents missing customer facts.
 */

import { toPublicCibilBand } from "@/lib/governed-customer-questionnaire/cibil-band";

type AnswerBag = Record<string, string | number | boolean | null | undefined>;

function text(bag: AnswerBag, key: string): string {
  const value = bag[key];
  if (value == null || typeof value === "boolean") return "";
  return String(value).trim();
}

function copyIfEmpty(bag: AnswerBag, target: string, sources: string[]): void {
  if (text(bag, target)) return;
  for (const source of sources) {
    const value = text(bag, source);
    if (!value) continue;
    bag[target] = value;
    return;
  }
}

export function projectGovernedAnalyzeAnswers(
  productCode: string,
  answers: AnswerBag,
): AnswerBag {
  const next: AnswerBag = { ...answers };

  copyIfEmpty(next, "cibilBand", ["approxCibilScore"]);
  copyIfEmpty(next, "approxCibilScore", ["cibilBand"]);
  const mappedCibil = toPublicCibilBand(text(next, "cibilBand") || text(next, "approxCibilScore"));
  if (mappedCibil) next.cibilBand = mappedCibil;

  if (productCode === "PERSONAL_LOAN") {
    copyIfEmpty(next, "netMonthlySalary", ["monthlyIncomeLabel", "monthlyIncome"]);
    copyIfEmpty(next, "fundingRequirement", ["requestedAmountLabel", "loanAmount"]);
    copyIfEmpty(next, "existingMonthlyEmi", ["existingMonthlyObligations", "existingEmi"]);
    copyIfEmpty(next, "residenceCity", ["city"]);
    copyIfEmpty(next, "ageYears", ["assessment:borrower.ageYears"]);
  }

  if (productCode === "LAP") {
    copyIfEmpty(next, "businessConstitution", ["constitution"]);
    copyIfEmpty(next, "constitution", ["businessConstitution"]);
    copyIfEmpty(next, "propertyMarketValue", ["propertyValueLabel", "propertyValue"]);
    copyIfEmpty(next, "annualTurnover", ["annualTurnoverLabel"]);
    copyIfEmpty(next, "cibilBand", ["approxCibilScore"]);
    copyIfEmpty(next, "propertyCity", ["city"]);
    // Published LAP captures Fresh / Balance Transfer. Governed LAP shows
    // freshFunding only when the property is mortgage-free. Project that
    // captured transaction type; do not invent a missing mortgage answer.
    if (text(next, "transactionType") === "fresh" && !text(next, "existingMortgage")) {
      next.existingMortgage = "no";
    }
    if (text(next, "existingMortgage") === "no" || text(next, "transactionType") === "fresh") {
      copyIfEmpty(next, "freshFunding", ["requestedAmountLabel", "loanAmount"]);
    }
  }

  if (productCode === "BUSINESS_LOAN_UNSECURED") {
    copyIfEmpty(next, "businessConstitution", ["constitution"]);
    copyIfEmpty(next, "constitution", ["businessConstitution"]);
    copyIfEmpty(next, "annualTurnover", ["annualTurnoverLabel"]);
    copyIfEmpty(next, "fundingRequirement", ["requestedAmountLabel", "loanAmount"]);
    copyIfEmpty(next, "businessCity", ["city"]);
    copyIfEmpty(next, "cibilBand", ["approxCibilScore"]);
  }

  return next;
}
