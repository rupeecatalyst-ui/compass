/**
 * Quick LOD presentation helpers.
 * Persisted Opportunity LOD remains the requirement authority.
 */

import { EDIE_MODULE_LABELS } from "@/constants/edie-certified/document-catalog";
import {
  resolveDocumentScopeForModule,
  resolveDocumentScopeForTypeRef,
} from "@/constants/opportunity-document-center";
import { isLodItemReceived } from "@/lib/document-requests/lod-item-received";
import type { DocumentRequestItemState } from "@/types/document-requests";
import type { EnterpriseDocumentMasterRecord } from "@/types/enterprise-document-master";
import type { LoanParticipant } from "@/types/loan-participant";

export type QuickLodGroupId =
  | "company"
  | "applicant"
  | "shared"
  | "transaction";

export interface QuickLodRow {
  item: DocumentRequestItemState;
  groupId: QuickLodGroupId;
  groupLabel: string;
  ownerLabel: string;
  moduleLabel: string;
  classification: "Mandatory" | "Optional";
  statusLabel: string;
}

export function isStagingQuickLodHost(hostname?: string | null): boolean {
  const host = (hostname || (typeof window !== "undefined" ? window.location.hostname : "")).toLowerCase();
  return (
    host.startsWith("staging-") ||
    host.includes("staging-catalyst-one") ||
    host.endsWith(".hostingersite.com")
  );
}

export function lodStatusLabel(status: string | null | undefined): string {
  const value = String(status || "pending").trim().toLowerCase();
  if (value === "verified") return "Verified";
  if (value === "uploaded") return "Uploaded";
  if (value === "under_verification" || value === "under_review") return "Under Verification";
  if (value === "rejected") return "Rejected";
  if (value === "re_upload_required") return "Re-upload Required";
  if (value === "requested") return "Requested";
  return "Pending";
}

export function resolveLodModuleId(
  item: DocumentRequestItemState,
  masterRecords: EnterpriseDocumentMasterRecord[] | undefined,
): string {
  const master = masterRecords?.find((row) => row.code === item.typeRef);
  return master?.lodRules?.moduleId || item.moduleId || "";
}

export function groupQuickLodItems(input: {
  items: DocumentRequestItemState[];
  masterRecords?: EnterpriseDocumentMasterRecord[];
  participants?: LoanParticipant[];
  primaryBorrowerKind?: string | null;
}): QuickLodRow[] {
  const participants = input.participants ?? [];
  return input.items.map((item) => {
    const moduleId = resolveLodModuleId(item, input.masterRecords);
    const scope =
      resolveDocumentScopeForModule(moduleId) === "shared" ||
      resolveDocumentScopeForTypeRef(item.typeRef) === "shared"
        ? "shared"
        : "applicant";
    const companyOwned =
      input.primaryBorrowerKind === "company" ||
      item.ownerTypeLabel === "company" ||
      item.ownerRoleLabel === "company";
    const transaction =
      moduleId === "existing_loan" || item.typeRef.toLowerCase().includes("bt-");
    const groupId: QuickLodGroupId = transaction
      ? "transaction"
      : scope === "shared"
        ? "shared"
        : companyOwned
          ? "company"
          : "applicant";
    const participant = item.participantId
      ? participants.find((row) => row.id === item.participantId)
      : participants.find((row) => row.role === "primary_applicant") ?? participants[0];
    const groupLabel =
      groupId === "transaction"
        ? "Transaction-specific documents"
        : groupId === "shared"
          ? "Shared Opportunity documents"
          : groupId === "company"
            ? "Company documents"
            : "Individual applicant documents";
    return {
      item,
      groupId,
      groupLabel,
      ownerLabel:
        groupId === "shared" || groupId === "transaction"
          ? "Shared Opportunity"
          : participant
            ? `${participant.role === "primary_applicant" ? "Primary Applicant" : participant.role || "Applicant"} · ${participant.name}`
            : item.ownerName || "Applicant",
      moduleLabel:
        (moduleId && moduleId in EDIE_MODULE_LABELS
          ? EDIE_MODULE_LABELS[moduleId as keyof typeof EDIE_MODULE_LABELS]
          : item.moduleLabel) || "Document",
      classification: item.mandatory || item.critical ? "Mandatory" : "Optional",
      statusLabel: lodStatusLabel(item.status),
    };
  });
}

export function deriveMandatoryLodCompletion(items: DocumentRequestItemState[]): {
  mandatoryTotal: number;
  mandatoryComplete: number;
  optionalTotal: number;
  optionalComplete: number;
  percent: number;
} {
  const mandatory = items.filter((item) => item.mandatory || item.critical);
  const optional = items.filter((item) => !(item.mandatory || item.critical));
  const mandatoryComplete = mandatory.filter((item) => isLodItemReceived(item.status)).length;
  const optionalComplete = optional.filter((item) => isLodItemReceived(item.status)).length;
  return {
    mandatoryTotal: mandatory.length,
    mandatoryComplete,
    optionalTotal: optional.length,
    optionalComplete,
    percent: mandatory.length ? Math.round((mandatoryComplete / mandatory.length) * 100) : 0,
  };
}

function pdfEscape(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

export function buildQuickLodPdfBytes(input: {
  customerName: string;
  opportunityReference: string;
  productLabel: string;
  applicantProfile: string;
  constitutionLabel: string;
  rows: QuickLodRow[];
}): Uint8Array {
  const lines = [
    "Rupee Catalyst — List of Documents",
    `Customer: ${input.customerName}`,
    `Opportunity: ${input.opportunityReference}`,
    `Product: ${input.productLabel}`,
    `Applicant profile: ${input.applicantProfile}`,
    `Business constitution: ${input.constitutionLabel || "Not applicable"}`,
    "",
    ...input.rows.map(
      (row, index) =>
        `${index + 1}. [${row.classification}] ${row.item.label} · ${row.groupLabel} · ${row.statusLabel}`,
    ),
  ];
  const content = lines
    .map((line, index) => `BT /F1 10 Tf 40 ${780 - index * 14} Td (${pdfEscape(line.slice(0, 110))}) Tj ET`)
    .join("\n");
  const objects = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj",
    `4 0 obj << /Length ${content.length} >> stream\n${content}\nendstream endobj`,
    "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj",
  ];
  let offset = 9;
  const offsets = [0];
  const body = objects
    .map((object) => {
      offsets.push(offset);
      offset += object.length + 1;
      return object;
    })
    .join("\n");
  const xrefStart = 9 + body.length + 1;
  const xref = [
    "xref",
    "0 6",
    "0000000000 65535 f ",
    ...offsets.slice(1).map((value) => `${String(value).padStart(10, "0")} 00000 n `),
    "trailer << /Size 6 /Root 1 0 R >>",
    "startxref",
    String(xrefStart),
    "%%EOF",
  ].join("\n");
  return new TextEncoder().encode(`%PDF-1.4\n${body}\n${xref}`);
}

export function downloadQuickLodPdf(filename: string, bytes: Uint8Array): void {
  const copy = Uint8Array.from(bytes);
  const blob = new Blob([copy.buffer], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
