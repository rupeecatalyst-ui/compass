/**
 * Digital Lead Workbench activity ownership.
 * Prefer Opportunity-level association. Contact-only matching is allowed only
 * when the open lead has no Opportunity. An explicit mismatching leadKey stays excluded.
 */

import type { EnterpriseActivityEvent } from "@/types/enterprise-activity-registry";

export type DigitalLeadActivityScope = {
  leadKey: string;
  contactId?: string | null;
  opportunityId?: string | null;
  quickCompareSessionId?: string | null;
};

export function leadActivityKeys(detail: DigitalLeadActivityScope): Set<string> {
  return new Set(
    [
      detail.leadKey,
      detail.opportunityId ? `opp:${detail.opportunityId}` : null,
      detail.quickCompareSessionId ? `qc:${detail.quickCompareSessionId}` : null,
    ].filter((value): value is string => Boolean(value)),
  );
}

export function digitalLeadEventBelongsToLead(
  event: Pick<EnterpriseActivityEvent, "payload" | "sourceEventId" | "opportunityId" | "contactId">,
  detail: DigitalLeadActivityScope,
): boolean {
  const keys = leadActivityKeys(detail);
  const payloadKey = typeof event.payload?.leadKey === "string" ? event.payload.leadKey : null;
  if (payloadKey) return keys.has(payloadKey);

  const sourceEventId = event.sourceEventId ?? "";
  for (const key of keys) {
    if (sourceEventId.startsWith(`digital-lead:${key}:`)) return true;
  }

  if (event.opportunityId) {
    return Boolean(detail.opportunityId && event.opportunityId === detail.opportunityId);
  }

  return Boolean(
    !detail.opportunityId &&
      detail.contactId &&
      event.contactId &&
      event.contactId === detail.contactId,
  );
}
