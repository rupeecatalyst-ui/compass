import {
  persistDiscoveryAnswers,
  restoreDiscoveryAnswers,
  type DiscoverySessionStorage,
} from "@/lib/discovery-session";
import { SARTHI_CAMPAIGN_TOKEN_KEY, SARTHI_HANDOFF_KEY, SARTHI_TOKEN_KEY } from "@/config/sarthi-universal";

export type SarthiConfirmedFacts = {
  fullName?: string | null;
  employmentType?: "salaried" | "self-employed" | null;
  monthlyIncome?: number | null;
  additionalFunding?: number | null;
  monthlyEmi?: number | null;
  outstanding?: number | null;
  ageYears?: number | null;
  requestedTenureMonths?: number | null;
  mobile?: string | null;
  email?: string | null;
  city?: string | null;
  cityId?: string | null;
  loans?: { monthlyEmi?: number | null; outstanding?: number | null }[];
};

type StorageLike = DiscoverySessionStorage;

export function rememberSarthiToken(storage: StorageLike, token: string): void {
  storage.setItem(SARTHI_TOKEN_KEY, token);
  storage.setItem("compass.quick-compare.token", token);
}

export function recallSarthiToken(storage: { getItem(key: string): string | null }): string | null {
  return storage.getItem(SARTHI_TOKEN_KEY) || storage.getItem("compass.quick-compare.token");
}

export function rememberSarthiHandoff(storage: StorageLike, productCode: string): void {
  storage.setItem(SARTHI_HANDOFF_KEY, JSON.stringify({ productCode }));
}

export function recallSarthiHandoff(storage: { getItem(key: string): string | null }): { productCode: string } | null {
  const raw = storage.getItem(SARTHI_HANDOFF_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { productCode?: string };
    return parsed.productCode ? { productCode: parsed.productCode } : null;
  } catch {
    return null;
  }
}

export function mapSarthiFactsToDiscoveryAnswers(facts: SarthiConfirmedFacts): Record<string, unknown> {
  const next: Record<string, unknown> = {};
  if (facts.employmentType === "salaried" || facts.employmentType === "self-employed") {
    next.employmentTypeCode = facts.employmentType;
    next.incomeType = facts.employmentType;
  }
  if (typeof facts.monthlyIncome === "number" && facts.monthlyIncome > 0) {
    next.monthlyIncome = facts.monthlyIncome;
    next.monthlyIncomeLabel = String(facts.monthlyIncome);
    next.netMonthlySalary = String(facts.monthlyIncome);
  }
  if (typeof facts.additionalFunding === "number" && facts.additionalFunding > 0) {
    next.loanAmount = Math.round(facts.additionalFunding);
    next.requestedAmountLabel = String(Math.round(facts.additionalFunding));
    next.fundingRequirement = String(Math.round(facts.additionalFunding));
    next.additionalFunding = String(Math.round(facts.additionalFunding));
  }
  const monthlyEmi = facts.monthlyEmi ?? facts.loans?.[0]?.monthlyEmi;
  const outstanding = facts.outstanding ?? facts.loans?.[0]?.outstanding;
  if (typeof monthlyEmi === "number" && monthlyEmi >= 0) next.existingEmi = monthlyEmi;
  if (typeof outstanding === "number" && outstanding > 0) next.outstandingLoanAmount = outstanding;
  if (facts.fullName?.trim()) next.displayName = facts.fullName.trim();
  if (typeof facts.ageYears === "number" && facts.ageYears >= 18) next.ageYears = facts.ageYears;
  if (typeof facts.requestedTenureMonths === "number" && facts.requestedTenureMonths > 0) {
    next.requestedTenureMonths = facts.requestedTenureMonths;
  }
  if (facts.mobile?.trim()) next.mobile = facts.mobile.trim();
  if (facts.email?.trim()) next.email = facts.email.trim();
  if (facts.city?.trim()) next.city = facts.city.trim();
  if (facts.cityId?.trim()) next.cityId = facts.cityId.trim();
  if (facts.city?.trim()) next.residenceCity = facts.city.trim();
  if (facts.city?.trim()) next.businessCity = facts.city.trim();
  return next;
}

export function applySarthiFactsToDiscovery(
  storage: StorageLike,
  productCode: string,
  facts: SarthiConfirmedFacts,
): Record<string, unknown> {
  const mapped = mapSarthiFactsToDiscoveryAnswers(facts);
  const existing = restoreDiscoveryAnswers(storage, productCode) ?? {};
  const collectedFacts = {
    ...((existing.collectedFacts && typeof existing.collectedFacts === "object"
      ? existing.collectedFacts
      : {}) as Record<string, true>),
    ...(typeof mapped.loanAmount === "number" ? { loanAmount: true as const } : {}),
    ...(typeof mapped.monthlyIncome === "number" ? { monthlyIncome: true as const } : {}),
    ...(typeof mapped.existingEmi === "number" ? { existingEmi: true as const } : {}),
    ...(typeof mapped.outstandingLoanAmount === "number" ? { outstandingLoanAmount: true as const } : {}),
    ...(typeof mapped.ageYears === "number" ? { ageYears: true as const } : {}),
    ...(typeof mapped.requestedTenureMonths === "number" ? { requestedTenureMonths: true as const } : {}),
  };
  const fieldAnswers = {
    ...((existing.fieldAnswers && typeof existing.fieldAnswers === "object"
      ? existing.fieldAnswers
      : {}) as Record<string, string>),
    ...(typeof mapped.displayName === "string" ? { displayName: mapped.displayName } : {}),
    ...(typeof mapped.ageYears === "number" ? { ageYears: String(mapped.ageYears) } : {}),
    ...(typeof mapped.requestedTenureMonths === "number"
      ? { requestedTenureMonths: String(mapped.requestedTenureMonths) }
      : {}),
    ...(typeof mapped.loanAmount === "number"
      ? {
          requestedAmountLabel: String(mapped.loanAmount),
          loanAmount: String(mapped.loanAmount),
          fundingRequirement: String(mapped.loanAmount),
          additionalFunding: String(mapped.loanAmount),
        }
      : {}),
    ...(typeof mapped.monthlyIncome === "number"
      ? {
          monthlyIncomeLabel: String(mapped.monthlyIncome),
          monthlyIncome: String(mapped.monthlyIncome),
          netMonthlySalary: String(mapped.monthlyIncome),
        }
      : {}),
    ...(typeof mapped.mobile === "string" ? { mobile: mapped.mobile } : {}),
    ...(typeof mapped.email === "string" ? { email: mapped.email } : {}),
    ...(typeof mapped.city === "string"
      ? { city: mapped.city, residenceCity: mapped.city, businessCity: mapped.city }
      : {}),
    ...(typeof mapped.cityId === "string" ? { cityId: mapped.cityId } : {}),
  };
  const merged = { ...existing, ...mapped, collectedFacts, fieldAnswers };
  persistDiscoveryAnswers(storage, productCode, merged);
  return mapped;
}

export function sanitizeReferralRef(value: string | null | undefined): string | undefined {
  const next = value?.trim();
  if (!next || !/^[A-Za-z0-9_-]{4,64}$/.test(next)) return undefined;
  return next;
}

/** Opaque campaign-recipient token. Verification stays on the existing Catalyst One campaign start path. */
export function sanitizeCampaignToken(value: string | null | undefined): string | undefined {
  const next = value?.trim();
  if (!next || next.includes("@") || next.length > 4096) return undefined;
  return next;
}

export function rememberSarthiCampaignToken(storage: StorageLike, token: string): void {
  const next = sanitizeCampaignToken(token);
  if (!next) return;
  storage.setItem(SARTHI_CAMPAIGN_TOKEN_KEY, next);
}

export function recallSarthiCampaignToken(storage: { getItem(key: string): string | null }): string | undefined {
  return sanitizeCampaignToken(storage.getItem(SARTHI_CAMPAIGN_TOKEN_KEY));
}

export function withSarthiCampaignQuery(href: string, token: string | undefined): string {
  const next = sanitizeCampaignToken(token);
  if (!next) return href;
  const join = href.includes("?") ? "&" : "?";
  return `${href}${join}campaign=${encodeURIComponent(next)}`;
}
