import {
  DIGITAL_LEAD_STATUS_LABELS,
  type DigitalLeadStatus,
} from "@/constants/digital-lead-workbench";

export function isDigitalLeadStatus(value: string | null | undefined): value is DigitalLeadStatus {
  return Boolean(value && value in DIGITAL_LEAD_STATUS_LABELS);
}

export function deriveDigitalLeadStatus(input: {
  overlayStatus?: string | null;
  opportunityId?: string | null;
  assignedUserId?: string | null;
  firstRespondedAt?: Date | string | null;
  hasOpenFollowUp?: boolean;
}): DigitalLeadStatus {
  if (input.overlayStatus === "dropped") return "dropped";
  if (input.opportunityId) return "converted";
  if (input.overlayStatus === "on_hold") return "on_hold";
  if (input.hasOpenFollowUp || input.overlayStatus === "follow_up") return "follow_up";
  if (
    input.overlayStatus === "in_progress" ||
    input.assignedUserId ||
    input.firstRespondedAt
  ) {
    return "in_progress";
  }
  return "new";
}

export function isUnattendedActionable(input: {
  status: DigitalLeadStatus;
  assignedUserId?: string | null;
  firstRespondedAt?: Date | string | null;
  assistanceStatus?: string | null;
  overdueFollowUp?: boolean;
}): boolean {
  if (input.status === "converted" || input.status === "dropped") return false;
  if (input.overdueFollowUp) return true;
  if (input.status === "follow_up") return true;
  if (input.assistanceStatus === "requested" || input.assistanceStatus === "callback" || input.assistanceStatus === "message") {
    return true;
  }
  if (!input.assignedUserId) return true;
  if (input.status === "new" && !input.firstRespondedAt) return true;
  return false;
}

export function priorityLabel(input: {
  status: DigitalLeadStatus;
  assignedUserId?: string | null;
  assistanceStatus?: string | null;
  overdueFollowUp?: boolean;
  pendingFollowUp?: boolean;
}): string | null {
  if (input.status === "converted" || input.status === "dropped") return null;
  if (input.overdueFollowUp) return "Overdue follow-up";
  if (input.assistanceStatus === "callback") return "Callback requested";
  if (input.assistanceStatus === "requested" || input.assistanceStatus === "message") {
    return "Banker assistance requested";
  }
  if (!input.assignedUserId) return "Unassigned";
  if (input.status === "new") return "New unattended";
  if (input.pendingFollowUp) return "Pending follow-up";
  return null;
}

export function assertDropPayload(reason: unknown, remarks: unknown): { reason: string; remarks: string } {
  const nextReason = typeof reason === "string" ? reason.trim() : "";
  const nextRemarks = typeof remarks === "string" ? remarks.trim() : "";
  if (!nextReason) {
    throw Object.assign(new Error("A governed drop reason is required."), { status: 400, code: "DROP_REASON_REQUIRED" });
  }
  if (!nextRemarks) {
    throw Object.assign(new Error("Detailed remarks are required to drop a lead."), { status: 400, code: "DROP_REMARKS_REQUIRED" });
  }
  return { reason: nextReason, remarks: nextRemarks };
}
