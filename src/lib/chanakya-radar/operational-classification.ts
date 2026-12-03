/**
 * Revised CHANAKYA Radar classification.
 * Rule order is lifecycle, product category, qualifying event, working days, then band.
 * Legacy Healthy Waiting, 999-day silence, hold-to-At-Risk, document counts,
 * task counts, terminal-lender counts and stage-age overrides are not used.
 */

import { getCanonicalProductByCode } from "@/constants/enterprise-product-master/canonical-catalog";
import { normalizeLenderCaseStage } from "@/constants/lender-pipeline";
import {
  RADAR_EXCLUDED_GROSS_STAGES,
  RADAR_FAST_PROCESSING_EXCEPTIONS,
  RADAR_FORWARD_STAGE_ORDER,
  RADAR_INACTIVITY_BANDS,
  RADAR_NON_QUALIFYING_EVENT_TYPES,
  type RadarInactivityBand,
  type RadarOperationalCategoryId,
  type RadarOperationalQuadrantId,
} from "@/constants/chanakya-radar-operational";
import {
  countWorkingDaysElapsed,
  type RadarWorkingDayPolicy,
} from "@/lib/chanakya-radar/working-days";
import type { LenderCaseStage } from "@/types/catalyst-one";

export type RadarTimelineEventInput = {
  id: string;
  eventType: string;
  occurredAt: string;
  summary?: string | null;
  payload?: Record<string, unknown> | null;
};

export type RadarOperationalDealInput = {
  dealId: string;
  productCode?: string | null;
  createdAt?: string | null;
  stageEnteredAt?: string | null;
  grossStage?: string | null;
  archived?: boolean;
  isDeleted?: boolean;
  lifecycleStatus?: string | null;
  events?: RadarTimelineEventInput[];
};

export type RadarClassifiedDeal = {
  status: "classified";
  dealId: string;
  quadrant: RadarOperationalQuadrantId;
  reason: string;
  category: RadarOperationalCategoryId;
  productCode: string;
  stage: LenderCaseStage;
  onHold: boolean;
  lastActivityLabel: string;
  lastActivityAt: string;
  activityKind: "creation" | "forward_progression" | "activity";
  workingDaysSinceActivity: number;
  stageAgeWorkingDays: number | null;
  nextThreshold: string;
  stageAgeException: string | null;
};

export type RadarOperationalResult =
  | RadarClassifiedDeal
  | { status: "excluded"; dealId: string; reason: string }
  | {
      status: "held";
      dealId: string;
      reason: string;
      productCode: string | null;
      stage: "hold";
    }
  | { status: "unclassified"; dealId: string; productCode: string | null; reason: string }
  | { status: "data_quality"; dealId: string; reason: string };

const NON_QUALIFYING = new Set<string>(RADAR_NON_QUALIFYING_EVENT_TYPES);
const EXCLUDED = new Set<string>(RADAR_EXCLUDED_GROSS_STAGES);
const FAST_EXCEPTIONS = new Set<string>(RADAR_FAST_PROCESSING_EXCEPTIONS);
const FORWARD_INDEX = new Map<string, number>(
  RADAR_FORWARD_STAGE_ORDER.map((stage, index) => [stage, index]),
);

function payloadText(event: RadarTimelineEventInput, key: string): string {
  const value = event.payload?.[key];
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function documentLabel(event: RadarTimelineEventInput): string {
  const status =
    payloadText(event, "toStatus") ||
    payloadText(event, "status") ||
    payloadText(event, "documentStatus");
  if (status === "rejected") return "Document rejected";
  if (status === "verified" || status === "approved") return "Document verified";
  if (status === "submitted") return "Document submitted";
  if (event.eventType === "document_attached") return "Document attached";
  return "Document status updated";
}

function taskLabel(event: RadarTimelineEventInput): string {
  if (event.eventType === "task_created") return "Task created";
  const status = payloadText(event, "status") || payloadText(event, "taskStatus");
  if (event.eventType === "task_completed" || status === "completed") return "Task completed";
  return "Task updated";
}

export function describeQualifyingEvent(
  event: RadarTimelineEventInput,
): { qualifies: boolean; label: string; kind: "creation" | "stage" | "activity" } {
  const type = event.eventType.trim().toLowerCase();
  if (!type || NON_QUALIFYING.has(type)) {
    return { qualifies: false, label: "", kind: "activity" };
  }
  switch (type) {
    case "deal_created":
      return { qualifies: true, label: "Deal created", kind: "creation" };
    case "stage_transition":
      return { qualifies: true, label: "Stage transition", kind: "stage" };
    case "task_created":
    case "task_updated":
    case "task_completed":
      return { qualifies: true, label: taskLabel(event), kind: "activity" };
    case "document_attached":
    case "document_uploaded":
    case "document_status_changed":
    case "document_submitted":
      return { qualifies: true, label: documentLabel(event), kind: "activity" };
    case "communication_sent":
    case "contacted":
    case "email_sent":
    case "email_received":
    case "call_recorded":
      return { qualifies: true, label: "Communication recorded", kind: "activity" };
    case "note_added":
    case "activity_recorded":
    case "activity_updated":
      return { qualifies: true, label: "Operational note recorded", kind: "activity" };
    case "counterparty_assigned":
    case "counterparty_updated":
    case "counterparty_removed":
      return { qualifies: true, label: "Lender processing update", kind: "activity" };
    case "approval_completed":
      return { qualifies: true, label: "Sanction update recorded", kind: "activity" };
    case "restored":
      return { qualifies: true, label: "Deal reopened", kind: "activity" };
    default:
      return { qualifies: false, label: "", kind: "activity" };
  }
}

function knownStage(raw: string | null | undefined): LenderCaseStage | null {
  if (!raw?.trim()) return null;
  const key = raw.trim().toLowerCase().replace(/\s+/g, "_");
  if (FORWARD_INDEX.has(key) || key === "hold" || key === "lost" || key === "post_disbursement_confirmation") {
    return normalizeLenderCaseStage(key);
  }
  const normalized = normalizeLenderCaseStage(key);
  if (FORWARD_INDEX.has(normalized) || normalized === "lost" || normalized === "hold") {
    return normalized;
  }
  return null;
}

function isForwardTransition(event: RadarTimelineEventInput): boolean {
  const fromRaw =
    payloadText(event, "fromGrossStage") ||
    payloadText(event, "fromStage") ||
    payloadText(event, "previousStage");
  const toRaw =
    payloadText(event, "toGrossStage") ||
    payloadText(event, "toStage") ||
    payloadText(event, "newStage");
  const from = knownStage(fromRaw);
  const to = knownStage(toRaw);
  if (!from || !to) return false;
  if (from === "hold" || from === "lost" || to === "hold" || to === "lost") return false;
  if (to === "post_disbursement_confirmation") return false;
  const fromIndex = FORWARD_INDEX.get(from);
  const toIndex = FORWARD_INDEX.get(to);
  if (fromIndex == null || toIndex == null) return false;
  return toIndex > fromIndex;
}

export function resolveRadarOperationalCategory(productCode: string | null | undefined): {
  category: RadarOperationalCategoryId | null;
  canonical: string | null;
  basis:
    | "explicit_fast_exception"
    | "product_master_secured"
    | "product_master_unsecured"
    | "unmapped";
} {
  const product = getCanonicalProductByCode(productCode);
  if (!product) return { category: null, canonical: null, basis: "unmapped" };
  if (FAST_EXCEPTIONS.has(product.code)) {
    return { category: "unsecured_fast", canonical: product.code, basis: "explicit_fast_exception" };
  }
  if (product.isSecured) {
    return { category: "secured_standard", canonical: product.code, basis: "product_master_secured" };
  }
  return { category: "unsecured_fast", canonical: product.code, basis: "product_master_unsecured" };
}

function categoryForProduct(productCode: string | null | undefined): {
  category: RadarOperationalCategoryId | null;
  canonical: string | null;
} {
  const resolved = resolveRadarOperationalCategory(productCode);
  return { category: resolved.category, canonical: resolved.canonical };
}

function dedupedQualifying(events: RadarTimelineEventInput[]): RadarTimelineEventInput[] {
  const byId = new Map<string, RadarTimelineEventInput>();
  for (const event of events) {
    if (!describeQualifyingEvent(event).qualifies) continue;
    const parsed = new Date(event.occurredAt);
    if (Number.isNaN(parsed.getTime())) continue;
    const existing = byId.get(event.id);
    if (!existing || parsed.getTime() < new Date(existing.occurredAt).getTime()) {
      byId.set(event.id, event);
    }
  }
  return [...byId.values()];
}

function bandQuadrant(
  days: number,
  band: RadarInactivityBand,
  kind: "creation" | "forward_progression" | "activity",
): RadarOperationalQuadrantId {
  if (days > band.needsAttentionMax) return "at_risk";
  if (days > band.followUpMax) return "needs_attention";
  if (kind === "activity") return "follow_up_required";
  if (days > band.onTrackMax) return "follow_up_required";
  return "on_track";
}

function nextThreshold(
  quadrant: RadarOperationalQuadrantId,
  band: RadarInactivityBand,
): string {
  if (quadrant === "on_track") {
    return `Follow-up Required after ${band.onTrackMax + 1} working days`;
  }
  if (quadrant === "follow_up_required") {
    return `Needs Attention after ${band.followUpMax + 1} working days`;
  }
  if (quadrant === "needs_attention") {
    return `At Risk after ${band.needsAttentionMax + 1} working days`;
  }
  return `At Risk from ${band.needsAttentionMax + 1} working days`;
}

function reasonFor(input: {
  quadrant: RadarOperationalQuadrantId;
  kind: "creation" | "forward_progression" | "activity";
  days: number;
  label: string;
  onHold: boolean;
}): string {
  const hold = input.onHold ? "On Hold. " : "";
  if (input.kind === "activity" && input.quadrant === "follow_up_required") {
    return `${hold}${input.label}. Operational activity recorded; awaiting forward stage progression.`;
  }
  if (input.kind === "forward_progression" && input.quadrant === "on_track") {
    return `${hold}Forward stage progression. ${input.days} working days since the stage change.`;
  }
  if (input.kind === "creation" && input.quadrant === "on_track") {
    return `${hold}New Deal within the initial freshness window. ${input.days} working days since creation.`;
  }
  return `${hold}No qualifying activity for ${input.days} working days.`;
}

export function classifyRadarOperationalDeal(
  deal: RadarOperationalDealInput,
  policy: RadarWorkingDayPolicy,
  asOf: Date,
): RadarOperationalResult {
  const stage = knownStage(deal.grossStage) ?? normalizeLenderCaseStage(deal.grossStage ?? undefined);
  const lifecycle = (deal.lifecycleStatus ?? "").trim().toLowerCase();
  if (
    deal.archived ||
    deal.isDeleted ||
    EXCLUDED.has(stage) ||
    EXCLUDED.has(lifecycle)
  ) {
    return {
      status: "excluded",
      dealId: deal.dealId,
      reason: "Terminal or inactive lifecycle. Radar does not classify this Deal.",
    };
  }

  if (stage === "hold" || lifecycle === "hold" || lifecycle === "on_hold") {
    const heldProduct = categoryForProduct(deal.productCode);
    return {
      status: "held",
      dealId: deal.dealId,
      reason:
        "Intentionally held. Excluded from the four active health classifications. The Deal lifecycle remains Hold.",
      productCode: heldProduct.canonical ?? deal.productCode ?? null,
      stage: "hold",
    };
  }

  const product = categoryForProduct(deal.productCode);
  if (!product.category || !product.canonical) {
    return {
      status: "unclassified",
      dealId: deal.dealId,
      productCode: product.canonical ?? deal.productCode ?? null,
      reason: "Product code is not in the Radar operational category map.",
    };
  }

  const qualifying = dedupedQualifying(deal.events ?? []);
  qualifying.sort(
    (a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime(),
  );
  const latest = qualifying[qualifying.length - 1];
  const created = deal.createdAt ? new Date(deal.createdAt) : null;
  const anchorInstant = latest ? new Date(latest.occurredAt) : created;
  if (!anchorInstant || Number.isNaN(anchorInstant.getTime())) {
    return {
      status: "data_quality",
      dealId: deal.dealId,
      reason: "No qualifying activity timestamp and no creation timestamp.",
    };
  }

  let kind: "creation" | "forward_progression" | "activity" = "creation";
  let label = "Deal created";
  if (latest) {
    const described = describeQualifyingEvent(latest);
    label = described.label;
    const summary = latest.summary?.trim();
    if (summary && described.kind === "activity" && !label.toLowerCase().includes(summary.toLowerCase())) {
      label = `${label} — ${summary}`;
    }
    if (described.kind === "stage" && isForwardTransition(latest)) {
      kind = "forward_progression";
      label = "Forward stage progression";
    } else if (described.kind === "creation") {
      kind = "creation";
    } else {
      kind = "activity";
    }
  }

  const elapsed = countWorkingDaysElapsed(anchorInstant, asOf, policy);
  if (elapsed == null) {
    return {
      status: "data_quality",
      dealId: deal.dealId,
      reason: "Activity or creation timestamp could not be compared with the snapshot time.",
    };
  }

  const band = RADAR_INACTIVITY_BANDS[product.category];
  const quadrant = bandQuadrant(elapsed, band, kind);
  const onHold = stage === "hold";
  let stageAge: number | null = null;
  let stageAgeException: string | null = null;
  if (deal.stageEnteredAt) {
    const entered = new Date(deal.stageEnteredAt);
    stageAge = Number.isNaN(entered.getTime())
      ? null
      : countWorkingDaysElapsed(entered, asOf, policy);
    if (stageAge == null) {
      stageAgeException = "Stage-entry timestamp could not be converted to working days.";
    }
  } else {
    stageAgeException = "Stage-entry timestamp is missing.";
  }

  return {
    status: "classified",
    dealId: deal.dealId,
    quadrant,
    reason: reasonFor({ quadrant, kind, days: elapsed, label, onHold }),
    category: product.category,
    productCode: product.canonical,
    stage,
    onHold,
    lastActivityLabel: label,
    lastActivityAt: anchorInstant.toISOString(),
    activityKind: kind,
    workingDaysSinceActivity: elapsed,
    stageAgeWorkingDays: stageAge,
    nextThreshold: nextThreshold(quadrant, band),
    stageAgeException,
  };
}
