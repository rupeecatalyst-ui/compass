/**
 * Align Document Center checklist to the durable Opportunity LOD.
 * Persisted request records are the requirement authority after first-cut generation.
 */

import {
  groupItemsByModule,
} from "@/constants/edie-certified/modules";
import { EDIE_MODULE_LABELS } from "@/constants/edie-certified/document-catalog";
import type { EdieChecklistItem, EdieDocumentModuleId, EdieResolvedChecklist } from "@/types/edie-certified-rules";
import type { EnterpriseDocumentMasterRecord } from "@/types/enterprise-document-master";
import { isLodItemReceived } from "@/lib/document-requests/lod-item-received";
import type { DocumentRequestItemState } from "@/types/document-requests";

function moduleIdOf(raw?: string | null): EdieDocumentModuleId {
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

function itemFromMaster(
  typeRef: string,
  persisted: DocumentRequestItemState | undefined,
  master: EnterpriseDocumentMasterRecord | undefined,
): EdieChecklistItem | null {
  if (!master && !persisted) return null;
  const moduleId = moduleIdOf(master?.lodRules?.moduleId || persisted?.moduleId);
  const mandatory = persisted?.mandatory ?? Boolean(master?.mandatory);
  const critical = Boolean(persisted?.critical || master?.lodRules?.critical);
  return {
    typeRef,
    label: persisted?.label || master?.label || typeRef,
    moduleId,
    moduleLabel: persisted?.moduleLabel || master?.lodRules?.moduleLabel || EDIE_MODULE_LABELS[moduleId],
    severity: critical ? "critical" : mandatory ? "mandatory" : "required",
    mandatory,
    critical,
    optional: !mandatory,
    uploadMode: master?.lodRules?.uploadMode ?? "individual",
    folderId: master?.lodRules?.folderId,
    folderLabel: master?.lodRules?.folderLabel,
    weight: master?.lodRules?.weight ?? 5,
    criticalFromStage: master?.lodRules?.criticalFromStage as EdieChecklistItem["criticalFromStage"],
    complete: isLodItemReceived(persisted?.status),
    choiceGroupId: master?.lodRules?.choiceGroupId,
  };
}

export function alignChecklistToPersistedLod(
  checklist: EdieResolvedChecklist,
  persistedItems: DocumentRequestItemState[] | null | undefined,
  masterRecords?: EnterpriseDocumentMasterRecord[],
): EdieResolvedChecklist {
  if (!persistedItems?.length) return checklist;

  const liveByRef = new Map(checklist.items.map((item) => [item.typeRef, item]));
  const masterByCode = new Map((masterRecords ?? []).map((row) => [row.code, row]));
  const items: EdieChecklistItem[] = [];

  for (const persisted of persistedItems) {
    const typeRef = persisted.typeRef?.trim();
    if (!typeRef) continue;
    const live = liveByRef.get(typeRef);
    if (live) {
      items.push({
        ...live,
        label: persisted.label || live.label,
        mandatory: persisted.mandatory ?? live.mandatory,
        critical: persisted.critical ?? live.critical,
        optional: !(persisted.mandatory ?? live.mandatory),
        complete: live.complete || isLodItemReceived(persisted.status),
      });
      continue;
    }
    const synthesized = itemFromMaster(typeRef, persisted, masterByCode.get(typeRef));
    if (synthesized) items.push(synthesized);
  }

  const scoringItems = items.filter((item) => !item.optional || item.mandatory || item.critical);
  return {
    ...checklist,
    items,
    modules: groupItemsByModule(items),
    counts: {
      required: scoringItems.length,
      mandatory: scoringItems.filter((item) => item.mandatory).length,
      critical: scoringItems.filter((item) => item.critical).length,
      received: scoringItems.filter((item) => item.complete).length,
      pending: scoringItems.filter((item) => !item.complete).length,
      criticalPending: scoringItems.filter((item) => item.critical && !item.complete).length,
    },
  };
}
