/**
 * Keep persisted Opportunity LOD item status aligned with Document Registry uploads.
 * Does not overwrite verified items. Unclassified inbox files are ignored.
 */

import { prisma } from "@server/lib/prisma";
import { isUnclassifiedDocumentTypeRef } from "@/constants/document-intake";
import { lodStatusFromDocument } from "@/lib/document-requests/lod-item-received";
import { loadLodChecklistRequest } from "@server/services/document-workspace/document-request-ssot.service";

export async function markLodItemsReceivedForDocument(input: {
  organizationId: string;
  opportunityId: string;
  documentId: string;
  typeRef: string;
  participantId?: string | null;
  verifiedAt?: Date | null;
}): Promise<void> {
  const typeRef = input.typeRef.trim();
  if (!typeRef || isUnclassifiedDocumentTypeRef(typeRef)) return;

  const request =
    (await loadLodChecklistRequest({
      organizationId: input.organizationId,
      opportunityId: input.opportunityId,
    })) || null;
  if (!request?.items.length) return;

  const participantId = input.participantId?.trim() || "";
  const matches = request.items.filter((item) => {
    if (item.typeRef !== typeRef) return false;
    const itemParticipant = item.participantId?.trim() || "";
    if (participantId && itemParticipant && itemParticipant !== participantId) return false;
    return true;
  });

  for (const item of matches) {
    const nextStatus = lodStatusFromDocument({
      currentStatus: item.status,
      verifiedAt: input.verifiedAt,
    });
    if (item.status === nextStatus && item.registryRecordId === input.documentId) continue;
    if (item.status === "verified") continue;
    await prisma.enterpriseDocumentCustomerRequestItem.update({
      where: { id: item.id },
      data: {
        status: nextStatus,
        registryRecordId: input.documentId,
      },
    });
  }
}
