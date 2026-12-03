/**
 * CO-SPRINT-098 — Deal Registry projection from LoanFile SSOT.
 *
 * CO-C1-HEALTH-REMEDIATION-001 — DEPRECATED for operational reads.
 * Canonical My Deals / registry list path is Enterprise Deal API →
 * `mapEnterpriseDealToDealRegistryRow` via `loadMyDealsDealRegistryRows`.
 * Do not wire new surfaces to `mapLoanFileToDealRegistryRow` / `listDealRegistryRows`.
 * Residual helpers remain for filter/sort utilities only until Architecture Cleanup.
 */

import type { LoanFile } from "@/types/catalyst-one";
import { STAGE_LABELS } from "@/constants/loan-stage-master";
import { getSubStatusLabel } from "@/constants/loan-stage-master";
import {
  LENDER_CASE_STAGE_LABELS,
  normalizeLenderCaseStage,
} from "@/constants/lender-pipeline";
import { opportunityNumberForFile } from "@/lib/enterprise-credit-workspace";
import { formatINR } from "@/lib/format-currency";
import type { DealRegistryFilters, DealRegistryRow, DealRegistrySortField } from "@/types/deal-registry";
import {
  matchesDealActivityFilter,
  matchesDealStageFilter,
} from "@/lib/my-deals/classify-deal-activity";
import { DEMO_CURRENT_RM } from "@/constants/customer-360";
import {
  actorCanSeeCase,
} from "@/lib/enterprise-case-visibility";
import { HIERARCHY_VISIBILITY_EXTENSION_KEY } from "@/types/assigned-users";

function formatWhen(iso: string): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}

/** Enterprise list timestamp — e.g. 05 Jul 2026, 10:42 AM */
function formatWhenTime(iso: string): string {
  if (!iso) return "—";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    const datePart = d.toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
    const timePart = d.toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
    return `${datePart}, ${timePart}`;
  } catch {
    return iso;
  }
}

function lastActivityIso(file: LoanFile): string {
  return file.timeline?.[0]?.timestamp || file.createdAt || file.loginDate || "";
}

function riskFromFile(file: LoanFile): string {
  if (file.status === "delayed" || file.isDelayed) return "High";
  if (file.status === "at_risk" || file.isUrgent) return "Medium";
  return "Low";
}

function selectedLender(file: LoanFile): string {
  const primary = file.lenders?.find((l) => l.isPrimary)?.lender;
  return primary || file.lender || "—";
}

export function mapLoanFileToDealRegistryRow(file: LoanFile): DealRegistryRow {
  const last = lastActivityIso(file);
  const opportunityNumber =
    file.opportunityNumber?.trim() || opportunityNumberForFile(file);
  const dealId = file.dealNumber?.trim() || opportunityNumber;
  const amount = file.requiredAmount || file.loanAmount || 0;
  const roi = file.finalRoi ?? file.interestRate ?? 0;
  const docsPending = (file.documents ?? []).filter((d) => d.status !== "verified").length;
  const tasksPending = (file.tasks ?? []).filter((t) => !t.completed).length;
  const assignedUsers = file.relationshipManager?.trim()
    ? [
        {
          id: file.enterpriseDealId
            ? `rm:${file.enterpriseDealId}`
            : `rm:${file.id}`,
          name: file.relationshipManager.trim(),
        },
      ]
    : [];
  const primaryLender = file.lenders?.find((l) => l.isPrimary) ?? file.lenders?.[0];
  const lenderStage = normalizeLenderCaseStage(
    primaryLender?.caseStage || file.stage || "identified",
  );

  return {
    id: file.id,
    enterpriseDealId: file.enterpriseDealId?.trim() || undefined,
    opportunityId: file.enterpriseOpportunityId?.trim() || undefined,
    dealId,
    opportunityNumber,
    customerType: file.employmentType || undefined,
    fileNumber: file.fileNumber,
    borrowerName: file.customerName,
    contactNumber: file.customerMobile || "—",
    product: file.loanProduct || "—",
    loanAmount: amount,
    loanAmountLabel: formatINR(amount),
    assignedRm: file.relationshipManager || "—",
    assignedUsers,
    rowVersion: file.enterpriseDealRowVersion,
    lendingExtension: null,
    grossStage: file.stage,
    lenderCaseStage: lenderStage,
    lifecycleStatus: primaryLender?.lifecycleStatus,
    grossStageLabel:
      String(primaryLender?.lifecycleStatus ?? "").toLowerCase() === "cancelled"
        ? "Cancelled"
        : LENDER_CASE_STAGE_LABELS[lenderStage] ?? STAGE_LABELS[file.stage] ?? file.stage,
    subStage: getSubStatusLabel(file.stage, file.stageSubStatus) || "—",
    selectedLender: selectedLender(file),
    expectedRevenue: file.expectedRevenue ?? 0,
    expectedRevenueLabel: formatINR(file.expectedRevenue ?? 0),
    priority: file.priority,
    lastActivity: last,
    lastActivityLabel: formatWhenTime(last),
    dateCreated: file.createdAt || file.loginDate || "",
    dateCreatedLabel: formatWhenTime(file.createdAt || file.loginDate || ""),
    lastModified: last,
    lastModifiedLabel: formatWhen(last),
    status: file.status,
    statusLabel: String(file.status ?? "—").replace(/_/g, " "),
    city: file.city || "—",
    state: file.state || "—",
    source: file.source || file.sourceContactName || "—",
    channelPartner: file.sourceContactName || "—",
    creditExecutive: "—",
    operationsExecutive: "—",
    branch: file.lenders?.find((l) => l.isPrimary)?.branch || "—",
    sanctionAmount: file.sanctionAmount ?? 0,
    sanctionAmountLabel: formatINR(file.sanctionAmount ?? 0),
    disbursedAmount: file.disbursementAmount ?? 0,
    disbursedAmountLabel: formatINR(file.disbursementAmount ?? 0),
    roi,
    roiLabel: roi ? `${roi.toFixed(2)}%` : "—",
    tatDays: file.daysInStage ?? 0,
    nextFollowUp: "—",
    documentsPending: docsPending,
    tasksPending,
    riskIndicator: riskFromFile(file),
    productFamily: "lending",
  };
}

export function listDealRegistryRows(files: LoanFile[]): DealRegistryRow[] {
  return files
    .filter((f) => f.stage !== undefined && !f.archived)
    .map(mapLoanFileToDealRegistryRow)
    .sort((a, b) => b.lastActivity.localeCompare(a.lastActivity));
}

export function filterDealRegistryRows(
  rows: DealRegistryRow[],
  filters: DealRegistryFilters,
  currentRm?: string,
  visibility?: {
    actorUserId?: string | null;
    role?: string | null;
    downlineUserIds?: string[] | null;
  },
): DealRegistryRow[] {
  const rm = currentRm?.trim() || DEMO_CURRENT_RM;
  const q = filters.search.trim().toLowerCase();
  const amountMin = filters.amountMin ? Number(filters.amountMin) : null;
  const amountMax = filters.amountMax ? Number(filters.amountMax) : null;
  const revenueMin = filters.revenueMin ? Number(filters.revenueMin) : null;
  const revenueMax = filters.revenueMax ? Number(filters.revenueMax) : null;
  const createdFrom = filters.dateCreatedFrom ? new Date(filters.dateCreatedFrom).getTime() : null;
  const createdTo = filters.dateCreatedTo ? new Date(filters.dateCreatedTo).getTime() : null;
  const updatedFrom = filters.lastUpdatedFrom ? new Date(filters.lastUpdatedFrom).getTime() : null;
  const updatedTo = filters.lastUpdatedTo ? new Date(filters.lastUpdatedTo).getTime() : null;
  const colBorrower = filters.columnBorrower.trim().toLowerCase();
  const colDeal = filters.columnDealId.trim().toLowerCase();

  return rows.filter((row) => {
    if (filters.scope === "my_deals") {
      if (visibility?.actorUserId) {
        const ext =
          row.lendingExtension && typeof row.lendingExtension === "object"
            ? (row.lendingExtension as Record<string, unknown>)
            : {};
        const hierarchyRaw = ext[HIERARCHY_VISIBILITY_EXTENSION_KEY];
        const hierarchyVisibilityUserIds = Array.isArray(hierarchyRaw)
          ? hierarchyRaw.filter((v): v is string => typeof v === "string")
          : [];
        const ok = actorCanSeeCase(
          {
            userId: visibility.actorUserId,
            role: visibility.role,
            displayName: rm,
          },
          {
            assignedUserIds: (row.assignedUsers ?? []).map((u) => u.id),
            assignedUserNames: (row.assignedUsers ?? []).map((u) => u.name),
            relationshipManagerName: row.assignedRm,
            hierarchyVisibilityUserIds,
          },
          {
            scope: "my_portfolio",
            downlineUserIds: visibility.actorUserId ? [visibility.actorUserId] : [],
          },
        );
        if (!ok) return false;
      } else if (row.assignedRm !== rm) {
        return false;
      }
    }
    // my_team / all: server Deal search already applies Role∪Hierarchy∪Assignment for non-org-wide roles.
    if (q) {
      const hay = [
        row.borrowerName,
        row.dealId,
        row.opportunityNumber,
        row.fileNumber,
        row.product,
        row.assignedRm,
        row.selectedLender,
        row.city,
        row.contactNumber,
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (filters.product !== "all" && row.product !== filters.product) return false;
    if (filters.grossStage !== "all" && !matchesDealStageFilter(row, filters.grossStage)) {
      return false;
    }
    if (!matchesDealActivityFilter(row, filters.activity)) return false;
    if (filters.subStage !== "all" && row.subStage !== filters.subStage) return false;
    if (filters.assignedRm !== "all" && row.assignedRm !== filters.assignedRm) return false;
    if (filters.lender !== "all" && row.selectedLender !== filters.lender) return false;
    if (filters.branch !== "all" && row.branch !== filters.branch) return false;
    if (filters.city !== "all" && row.city !== filters.city) return false;
    if (filters.state !== "all" && row.state !== filters.state) return false;
    if (filters.priority !== "all" && row.priority !== filters.priority) return false;
    if (filters.status !== "all" && row.status !== filters.status) return false;
    if (filters.source !== "all" && row.source !== filters.source) return false;
    if (
      filters.advantageCommitted !== "all" &&
      (row.advantageCommittedStatus ?? "not_applicable") !== filters.advantageCommitted
    ) {
      return false;
    }
    if (amountMin != null && !Number.isNaN(amountMin) && row.loanAmount < amountMin) return false;
    if (amountMax != null && !Number.isNaN(amountMax) && row.loanAmount > amountMax) return false;
    if (revenueMin != null && !Number.isNaN(revenueMin) && row.expectedRevenue < revenueMin) {
      return false;
    }
    if (revenueMax != null && !Number.isNaN(revenueMax) && row.expectedRevenue > revenueMax) {
      return false;
    }
    if (createdFrom != null && !Number.isNaN(createdFrom)) {
      const t = new Date(row.dateCreated).getTime();
      if (Number.isNaN(t) || t < createdFrom) return false;
    }
    if (createdTo != null && !Number.isNaN(createdTo)) {
      const t = new Date(row.dateCreated).getTime();
      if (Number.isNaN(t) || t > createdTo + 86400000 - 1) return false;
    }
    if (updatedFrom != null && !Number.isNaN(updatedFrom)) {
      const t = new Date(row.lastActivity).getTime();
      if (Number.isNaN(t) || t < updatedFrom) return false;
    }
    if (updatedTo != null && !Number.isNaN(updatedTo)) {
      const t = new Date(row.lastActivity).getTime();
      if (Number.isNaN(t) || t > updatedTo + 86400000 - 1) return false;
    }
    if (colBorrower && !row.borrowerName.toLowerCase().includes(colBorrower)) return false;
    if (colDeal && !row.dealId.toLowerCase().includes(colDeal)) return false;
    return true;
  });
}

export function sortDealRegistryRows(
  rows: DealRegistryRow[],
  field: DealRegistrySortField,
  direction: "asc" | "desc",
): DealRegistryRow[] {
  const dir = direction === "asc" ? 1 : -1;
  // Opportunity-level sorts belong on OpportunityRegistryGroup (CO-UX-018).
  const rowField: keyof DealRegistryRow =
    field === "opportunityHealth" || field === "activeDealCount"
      ? "lastActivity"
      : (field as keyof DealRegistryRow);
  return [...rows].sort((a, b) => {
    const av = a[rowField];
    const bv = b[rowField];
    if (typeof av === "number" && typeof bv === "number") return (av - bv) * dir;
    return String(av).localeCompare(String(bv)) * dir;
  });
}

export function uniqueDealValues(
  rows: DealRegistryRow[],
  key: keyof DealRegistryRow,
): string[] {
  return [
    ...new Set(
      rows
        .map((r) => String(r[key] ?? ""))
        .filter((v) => v && v !== "—"),
    ),
  ].sort();
}

export function exportDealRegistryCsv(rows: DealRegistryRow[]): string {
  const headers = [
    "Deal ID",
    "Opportunity",
    "Borrower Name",
    "Product",
    "Loan Amount",
    "Advantage Committed (₹)",
    "Assigned RM",
    "Gross Stage",
    "Sub Stage",
    "Selected Lender",
    "Expected Revenue",
    "Priority",
    "Last Activity",
    "Created Date & Time",
    "Status",
    "Contact Number",
    "City",
    "Source",
    "Channel Partner",
    "Sanction Amount",
    "Disbursed Amount",
    "ROI",
    "TAT",
    "Documents Pending",
    "Tasks Pending",
    "Risk Indicator",
  ];
  const lines = rows.map((r) =>
    [
      r.dealId,
      r.opportunityNumber,
      r.borrowerName,
      r.product,
      r.loanAmount,
      r.advantageCommittedDisplay ?? "Not applicable",
      r.assignedRm,
      r.grossStageLabel,
      r.subStage,
      r.selectedLender,
      r.expectedRevenue,
      r.priority,
      r.lastActivityLabel,
      r.dateCreatedLabel,
      r.statusLabel,
      r.contactNumber,
      r.city,
      r.source,
      r.channelPartner,
      r.sanctionAmount,
      r.disbursedAmount,
      r.roiLabel,
      r.tatDays,
      r.documentsPending,
      r.tasksPending,
      r.riskIndicator,
    ]
      .map((v) => `"${String(v).replace(/"/g, '""')}"`)
      .join(","),
  );
  return [headers.join(","), ...lines].join("\n");
}
