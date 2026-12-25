import type {
  DigitalLeadAssessmentCard,
  DigitalLeadAssessmentLoan,
  DigitalLeadAssessmentProfile,
} from "@/types/digital-lead-workbench";

function optionalText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text ? text : null;
}

function optionalNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function optionalBoolean(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function projectLoan(value: unknown): DigitalLeadAssessmentLoan | null {
  const row = asRecord(value);
  const loan: DigitalLeadAssessmentLoan = {
    lender: optionalText(row.lender),
    monthlyEmi: optionalNumber(row.monthlyEmi),
    roiPercent: optionalNumber(row.roiPercent),
    outstanding: optionalNumber(row.outstanding),
    remainingTenureMonths: optionalNumber(row.remainingTenureMonths),
  };
  if (
    loan.lender == null &&
    loan.monthlyEmi == null &&
    loan.roiPercent == null &&
    loan.outstanding == null &&
    loan.remainingTenureMonths == null
  ) {
    return null;
  }
  return loan;
}

function projectCard(value: unknown): DigitalLeadAssessmentCard | null {
  const row = asRecord(value);
  const card: DigitalLeadAssessmentCard = {
    issuingBank: optionalText(row.issuingBank),
    monthlyEmi: optionalNumber(row.monthlyEmi),
  };
  if (card.issuingBank == null && card.monthlyEmi == null) return null;
  return card;
}

/** Project stored Saarathi profile facts. Never invent missing financial values. */
export function projectDigitalLeadAssessmentProfile(
  profile: Record<string, unknown> | null | undefined,
): DigitalLeadAssessmentProfile | null {
  if (!profile || Object.keys(profile).length === 0) return null;
  const loans = Array.isArray(profile.loans)
    ? profile.loans.map(projectLoan).filter((row): row is DigitalLeadAssessmentLoan => Boolean(row))
    : [];
  const cards = Array.isArray(profile.cards)
    ? profile.cards.map(projectCard).filter((row): row is DigitalLeadAssessmentCard => Boolean(row))
    : [];
  return {
    objective: optionalText(profile.objective),
    employmentType: optionalText(profile.employmentType),
    monthlyIncome: optionalNumber(profile.monthlyIncome),
    monthlyExpenses: optionalNumber(profile.monthlyExpenses),
    additionalFunding: optionalNumber(profile.additionalFunding),
    hasProperty: optionalBoolean(profile.hasProperty),
    hasExistingLoans: optionalBoolean(profile.hasExistingLoans),
    requestedLaunchProduct: optionalText(profile.requestedLaunchProduct),
    nextStep: optionalText(profile.nextStep),
    loans,
    cards,
  };
}
