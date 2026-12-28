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
import { governedDocumentPeriod, stripNonDurationPeriodSuffix } from "@/lib/document-center/quick-lod-decisions";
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
    const masterPeriod = governedDocumentPeriod(
      input.masterRecords?.find((row) => row.code === item.typeRef)?.requirementPeriod,
    );
    const casePeriod = governedDocumentPeriod(item.period);
    const displayItem = {
      ...item,
      label: stripNonDurationPeriodSuffix(item.label),
      period: casePeriod || masterPeriod || undefined,
    };
    const customShared =
      Boolean(item.custom) &&
      (item.ownerScope === "security" ||
        item.ownerRoleLabel === "Shared" ||
        (!item.participantId && /shared opportunity/i.test(item.ownerName || "")));
    const scope = customShared
      ? "shared"
      : item.custom
        ? "applicant"
        : resolveDocumentScopeForModule(moduleId) === "shared" ||
            resolveDocumentScopeForTypeRef(item.typeRef) === "shared"
          ? "shared"
          : "applicant";
    const ownerParticipant = item.participantId
      ? participants.find((row) => row.id === item.participantId) ||
        participants.find((row) => row.entityId === item.participantId)
      : undefined;
    const companyOwned =
      ownerParticipant?.entityType === "company" ||
      item.ownerTypeLabel === "company" ||
      item.ownerRoleLabel === "company" ||
      (item.ownerRoleLabel || "").toLowerCase().includes("company") ||
      (moduleId === "business_constitution" &&
        (input.primaryBorrowerKind === "company" ||
          ownerParticipant?.role === "primary_applicant" ||
          !item.participantId)) ||
      (input.primaryBorrowerKind === "company" && !item.participantId);
    const companyName =
      participants.find((row) => row.entityType === "company")?.name ||
      (ownerParticipant?.entityType === "company" ? ownerParticipant.name : undefined);
    const transaction =
      moduleId === "existing_loan" || item.typeRef.toLowerCase().includes("bt-");
    const groupId: QuickLodGroupId = transaction
      ? "transaction"
      : scope === "shared"
        ? "shared"
        : companyOwned
          ? "company"
          : "applicant";
    const participant = ownerParticipant
      ? ownerParticipant
      : item.participantId || item.ownerName
        ? undefined
        : participants.find((row) => row.role === "primary_applicant") ?? participants[0];
    const applicantIndex = participant
      ? participants.filter((row) => row.entityType !== "company").findIndex((row) => row.id === participant.id)
      : -1;
    const groupLabel =
      groupId === "transaction"
        ? "Transaction-specific documents"
        : groupId === "shared"
          ? "Shared Opportunity documents"
          : groupId === "company"
            ? `Company documents${companyName ? ` — ${companyName}` : ""}`
            : participant
              ? `Applicant ${Math.max(applicantIndex, 0) + 1} — ${participant.name}`
              : item.ownerName
                ? `Applicant — ${item.ownerName}`
                : "Individual applicant documents";
    return {
      item: {
        ...displayItem,
        label:
          displayItem.period && !displayItem.label.includes(displayItem.period)
            ? `${displayItem.label} — ${displayItem.period}`
            : displayItem.label,
      },
      groupId,
      groupLabel,
      ownerLabel:
        groupId === "shared" || groupId === "transaction"
          ? "Shared Opportunity"
          : groupId === "company"
            ? companyName || "Company"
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
  }).sort((left, right) => {
    const rank = (row: QuickLodRow) => {
      const applicant = row.groupLabel.match(/^Applicant (\d+)/i);
      if (applicant) return Number(applicant[1]);
      if (row.groupId === "company") return 100;
      if (row.groupId === "shared") return 200;
      if (row.groupId === "transaction") return 300;
      return 400;
    };
    return rank(left) - rank(right);
  });
}

export function deriveMandatoryLodCompletion(items: DocumentRequestItemState[]): {
  mandatoryTotal: number;
  mandatoryComplete: number;
  optionalTotal: number;
  optionalComplete: number;
  percent: number;
} {
  const governed = items.filter((item) => !item.excluded || item.mandatory || item.critical);
  const mandatory = governed.filter((item) => item.mandatory || item.critical);
  const optional = items.filter((item) => !(item.mandatory || item.critical) && !item.excluded);
  const mandatoryComplete = mandatory.filter(
    (item) => !item.excluded && isLodItemReceived(item.status),
  ).length;
  const optionalComplete = optional.filter((item) => isLodItemReceived(item.status)).length;
  return {
    mandatoryTotal: mandatory.length,
    mandatoryComplete,
    optionalTotal: optional.length,
    optionalComplete,
    percent: mandatory.length ? Math.round((mandatoryComplete / mandatory.length) * 100) : 0,
  };
}

export function sortQuickLodRows(rows: QuickLodRow[]): QuickLodRow[] {
  const rank = (row: QuickLodRow) => {
    const applicant = row.groupLabel.match(/^Applicant (\d+)/i);
    if (applicant) return Number(applicant[1]);
    if (row.groupId === "company") return 100;
    if (row.groupId === "shared") return 200;
    if (row.groupId === "transaction") return 300;
    return 400;
  };
  return [...rows].sort((left, right) => rank(left) - rank(right));
}

export function customerFacingQuickLodRows(rows: QuickLodRow[]): QuickLodRow[] {
  return sortQuickLodRows(rows.filter((row) => !row.item.excluded));
}

export function formatQuickLodPlainText(input: {
  customerName: string;
  opportunityReference: string;
  productLabel: string;
  applicantProfile: string;
  constitutionLabel: string;
  rows: QuickLodRow[];
}): string {
  const visible = customerFacingQuickLodRows(input.rows);
  const groups = [...new Set(visible.map((row) => row.groupLabel))];
  const sections = groups.map((groupLabel) => {
    const groupRows = visible.filter((row) => row.groupLabel === groupLabel);
    const profileLine = groupRows[0]?.ownerLabel ? `${groupRows[0].ownerLabel}` : "";
    const lines = groupRows.map((row, index) => {
      const period = row.item.period && !row.item.label.includes(row.item.period) ? ` — ${row.item.period}` : "";
      return `${index + 1}. [${row.classification}] ${row.item.label}${period}`;
    });
    return [groupLabel, profileLine, ...lines].filter(Boolean).join("\n");
  });
  return [
    "Rupee Catalyst",
    "List of Documents",
    "",
    `Customer: ${input.customerName}`,
    `Opportunity: ${input.opportunityReference}`,
    `Product: ${input.productLabel}`,
    `Applicant profile: ${input.applicantProfile}`,
    `Business constitution: ${input.constitutionLabel || "Not applicable"}`,
    "",
    ...sections.flatMap((section) => [section, ""]),
  ]
    .join("\n")
    .trim();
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
  const lines = formatQuickLodPlainText({
    ...input,
    rows: input.rows.filter((row) => !row.item.excluded),
  }).split("\n");
  const pages: string[][] = [];
  for (let index = 0; index < lines.length; index += 48) {
    pages.push(lines.slice(index, index + 48));
  }
  const fontId = 3 + pages.length * 2;
  const kids = pages.map((_, pageIndex) => `${3 + pageIndex * 2} 0 R`).join(" ");
  const objects = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
    `2 0 obj << /Type /Pages /Kids [${kids}] /Count ${pages.length} >> endobj`,
    ...pages.flatMap((pageLines, pageIndex) => {
      const content = pageLines
        .map((line, index) => `BT /F1 10 Tf 40 ${760 - index * 14} Td (${pdfEscape(line.slice(0, 110))}) Tj ET`)
        .join("\n");
      const pageId = 3 + pageIndex * 2;
      const contentId = pageId + 1;
      return [
        `${pageId} 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${contentId} 0 R /Resources << /Font << /F1 ${fontId} 0 R >> >> >> endobj`,
        `${contentId} 0 obj << /Length ${content.length} >> stream\n${content}\nendstream endobj`,
      ];
    }),
    `${fontId} 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj`,
  ];
  let offset = 9;
  const offsets: number[] = [0];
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
    `0 ${objects.length + 1}`,
    "0000000000 65535 f ",
    ...offsets.slice(1).map((value) => `${String(value).padStart(10, "0")} 00000 n `),
    `trailer << /Size ${objects.length + 1} /Root 1 0 R >>`,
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
