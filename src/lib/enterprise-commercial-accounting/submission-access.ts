/**
 * Settlement submission authority.
 *
 * Source: users.role plus transaction access.
 * ADMIN and SUPER_ADMIN keep the existing Raise Invoice financial authority.
 * MANAGER and ANALYST may submit only when they are the Deal or Opportunity
 * owner, relationship manager, active assignee, or a reportingManagerId ancestor
 * of one of those people. VIEWER cannot submit. No new role is introduced.
 */
export const COMMERCIAL_SUBMISSION_PERMISSION_SOURCE =
  "users.role; EnterpriseDeal.primaryOwnerUserId; EnterpriseDeal.relationshipManagerUserId; EnterpriseOpportunity owner and relationship manager; EnterpriseDealAssignment.userId; User.reportingManagerId";

const OPERATIONAL_SUBMISSION_ROLES = new Set(["MANAGER", "ANALYST"]);

export function decideCommercialSubmission(input: {
  role: string | null | undefined;
  actorUserId: string | null | undefined;
  participantUserIds: readonly (string | null | undefined)[];
  supervisesParticipant: boolean;
}): { allowed: boolean; code: "ALLOWED" | "SUBMISSION_ROLE_DENIED" | "SUBMISSION_ACCESS_DENIED" } {
  const actorUserId = String(input.actorUserId ?? "").trim();
  const role = String(input.role ?? "").trim();
  if (!actorUserId) return { allowed: false, code: "SUBMISSION_ROLE_DENIED" };
  if (role === "ADMIN" || role === "SUPER_ADMIN") return { allowed: true, code: "ALLOWED" };
  if (!OPERATIONAL_SUBMISSION_ROLES.has(role)) return { allowed: false, code: "SUBMISSION_ROLE_DENIED" };
  const participants = new Set(
    input.participantUserIds.map((id) => String(id ?? "").trim()).filter(Boolean),
  );
  if (participants.has(actorUserId) || input.supervisesParticipant) {
    return { allowed: true, code: "ALLOWED" };
  }
  return { allowed: false, code: "SUBMISSION_ACCESS_DENIED" };
}

/**
 * Read scope for commercial metrics.
 * ADMIN and SUPER_ADMIN keep organisation totals.
 * MANAGER is limited to the existing reporting downline.
 * ANALYST is limited to their own authorised transactions.
 * VIEWER and every other role, including a partner session on this employee API, receive no commercial totals.
 */
export function commercialReadAudience(
  role: string | null | undefined,
): "organisation" | "hierarchy" | "own" | "denied" {
  const value = String(role ?? "").trim();
  if (value === "ADMIN" || value === "SUPER_ADMIN") return "organisation";
  if (value === "MANAGER") return "hierarchy";
  if (value === "ANALYST") return "own";
  return "denied";
}

export function explainNetUnavailable(reason: string | null | undefined): string {
  if (reason === "OPPORTUNITY_SPANS_PERIOD") {
    return "Net commercial revenue is unavailable for this financial period because an Opportunity spans the period. The shared partner and Advantage obligations stay visible once and are not split.";
  }
  if (reason === "OPPORTUNITY_SPANS_FILTER") {
    return "Net commercial revenue is unavailable for this employee, product, or lender filter because an Opportunity spans the filter. Shared obligations are not allocated.";
  }
  if (!reason) return "Net commercial revenue is unavailable.";
  return `Net commercial revenue is unavailable (${reason}). Shared obligations are not shown as zero.`;
}
