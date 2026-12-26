/**
 * EAR read projection for Case Workbench. No second activity store.
 */

import { prisma } from "@server/lib/prisma";

export type LatestActivityProjection = {
  latestAt: string | null;
  titles: string[];
};

function activityText(title: string | null | undefined, summary: string | null | undefined): string {
  const heading = title?.trim() || "";
  const detail = summary?.trim() || "";
  if (heading && detail && !detail.startsWith(heading)) return `${heading} — ${detail}`;
  return heading || detail;
}

export async function loadLatestActivityProjection(input: {
  organizationId: string;
  dealIds?: string[];
  opportunityIds?: string[];
}): Promise<{
  byDeal: Map<string, LatestActivityProjection>;
  byOpportunity: Map<string, LatestActivityProjection>;
}> {
  const dealIds = [...new Set((input.dealIds ?? []).map((id) => id.trim()).filter(Boolean))];
  const opportunityIds = [...new Set((input.opportunityIds ?? []).map((id) => id.trim()).filter(Boolean))];
  const byDeal = new Map<string, LatestActivityProjection>();
  const byOpportunity = new Map<string, LatestActivityProjection>();
  if (!dealIds.length && !opportunityIds.length) return { byDeal, byOpportunity };

  const rows = await prisma.enterpriseActivityEvent.findMany({
    where: {
      organizationId: input.organizationId,
      OR: [
        ...(dealIds.length ? [{ dealId: { in: dealIds } }] : []),
        ...(opportunityIds.length ? [{ opportunityId: { in: opportunityIds } }] : []),
      ],
    },
    orderBy: { occurredAt: "desc" },
    select: {
      dealId: true,
      opportunityId: true,
      title: true,
      summary: true,
      occurredAt: true,
    },
    take: Math.min(800, Math.max(40, (dealIds.length + opportunityIds.length) * 8)),
  });

  const push = (map: Map<string, LatestActivityProjection>, key: string | null, text: string, at: Date) => {
    if (!key || !text) return;
    const current = map.get(key) ?? { latestAt: at.toISOString(), titles: [] };
    if (current.titles.length >= 5 || current.titles.includes(text)) {
      map.set(key, current);
      return;
    }
    current.titles.push(text);
    map.set(key, current);
  };

  for (const row of rows) {
    const text = activityText(row.title, row.summary);
    push(byDeal, row.dealId, text, row.occurredAt);
    push(byOpportunity, row.opportunityId, text, row.occurredAt);
  }

  return { byDeal, byOpportunity };
}
