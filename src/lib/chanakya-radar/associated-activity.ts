/**
 * Projects Deal-associated records from existing registries into Radar events.
 * Opportunity-only records are ignored. No second activity store is written.
 */

import type { RadarTimelineEventInput } from "@/lib/chanakya-radar/operational-classification";

export type RadarAssociatedRecord = {
  source:
    | "enterprise_task"
    | "deal_task"
    | "document_registry"
    | "deal_document"
    | "business_note"
    | "deal_note"
    | "deal_activity"
    | "inbound_email"
    | "outbound_email"
    | "conversation"
    | "activity_registry";
  id: string;
  dealId?: string | null;
  opportunityId?: string | null;
  occurredAt: string;
  action:
    | "created"
    | "updated"
    | "completed"
    | "uploaded"
    | "status_changed"
    | "received"
    | "sent"
    | "recorded";
  status?: string | null;
  channel?: string | null;
  summary?: string | null;
  /** Activity Registry source. Deal-timeline copies are skipped. */
  sourceSystem?: string | null;
  eventKind?: string | null;
  payload?: Record<string, unknown> | null;
};

const SKIPPED_REGISTRY_SOURCES = new Set([
  "deal_timeline",
  "snapshot",
  "radar_snapshot",
]);

const SKIPPED_REGISTRY_KINDS = new Set([
  "accounting",
  "heartbeat",
  "view",
  "viewed",
  "sync",
  "page_refresh",
]);

function callChannel(channel: string | null | undefined): boolean {
  const value = (channel ?? "").toLowerCase();
  return /call|phone|telephone|voice/.test(value);
}

function eventFor(record: RadarAssociatedRecord): RadarTimelineEventInput | null {
  const dealId = record.dealId?.trim();
  if (!dealId) return null;
  const occurredAt = record.occurredAt;
  if (!occurredAt) return null;

  if (record.source === "activity_registry") {
    const system = (record.sourceSystem ?? "").toLowerCase();
    const kind = (record.eventKind ?? "").toLowerCase();
    if (SKIPPED_REGISTRY_SOURCES.has(system) || SKIPPED_REGISTRY_KINDS.has(kind)) return null;
    if (kind === "tasks" || system === "ete" || system === "tasks") {
      const completed = (record.status ?? "").toLowerCase() === "completed" || record.action === "completed";
      const created = record.action === "created";
      return {
        id: `activity:${record.id}`,
        eventType: completed ? "task_completed" : created ? "task_created" : "task_updated",
        occurredAt,
        summary: record.summary ?? null,
        payload: { status: record.status ?? null, dealId },
      };
    }
    if (kind === "documents") {
      return {
        id: `activity:${record.id}`,
        eventType: record.action === "status_changed" ? "document_status_changed" : "document_uploaded",
        occurredAt,
        summary: record.summary ?? null,
        payload: { toStatus: record.status ?? null, dealId },
      };
    }
    if (kind === "notes") {
      return {
        id: `activity:${record.id}`,
        eventType: "note_added",
        occurredAt,
        summary: record.summary ?? null,
        payload: { dealId },
      };
    }
    if (kind === "communications" || kind === "dialogue") {
      const sent = record.action === "sent" || kind === "communications";
      return {
        id: `activity:${record.id}`,
        eventType: callChannel(record.channel)
          ? "call_recorded"
          : sent
            ? "email_sent"
            : "communication_sent",
        occurredAt,
        summary: record.summary ?? null,
        payload: { dealId, channel: record.channel ?? null },
      };
    }
    if (kind === "stage_change") {
      const payload = record.payload ?? {};
      const from = payload.fromGrossStage ?? payload.previousStage ?? payload.fromStage;
      const to = payload.toGrossStage ?? payload.newStage ?? payload.toStage;
      if (typeof from !== "string" || typeof to !== "string") return null;
      return {
        id: `activity:${record.id}`,
        eventType: "stage_transition",
        occurredAt,
        summary: record.summary ?? null,
        payload: { fromGrossStage: from, toGrossStage: to, dealId },
      };
    }
    return null;
  }

  if (record.source === "enterprise_task" || record.source === "deal_task") {
    const completed = (record.status ?? "").toLowerCase() === "completed" || record.action === "completed";
    return {
      id: `${record.source}:${record.id}:${record.action}`,
      eventType: completed ? "task_completed" : record.action === "created" ? "task_created" : "task_updated",
      occurredAt,
      summary: record.summary ?? null,
      payload: { status: record.status ?? null, dealId },
    };
  }

  if (record.source === "document_registry" || record.source === "deal_document") {
    return {
      id: `${record.source}:${record.id}:${record.action}`,
      eventType: record.action === "status_changed" ? "document_status_changed" : "document_uploaded",
      occurredAt,
      summary: record.summary ?? null,
      payload: { toStatus: record.status ?? null, dealId },
    };
  }

  if (record.source === "business_note" || record.source === "deal_note" || record.source === "deal_activity") {
    return {
      id: `${record.source}:${record.id}:${record.action}`,
      eventType: record.source === "deal_activity" ? "activity_recorded" : "note_added",
      occurredAt,
      summary: record.summary ?? null,
      payload: { dealId },
    };
  }

  if (record.source === "inbound_email") {
    return {
      id: `inbound_email:${record.id}`,
      eventType: "email_received",
      occurredAt,
      summary: record.summary ?? null,
      payload: { dealId },
    };
  }

  if (record.source === "outbound_email") {
    return {
      id: `outbound_email:${record.id}`,
      eventType: "email_sent",
      occurredAt,
      summary: record.summary ?? null,
      payload: { dealId },
    };
  }

  if (record.source === "conversation") {
    return {
      id: `conversation:${record.id}:${record.action}`,
      eventType: callChannel(record.channel) ? "call_recorded" : "note_added",
      occurredAt,
      summary: record.summary ?? null,
      payload: { dealId, channel: record.channel ?? null },
    };
  }

  return null;
}

export function projectDealAssociatedActivity(
  records: readonly RadarAssociatedRecord[],
): RadarTimelineEventInput[] {
  const events: RadarTimelineEventInput[] = [];
  for (const record of records) {
    const event = eventFor(record);
    if (event) events.push(event);
  }
  return events;
}
