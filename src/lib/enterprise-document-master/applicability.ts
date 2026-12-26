/**
 * Document-centric applicability.
 * Within a dimension: OR. Across dimensions: AND.
 * Select All is explicit. Empty selection never means All.
 * Unknown constitution is not treated as applicable.
 */

import type {
  DocumentMasterLodRules,
  DocumentMasterResolveContext,
  EnterpriseDocumentMasterRecord,
} from "@/types/enterprise-document-master";

const STAGE_ORDER = [
  "pre_login",
  "before_lender_login",
  "soft_approval",
  "final_approval",
  "disbursement",
  "accounting",
  "closure",
];

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item).trim()).filter(Boolean);
}

export function parseJsonStringArray(value: unknown): string[] {
  return asStringArray(value);
}

export function normalizeBorrowerProfile(raw?: string | null): string | null {
  const value = (raw || "").trim().toLowerCase().replace(/[\s_]+/g, "-");
  if (!value) return null;
  if (value === "salaried") return "salaried";
  if (value === "company" || value.includes("corporate")) return "company";
  if (value.includes("professional") && value.includes("self")) return "self-employed-professional";
  if (value.includes("self") || value.includes("business") || value === "self-employed") {
    return value.includes("professional")
      ? "self-employed-professional"
      : "self-employed-business";
  }
  if (value === "self-employed-professional" || value === "self-employed-business") return value;
  return value;
}

export function normalizeConstitution(raw?: string | null): string | null {
  const value = (raw || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (!value) return null;
  if (value === "individual") return "individual";
  if (value.includes("proprietor") || value.includes("sole")) return "proprietorship";
  if (value === "llp" || value.includes("llp")) return "llp";
  if (value.includes("partner")) return "partnership";
  if (value.includes("public")) return "public_limited";
  if (value.includes("private") || value === "pvt_ltd" || value.includes("pvt")) return "private_limited";
  if (value === "opc" || value.includes("one_person")) return "opc";
  if (value === "huf") return "huf";
  if (value === "trust") return "trust";
  if (value === "society") return "society";
  return value;
}

export function constitutionForMatch(input: {
  borrowerProfile: string;
  constitution?: string | null;
}): string | null {
  const normalized = normalizeConstitution(input.constitution);
  if (normalized) return normalized;
  const profile = normalizeBorrowerProfile(input.borrowerProfile);
  if (profile === "salaried") return "individual";
  return null;
}

function dimensionMatches(all: boolean, selected: string[], actual: string | null): boolean {
  if (all) return true;
  if (!selected.length) return false;
  if (!actual) return false;
  return selected.includes(actual);
}

function borrowerMatches(all: boolean, selected: string[], actual: string | null): boolean {
  if (all) return true;
  if (!selected.length || !actual) return false;
  if (selected.includes(actual)) return true;
  if (
    actual.startsWith("self-employed") &&
    selected.some((item) => item.startsWith("self-employed"))
  ) {
    return true;
  }
  return false;
}

function combinationMatches(
  combo: NonNullable<DocumentMasterLodRules["exceptionalCombinations"]>[number],
  ctx: DocumentMasterResolveContext,
  constitution: string | null,
): boolean {
  return (
    dimensionMatches(Boolean(combo.allProducts), combo.products ?? [], ctx.productCode) &&
    borrowerMatches(Boolean(combo.allBorrowerProfiles), combo.borrowerProfiles ?? [], ctx.borrowerProfile) &&
    dimensionMatches(Boolean(combo.allConstitutions), combo.constitutions ?? [], constitution)
  );
}

function stageReached(current: string | undefined, target: string | undefined): boolean {
  if (!target) return true;
  const now = STAGE_ORDER.indexOf(current || "before_lender_login");
  const need = STAGE_ORDER.indexOf(target);
  if (need < 0) return true;
  return now >= need;
}

export function documentMasterRecordIsApplicable(
  record: EnterpriseDocumentMasterRecord,
  ctx: DocumentMasterResolveContext,
): boolean {
  if (!record.enabled) return false;
  if (record.masterScope !== "loan") return false;
  if (record.status && record.status !== "active" && record.status !== "approved") return false;

  const constitution = constitutionForMatch({
    borrowerProfile: ctx.borrowerProfile,
    constitution: ctx.constitution,
  });

  const baseMatch =
    dimensionMatches(
      record.applicabilityAllProducts,
      record.applicableProductCodes,
      ctx.productCode,
    ) &&
    borrowerMatches(
      record.applicabilityAllBorrowerProfiles,
      record.applicableBorrowerProfiles,
      ctx.borrowerProfile,
    ) &&
    dimensionMatches(
      record.applicabilityAllConstitutions,
      record.applicableConstitutions,
      constitution,
    );

  const exceptional = (record.lodRules?.exceptionalCombinations ?? []).some((combo) =>
    combinationMatches(combo, ctx, constitution),
  );
  if (!baseMatch && !exceptional) return false;

  const rules = record.lodRules ?? {};
  if (rules.securedOnly && !(ctx.securedFacility ?? ctx.productSecured)) return false;
  if (rules.unsecuredOnly && (ctx.securedFacility ?? ctx.productSecured)) return false;
  if (rules.requiresExistingFacility && !ctx.existingFacility) return false;
  if (rules.requiresGstApplicable && !ctx.gstApplicable) return false;
  if (rules.transactionTypes?.length) {
    const tx = ctx.transactionType || (ctx.productCode === "HOME_LOAN_BT" ? "balance_transfer" : "fresh");
    if (!rules.transactionTypes.includes(tx)) return false;
  }
  if (!stageReached(ctx.workflowStage, rules.stageMin)) return false;
  return true;
}
