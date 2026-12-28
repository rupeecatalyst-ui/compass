/**
 * Authoritative LOD checklist resolver.
 * Reads Enterprise Document Master records — never a second catalogue.
 */

import { EDIE_ADDRESS_PROOF_GROUP, EDIE_IDENTITY_PROOF_GROUP } from "@/constants/edie-certified/document-catalog";
import { documentMasterRecordIsApplicable } from "@/lib/enterprise-document-master/applicability";
import type {
  DocumentMasterResolveContext,
  EnterpriseDocumentMasterRecord,
} from "@/types/enterprise-document-master";
import type { DocumentRequestLodItem } from "@/types/document-requests";
import type { EdieChecklistItem, EdieDocumentModuleId } from "@/types/edie-certified-rules";
import { EDIE_MODULE_LABELS } from "@/constants/edie-certified/document-catalog";

function moduleIdOf(record: EnterpriseDocumentMasterRecord): EdieDocumentModuleId {
  const raw = record.lodRules?.moduleId;
  if (
    raw === "customer_kyc" ||
    raw === "address_proof" ||
    raw === "business_constitution" ||
    raw === "financial" ||
    raw === "banking" ||
    raw === "property" ||
    raw === "existing_loan"
  ) {
    return raw;
  }
  return "customer_kyc";
}

function applyChoiceGroups(
  items: EdieChecklistItem[],
  ctx: DocumentMasterResolveContext,
): EdieChecklistItem[] {
  const selections: Record<string, string | undefined> = {
    [EDIE_IDENTITY_PROOF_GROUP]: ctx.identityProofSelection || "doc:pan",
    [EDIE_ADDRESS_PROOF_GROUP]: ctx.addressProofSelection || "doc:address-electricity",
  };
  const groupIds = [...new Set(items.map((item) => item.choiceGroupId).filter(Boolean))] as string[];
  let next = items;
  for (const groupId of groupIds) {
    const selected =
      selections[groupId] ||
      next.find((item) => item.choiceGroupId === groupId && !item.optional)?.typeRef ||
      next.find((item) => item.choiceGroupId === groupId)?.typeRef;
    next = next.map((item) => {
      if (item.choiceGroupId !== groupId) return item;
      const isSelected = item.typeRef === selected;
      return {
        ...item,
        optional: !isSelected,
        mandatory: isSelected,
        severity: isSelected ? (item.critical ? "critical" : "mandatory") : "required",
        critical: isSelected ? item.critical : false,
      };
    });
  }
  return next;
}

export function resolveApplicableMasterDocuments(
  records: EnterpriseDocumentMasterRecord[],
  ctx: DocumentMasterResolveContext,
): EnterpriseDocumentMasterRecord[] {
  return records.filter((record) => documentMasterRecordIsApplicable(record, ctx));
}

export const DOCUMENT_MASTER_UNAVAILABLE =
  "Enterprise Document Master configuration is missing. Document requirements cannot be generated.";

export function resolveMasterChecklistItems(
  records: EnterpriseDocumentMasterRecord[] | undefined,
  ctx: DocumentMasterResolveContext,
): EdieChecklistItem[] {
  if (!records?.length) return [];
  const master = records;
  const applicable = resolveApplicableMasterDocuments(master, ctx);
  const items: EdieChecklistItem[] = applicable.map((record) => {
    const optional = Boolean(record.lodRules?.optional) || !record.mandatory;
    const gstMandatory = Boolean(record.lodRules?.mandatoryWhenGst && ctx.gstApplicable);
    const mandatory = gstMandatory || (!optional && record.mandatory);
    return {
      typeRef: record.code,
      label:
        record.requirementPeriod && !record.label.includes(record.requirementPeriod)
          ? `${record.label} — ${record.requirementPeriod}`
          : record.label,
      moduleId: moduleIdOf(record),
      moduleLabel: record.lodRules?.moduleLabel || EDIE_MODULE_LABELS[moduleIdOf(record)],
      severity: record.lodRules?.critical ? "critical" : mandatory ? "mandatory" : "required",
      mandatory,
      critical: Boolean(record.lodRules?.critical),
      optional: gstMandatory ? false : optional,
      uploadMode: record.lodRules?.uploadMode ?? "individual",
      folderId: record.lodRules?.folderId,
      folderLabel: record.lodRules?.folderLabel,
      weight: record.lodRules?.weight ?? 5,
      criticalFromStage: record.lodRules?.criticalFromStage as EdieChecklistItem["criticalFromStage"],
      complete: false,
      choiceGroupId: record.lodRules?.choiceGroupId,
    };
  });

  // PAN is universally mandatory and is not demoted by the identity choice group.
  // LAP certified intake also requires Aadhaar as a mandatory identity document.
  const withFixedIdentity = items.map((item) => {
    if (item.typeRef === "doc:pan") {
      return {
        ...item,
        choiceGroupId: undefined,
        optional: false,
        mandatory: true,
        severity: "mandatory" as const,
      };
    }
    if (item.typeRef === "doc:aadhaar" && ctx.productCode === "LAP") {
      return {
        ...item,
        choiceGroupId: undefined,
        optional: false,
        mandatory: true,
        severity: "mandatory" as const,
      };
    }
    return item;
  });

  return applyChoiceGroups(withFixedIdentity, ctx);
}

export function masterChecklistToLodItems(items: EdieChecklistItem[]): DocumentRequestLodItem[] {
  const byRef = new Map<string, DocumentRequestLodItem>();
  for (const item of items) {
    if (item.choiceGroupId && item.optional) continue;
    if (byRef.has(item.typeRef)) continue;
    byRef.set(item.typeRef, {
      typeRef: item.typeRef,
      label: item.label,
      category: item.critical || item.mandatory ? "critical" : "journey",
      moduleId: item.moduleId,
      moduleLabel: item.moduleLabel,
      mandatory: item.mandatory,
      critical: item.critical,
    });
  }
  return Array.from(byRef.values()).sort((a, b) => {
    if (a.category !== b.category) return a.category === "critical" ? -1 : 1;
    return a.label.localeCompare(b.label);
  });
}
