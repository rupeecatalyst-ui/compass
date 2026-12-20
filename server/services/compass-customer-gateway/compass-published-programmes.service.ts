import { prisma } from "@server/lib/prisma";
import { mapProgramRow } from "@server/repositories/lender-registry/mappers";
import { isProgrammeAvailableForPublicRecommendation } from "@/lib/home-loan-recommendation/programme-gate";
import { programRecordToStructuredPayload } from "@/lib/product-programme-operations/to-registry-input";
import type { StructuredProgrammePayload } from "@/types/product-programme-operations";

export type PublishedFoundationProgramme = {
  lenderName: string;
  programme: StructuredProgrammePayload;
};

/**
 * Customer recommendations consume live published Enterprise Lender Programmes.
 * Local unpublished fixtures are not loaded here.
 */
export async function loadPublishedFoundationProgrammes(
  organizationId: string,
  productCodes: readonly string[],
): Promise<PublishedFoundationProgramme[]> {
  const rows = await prisma.enterpriseLenderProgram.findMany({
    where: {
      organizationId,
      isDeleted: false,
      enabled: true,
      isLivePublished: true,
      publicationState: "published",
      completenessState: "complete",
      productCode: { in: [...productCodes] },
    },
    include: { lender: { select: { displayName: true, label: true } } },
    take: 500,
  });

  return rows.flatMap((row) => {
    if (!isProgrammeAvailableForPublicRecommendation(row).passed) return [];
    const record = mapProgramRow(row);
    const programme = programRecordToStructuredPayload(record) as StructuredProgrammePayload;
    return [{
      lenderName: row.lender.displayName?.trim() || row.lender.label,
      programme,
    }];
  });
}
