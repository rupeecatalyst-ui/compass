/**
 * Case-specific Quick LOD decisions persisted on Opportunity.lendingExtension.quickLod.
 * Document Master and lender programme rules remain unchanged.
 */

import { readLendingExtensionRecord } from "@/lib/lead-opportunity-journey/opportunity-loan-structure";
import type { DocumentRequestItemState } from "@/types/document-requests";
import type { LoanParticipant } from "@/types/loan-participant";

export type QuickLodExclusion = {
  requestRef: string;
  reason: string;
  actor: string;
  at: string;
};

export type QuickLodPeriodAmendment = {
  requestRef: string;
  period: string;
  actor: string;
  at: string;
};

export type QuickLodCustomDocument = {
  requestRef: string;
  typeRef: string;
  label: string;
  mandatory: boolean;
  participantId?: string;
  ownerScope: "participant" | "security";
  ownerName: string;
  ownerRoleLabel: string;
  ownerTypeLabel: string;
  period?: string;
  excluded?: boolean;
  exclusionReason?: string;
};

export type QuickLodOverlay = {
  version: number;
  updatedAt: string;
  updatedBy: string;
  exclusions: QuickLodExclusion[];
  periods: QuickLodPeriodAmendment[];
  customDocuments: QuickLodCustomDocument[];
  history: Array<{
    version: number;
    at: string;
    actor: string;
    exclusions: QuickLodExclusion[];
    periods: QuickLodPeriodAmendment[];
    customDocuments: QuickLodCustomDocument[];
  }>;
};

export function emptyQuickLodOverlay(actor = "system"): QuickLodOverlay {
  return {
    version: 0,
    updatedAt: new Date().toISOString(),
    updatedBy: actor,
    exclusions: [],
    periods: [],
    customDocuments: [],
    history: [],
  };
}

export function readQuickLodOverlay(lendingExtension: unknown): QuickLodOverlay {
  const raw = readLendingExtensionRecord(lendingExtension).quickLod;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return emptyQuickLodOverlay();
  const value = raw as Partial<QuickLodOverlay>;
  return {
    version: Number(value.version) || 0,
    updatedAt: value.updatedAt || new Date().toISOString(),
    updatedBy: value.updatedBy || "system",
    exclusions: Array.isArray(value.exclusions) ? value.exclusions : [],
    periods: Array.isArray(value.periods) ? value.periods : [],
    customDocuments: Array.isArray(value.customDocuments) ? value.customDocuments : [],
    history: Array.isArray(value.history) ? value.history : [],
  };
}

export function nextQuickLodOverlay(
  previous: QuickLodOverlay,
  actor: string,
  next: Pick<QuickLodOverlay, "exclusions" | "periods" | "customDocuments">,
): QuickLodOverlay {
  const version = (previous.version || 0) + 1;
  const updatedAt = new Date().toISOString();
  return {
    version,
    updatedAt,
    updatedBy: actor,
    exclusions: next.exclusions,
    periods: next.periods,
    customDocuments: next.customDocuments,
    history: [
      {
        version,
        at: updatedAt,
        actor,
        exclusions: next.exclusions,
        periods: next.periods,
        customDocuments: next.customDocuments,
      },
      ...(previous.history ?? []),
    ].slice(0, 20),
  };
}

export function applyPeriodToLabel(label: string, period?: string | null): string {
  const trimmed = (period || "").trim();
  if (!trimmed) return label;
  if (label.includes(trimmed)) return label;
  return `${label.replace(/\s+—\s+.*$/, "")} — ${trimmed}`;
}

export function applyQuickLodOverlay(
  items: DocumentRequestItemState[],
  overlay: QuickLodOverlay,
): DocumentRequestItemState[] {
  const exclusions = new Map(overlay.exclusions.map((row) => [row.requestRef, row]));
  const periods = new Map(overlay.periods.map((row) => [row.requestRef, row.period]));
  const customByRef = new Map(overlay.customDocuments.map((doc) => [doc.requestRef, doc]));
  const applied = items.map((item) => {
    const requestRef = item.requestRef || item.typeRef;
    const custom = customByRef.get(requestRef);
    const exclusion = exclusions.get(requestRef);
    const period =
      governedDocumentPeriod(periods.get(requestRef)) ||
      governedDocumentPeriod(custom?.period) ||
      governedDocumentPeriod(item.period) ||
      periodFromLabel(item.label);
    const excluded = Boolean(exclusion || custom?.excluded);
    return {
      ...item,
      period: period || governedDocumentPeriod(item.period),
      label: applyPeriodToLabel(item.label, period),
      excluded,
      exclusionReason: exclusion?.reason || custom?.exclusionReason,
      custom: item.custom || Boolean(custom) || item.typeRef.startsWith("custom:"),
    };
  });
  const existingRefs = new Set(applied.map((item) => item.requestRef || item.typeRef));
  const customItems = overlay.customDocuments
    .filter((doc) => !existingRefs.has(doc.requestRef))
    .map((doc) => ({
      requestRef: doc.requestRef,
      typeRef: doc.typeRef,
      label: applyPeriodToLabel(doc.label, doc.period),
      category: doc.mandatory ? ("critical" as const) : ("journey" as const),
      moduleId: "custom_requirement",
      moduleLabel: "Manual Requirement",
      mandatory: doc.mandatory,
      critical: doc.mandatory,
      ownerScope: doc.ownerScope,
      participantId: doc.participantId,
      ownerName: doc.ownerName,
      ownerRoleLabel: doc.ownerRoleLabel,
      ownerTypeLabel: doc.ownerTypeLabel,
      status: "pending" as const,
      custom: true,
      period: doc.period,
      excluded: Boolean(doc.excluded),
      exclusionReason: doc.exclusionReason,
    }));
  return [...applied, ...customItems];
}

export function customerFacingLodItems(items: DocumentRequestItemState[]): DocumentRequestItemState[] {
  return items.filter((item) => !item.excluded);
}

export function isGovernedDocumentPeriod(value?: string | null): boolean {
  const tail = (value || "").trim();
  if (!tail) return false;
  const hasQuantity = /\d/.test(tail) || /\b(one|two|three|four|five|six|twelve)\b/i.test(tail);
  return hasQuantity && /(month|year|fy|financial|day|latest|last)/i.test(tail);
}

export function stripNonDurationPeriodSuffix(label: string): string {
  const parts = label.split(" — ");
  if (parts.length < 2) return label;
  const tail = parts[parts.length - 1] || "";
  if (isGovernedDocumentPeriod(tail)) return label;
  if (/account|proof|copy|original|statement/i.test(tail) && !/\d/.test(tail)) {
    return parts.slice(0, -1).join(" — ");
  }
  return label;
}

export function governedDocumentPeriod(value?: string | null): string | undefined {
  const trimmed = (value || "").trim();
  return isGovernedDocumentPeriod(trimmed) ? trimmed : undefined;
}

export function periodFromLabel(label: string): string | undefined {
  const parts = label.split(" — ");
  if (parts.length < 2) return undefined;
  return governedDocumentPeriod(parts[parts.length - 1]);
}

export function isDurationDocument(input: {
  typeRef: string;
  label: string;
  period?: string;
  masterPeriod?: string | null;
}): boolean {
  if (governedDocumentPeriod(input.period) || governedDocumentPeriod(input.masterPeriod)) return true;
  const haystack = `${input.typeRef} ${input.label}`.toLowerCase();
  return /bank.?statement|salary.?slip|financial.?statement|income.?tax|itr|form.?16|gst.?return/.test(haystack);
}

export function participantDisplayName(
  participant: LoanParticipant | undefined,
  fallback: string,
): string {
  return participant?.name?.trim() || fallback;
}
