/**
 * Map Document Registry types onto Enterprise Document Master records.
 * Client and server share this projection — no second catalogue.
 */

import type { EnterpriseDocumentTypeRecord } from "@/types/enterprise-document-registry";
import type { EnterpriseDocumentMasterRecord } from "@/types/enterprise-document-master";

export function mapRegistryTypeToMasterRecord(
  row: Pick<
    EnterpriseDocumentTypeRecord,
    | "id"
    | "code"
    | "label"
    | "description"
    | "category"
    | "enabled"
    | "status"
    | "masterScope"
    | "mandatory"
    | "requirementPeriod"
    | "applicableProductCodes"
    | "applicableBorrowerProfiles"
    | "applicableConstitutions"
    | "applicabilityAllProducts"
    | "applicabilityAllBorrowerProfiles"
    | "applicabilityAllConstitutions"
    | "lodRules"
    | "customMetadata"
  >,
): EnterpriseDocumentMasterRecord {
  return {
    id: row.id,
    code: row.code,
    label: row.label,
    description: row.description,
    category: row.category,
    enabled: row.enabled,
    status: row.status,
    masterScope: row.masterScope === "loan" ? "loan" : "organization",
    mandatory: Boolean(row.mandatory),
    requirementPeriod: row.requirementPeriod,
    applicableProductCodes: row.applicableProductCodes ?? [],
    applicableBorrowerProfiles: row.applicableBorrowerProfiles ?? [],
    applicableConstitutions: row.applicableConstitutions ?? [],
    applicabilityAllProducts: Boolean(row.applicabilityAllProducts),
    applicabilityAllBorrowerProfiles: Boolean(row.applicabilityAllBorrowerProfiles),
    applicabilityAllConstitutions: Boolean(row.applicabilityAllConstitutions),
    lodRules: (row.lodRules as EnterpriseDocumentMasterRecord["lodRules"]) ?? null,
    customMetadata: row.customMetadata ?? null,
  };
}

export function loanMasterRecordsFromRegistryTypes(
  rows: EnterpriseDocumentTypeRecord[],
): EnterpriseDocumentMasterRecord[] {
  return rows
    .filter((row) => row.masterScope === "loan" || row.code.startsWith("doc:"))
    .filter((row) => row.enabled)
    .map(mapRegistryTypeToMasterRecord);
}
