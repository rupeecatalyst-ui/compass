/**
 * Reads Deal-associated operational records for the Radar snapshot.
 * Rows without a Deal id are not returned, so an Opportunity record is not
 * applied to every lender Deal.
 */

import { prisma } from "@server/lib/prisma";
import type { RadarAssociatedRecord } from "@/lib/chanakya-radar/associated-activity";

function chunk(ids: string[], size: number): string[][] {
  const pages: string[][] = [];
  for (let index = 0; index < ids.length; index += size) {
    pages.push(ids.slice(index, index + size));
  }
  return pages;
}

export async function loadRadarAssociatedRecords(
  organizationId: string,
  dealIds: string[],
): Promise<RadarAssociatedRecord[]> {
  const ids = [...new Set(dealIds.filter(Boolean))];
  const records: RadarAssociatedRecord[] = [];
  for (const page of chunk(ids, 200)) {
    const where = { organizationId, dealId: { in: page } };
    const [
      tasks,
      documents,
      notes,
      dealNotes,
      emails,
      conversations,
      activities,
      dealDocuments,
      dealActivities,
    ] = await Promise.all([
      prisma.enterpriseDealTask.findMany({
        where: { ...where, isDeleted: false },
        select: { id: true, dealId: true, status: true, title: true, createdAt: true, updatedAt: true, completedAt: true },
      }),
      prisma.enterpriseTransactionDocument.findMany({
        where: { ...where, deletedAt: null },
        select: { id: true, dealId: true, status: true, displayName: true, createdAt: true, updatedAt: true, verifiedAt: true },
      }),
      prisma.enterpriseBusinessNote.findMany({
        where: { ...where, isDeleted: false },
        select: { id: true, dealId: true, createdAt: true, updatedAt: true },
      }),
      prisma.enterpriseDealNote.findMany({
        where: { ...where, isDeleted: false },
        select: { id: true, dealId: true, createdAt: true, updatedAt: true },
      }),
      prisma.enterpriseInboundEmailMessage.findMany({
        where,
        select: { id: true, dealId: true, subject: true, receivedAt: true },
      }),
      prisma.enterpriseConversationActivity.findMany({
        where: { ...where, isDeleted: false },
        select: { id: true, dealId: true, channel: true, title: true, recordedAt: true },
      }),
      prisma.enterpriseActivityEvent.findMany({
        where,
        select: {
          id: true,
          dealId: true,
          eventKind: true,
          sourceSystem: true,
          title: true,
          occurredAt: true,
          payload: true,
        },
      }),
      prisma.enterpriseDealDocumentLink.findMany({
        where: { ...where, isDeleted: false },
        select: { id: true, dealId: true, status: true, createdAt: true, updatedAt: true },
      }),
      prisma.enterpriseDealActivity.findMany({
        where: { ...where, isDeleted: false },
        select: { id: true, dealId: true, title: true, status: true, createdAt: true, updatedAt: true, completedAt: true },
      }),
    ]);

    for (const row of tasks) {
      records.push({
        source: "deal_task",
        id: row.id,
        dealId: row.dealId,
        occurredAt: row.createdAt.toISOString(),
        action: "created",
        status: row.status,
        summary: row.title,
      });
      if (row.completedAt || row.status.toLowerCase() === "completed") {
        records.push({
          source: "deal_task",
          id: row.id,
          dealId: row.dealId,
          occurredAt: (row.completedAt ?? row.updatedAt).toISOString(),
          action: "completed",
          status: row.status,
          summary: row.title,
        });
      } else if (row.updatedAt.getTime() - row.createdAt.getTime() > 1000) {
        records.push({
          source: "deal_task",
          id: row.id,
          dealId: row.dealId,
          occurredAt: row.updatedAt.toISOString(),
          action: "updated",
          status: row.status,
          summary: row.title,
        });
      }
    }

    for (const row of documents) {
      if (!row.dealId) continue;
      records.push({
        source: "document_registry",
        id: row.id,
        dealId: row.dealId,
        occurredAt: row.createdAt.toISOString(),
        action: "uploaded",
        status: row.status,
        summary: row.displayName,
      });
      if (row.verifiedAt || (row.status && row.status !== "active")) {
        records.push({
          source: "document_registry",
          id: row.id,
          dealId: row.dealId,
          occurredAt: (row.verifiedAt ?? row.updatedAt).toISOString(),
          action: "status_changed",
          status: row.verifiedAt ? "verified" : row.status,
          summary: row.displayName,
        });
      }
    }

    for (const row of notes) {
      if (!row.dealId) continue;
      records.push({
        source: "business_note",
        id: row.id,
        dealId: row.dealId,
        occurredAt: row.updatedAt.toISOString(),
        action: row.updatedAt.getTime() - row.createdAt.getTime() > 1000 ? "updated" : "created",
      });
    }

    for (const row of dealNotes) {
      records.push({
        source: "deal_note",
        id: row.id,
        dealId: row.dealId,
        occurredAt: row.updatedAt.toISOString(),
        action: "created",
      });
    }

    for (const row of emails) {
      if (!row.dealId) continue;
      records.push({
        source: "inbound_email",
        id: row.id,
        dealId: row.dealId,
        occurredAt: row.receivedAt.toISOString(),
        action: "received",
        summary: row.subject,
      });
    }

    for (const row of conversations) {
      if (!row.dealId) continue;
      records.push({
        source: "conversation",
        id: row.id,
        dealId: row.dealId,
        occurredAt: row.recordedAt.toISOString(),
        action: "recorded",
        channel: row.channel,
        summary: row.title,
      });
    }

    for (const row of activities) {
      if (!row.dealId) continue;
      const payload = row.payload && typeof row.payload === "object" && !Array.isArray(row.payload)
        ? (row.payload as Record<string, unknown>)
        : {};
      const status = typeof payload.status === "string" ? payload.status : null;
      records.push({
        source: "activity_registry",
        id: row.id,
        dealId: row.dealId,
        occurredAt: row.occurredAt.toISOString(),
        action: status === "completed" ? "completed" : "recorded",
        status,
        channel: typeof payload.channel === "string" ? payload.channel : null,
        summary: row.title,
        sourceSystem: row.sourceSystem,
        eventKind: row.eventKind,
        payload,
      });
    }

    for (const row of dealDocuments) {
      records.push({
        source: "deal_document",
        id: row.id,
        dealId: row.dealId,
        occurredAt: row.createdAt.toISOString(),
        action: "uploaded",
        status: row.status,
      });
      if (row.updatedAt.getTime() - row.createdAt.getTime() > 1000) {
        records.push({
          source: "deal_document",
          id: row.id,
          dealId: row.dealId,
          occurredAt: row.updatedAt.toISOString(),
          action: "status_changed",
          status: row.status,
        });
      }
    }

    for (const row of dealActivities) {
      records.push({
        source: "deal_activity",
        id: row.id,
        dealId: row.dealId,
        occurredAt: (row.completedAt ?? row.updatedAt).toISOString(),
        action: row.completedAt || row.status.toLowerCase() === "completed" ? "completed" : "recorded",
        status: row.status,
        summary: row.title,
      });
    }
  }
  return records;
}

export async function loadRadarHolidayCalendar(organizationId: string): Promise<unknown> {
  const active = await prisma.organizationWorkingCalendarVersion.findFirst({
    where: { organizationId, lifecycleStatus: "active" },
    orderBy: { effectiveFrom: "desc" },
    select: { holidayCalendarJson: true },
  });
  if (active) return active.holidayCalendarJson;
  const settings = await prisma.organizationWorkspaceSettings.findUnique({
    where: { organizationId },
    select: { holidayCalendarJson: true },
  });
  return settings?.holidayCalendarJson ?? [];
}
