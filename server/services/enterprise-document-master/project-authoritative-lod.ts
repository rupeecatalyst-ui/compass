/**
 * Server projection of the authoritative Opportunity LOD.
 * Prefers persisted request items; otherwise resolves the Prisma master.
 */

import { loadAuthoritativeLoanDocumentMaster } from "@server/services/enterprise-document-master/document-master.service";
import { loadPersistedOpportunityLod } from "@server/services/document-requests/opportunity-lod.service";
import { projectPartnerOpportunityLod } from "@/lib/enterprise-partner-lod/project";
import type { PartnerOpportunityDetailDto } from "@/types/enterprise-partner-business";
import type { PartnerOpportunityLodDto } from "@/types/enterprise-partner-lod";

export async function projectAuthoritativePartnerLod(input: {
  organizationId: string;
  opportunityId: string;
  detail: PartnerOpportunityDetailDto;
  contactChannelPolicy?: "full" | "compass_public";
}): Promise<PartnerOpportunityLodDto> {
  const [masterRecords, persisted] = await Promise.all([
    loadAuthoritativeLoanDocumentMaster(input.organizationId),
    loadPersistedOpportunityLod({
      organizationId: input.organizationId,
      opportunityId: input.opportunityId,
    }),
  ]);
  return projectPartnerOpportunityLod(input.detail, {
    contactChannelPolicy: input.contactChannelPolicy ?? "full",
    masterRecords,
    persistedItems: persisted?.items,
  });
}
