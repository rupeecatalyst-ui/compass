import {
  isPublishedCommercialProgram,
  isSyntheticCertificationProgramme,
} from "@/lib/enterprise-lender-registry/program-architecture";
import { applicantStateMatchesProgramme } from "@/lib/product-programme-operations/pan-india-geography";
import { canonicalizeProductCode, productCodesEquivalent } from "@/lib/product-programme-operations/product-aliases";
import type { EnterpriseLenderProgramRecord } from "@/types/enterprise-lender-registry";

export type ProgrammeMatchInput = {
  productCode?: string | null;
  employmentType?: string | null;
  constitution?: string | null;
  residency?: string | null;
  state?: string | null;
  city?: string | null;
  loanAmountExact?: string | null;
  cibil?: number | null;
  age?: number | null;
  transactionType?: string | null;
  propertyType?: string | null;
  propertyCategory?: string | null;
  constructionStatus?: string | null;
};

function inRange(value: number | null | undefined, min: number | null | undefined, max: number | null | undefined): boolean {
  if (value == null) return true;
  if (min != null && value < min) return false;
  if (max != null && value > max) return false;
  return true;
}

function inExactRange(value: string | null | undefined, min: string | null | undefined, max: string | null | undefined): boolean {
  if (!value) return true;
  const n = Number(value);
  if (!Number.isFinite(n)) return true;
  if (min && n < Number(min)) return false;
  if (max && n > Number(max)) return false;
  return true;
}

function unverified(fact: string): { matched: false; reason: string } {
  return {
    matched: false,
    reason: `${fact} was not available, so this programme rule was not verified.`,
  };
}

export function matchPublishedProgramme(
  program: EnterpriseLenderProgramRecord,
  input: ProgrammeMatchInput,
): { matched: boolean; reason: string } {
  if (!isPublishedCommercialProgram(program)) {
    return { matched: false, reason: "Programme is not published and complete." };
  }
  if (isSyntheticCertificationProgramme(program)) {
    return { matched: false, reason: "Synthetic certification programmes are excluded from business recommendations." };
  }
  if (input.productCode && !productCodesEquivalent(program.productCode, input.productCode)) {
    return { matched: false, reason: "Product does not match the published programme." };
  }
  if ((program.employmentTypes ?? []).length > 0) {
    if (!input.employmentType?.trim()) return unverified("Employment type");
    const wanted = input.employmentType;
    const selfEmployedWanted =
      wanted === "self_employed" || wanted.includes("self-employed") || wanted.includes("self_employed");
    const selfEmployedProgramme = (id: string) =>
      id === "self_employed" || id.startsWith("self-employed") || id.startsWith("self_employed");
    const ok =
      program.employmentTypes?.includes(wanted) ||
      (wanted === "salaried" && program.employmentTypes?.includes("salaried")) ||
      (selfEmployedWanted && program.employmentTypes?.some(selfEmployedProgramme));
    if (!ok) return { matched: false, reason: "Employment profile is outside programme eligibility." };
  }
  if ((program.legalConstitutions ?? []).length > 0) {
    if (!input.constitution?.trim()) return unverified("Legal constitution");
    if (!program.legalConstitutions?.includes(input.constitution)) {
      return { matched: false, reason: "Legal constitution is outside programme eligibility." };
    }
  }
  if ((program.residencyEligibility ?? []).length > 0) {
    if (!input.residency?.trim()) return unverified("Residency");
    if (!program.residencyEligibility?.includes(input.residency)) {
      return { matched: false, reason: "Residency is outside programme eligibility." };
    }
  }
  if ((program.eligibleStates ?? []).length > 0) {
    if (!input.state?.trim()) return unverified("State");
    if (!applicantStateMatchesProgramme(input.state, program.eligibleStates ?? [])) {
      return { matched: false, reason: "Geography is outside programme coverage." };
    }
  }
  if ((program.transactionTypes ?? []).length > 0) {
    if (!input.transactionType?.trim()) return unverified("Transaction type");
    if (!program.transactionTypes?.includes(input.transactionType)) {
      return { matched: false, reason: "Transaction type is outside programme eligibility." };
    }
  }
  const usesNewPropertyModel =
    (program.propertyCategories ?? []).length > 0 ||
    (program.constructionStatuses ?? []).length > 0;
  if (usesNewPropertyModel) {
    if ((program.propertyCategories ?? []).length > 0) {
      if (!input.propertyCategory?.trim()) return unverified("Property category");
      if (!program.propertyCategories?.includes(input.propertyCategory)) {
        return { matched: false, reason: "Property category is outside programme eligibility." };
      }
    }
    if ((program.constructionStatuses ?? []).length > 0) {
      if (!input.constructionStatus?.trim()) return unverified("Construction status");
      if (!program.constructionStatuses?.includes(input.constructionStatus)) {
        return { matched: false, reason: "Construction status is outside programme eligibility." };
      }
    }
  }
  // Legacy published records retain their existing propertyTypes data and matching behavior.
  // Do not reinterpret legacy values as either a category or a construction status.
  // Property value, tenure, obligations, income, FOIR, and LTV are not invented here.
  // Age is evaluated only when the programme publishes a bound and the applicant supplied an age.
  if (program.minCibil != null || program.maxCibil != null) {
    if (input.cibil == null) return unverified("CIBIL");
    if (!inRange(input.cibil, program.minCibil, program.maxCibil)) {
      return { matched: false, reason: "CIBIL is outside programme range." };
    }
  }
  if (program.minAge != null || program.maxAge != null) {
    if (input.age == null) return unverified("Age");
    if (!inRange(input.age, program.minAge, program.maxAge)) {
      return { matched: false, reason: "Age is outside programme range." };
    }
  }
  if (program.minLoanAmountExact || program.maxLoanAmountExact) {
    if (!input.loanAmountExact?.trim()) return unverified("Requested amount");
    if (!inExactRange(input.loanAmountExact, program.minLoanAmountExact, program.maxLoanAmountExact)) {
      return { matched: false, reason: "Loan amount is outside programme range." };
    }
  }
  return { matched: true, reason: `Matched published programme ${program.code} v${program.versionNumber}.` };
}

export function selectApplicablePublishedProgrammes(
  programmes: EnterpriseLenderProgramRecord[],
  input: ProgrammeMatchInput,
): EnterpriseLenderProgramRecord[] {
  const seen = new Set<string>();
  const out: EnterpriseLenderProgramRecord[] = [];
  for (const program of programmes) {
    const key = `${program.lenderId}:${program.lineageId ?? program.id}`;
    if (seen.has(key)) continue;
    const result = matchPublishedProgramme(program, input);
    if (!result.matched) continue;
    seen.add(key);
    out.push(program);
  }
  void canonicalizeProductCode;
  return out;
}
