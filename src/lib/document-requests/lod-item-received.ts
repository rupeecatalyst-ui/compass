/**
 * Persisted Opportunity LOD received-state helpers.
 * Requirement satisfaction stays on Document Registry / request item status.
 */

const RECEIVED_STATUSES = new Set([
  "uploaded",
  "under_verification",
  "under_review",
  "verified",
]);

export function isLodItemReceived(status: string | null | undefined): boolean {
  return RECEIVED_STATUSES.has(String(status || "").trim().toLowerCase());
}

export function lodStatusFromDocument(input: {
  currentStatus?: string | null;
  verifiedAt?: Date | string | null;
}): string {
  const current = String(input.currentStatus || "pending").trim().toLowerCase();
  if (current === "verified" || current === "rejected" || current === "re_upload_required") {
    return current;
  }
  if (input.verifiedAt) return "verified";
  if (isLodItemReceived(current)) return current;
  return "uploaded";
}
