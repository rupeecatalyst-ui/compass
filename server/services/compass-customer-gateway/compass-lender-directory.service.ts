import { prisma } from "@server/lib/prisma";
import { isSoftGoLiveLenderId } from "@/lib/enterprise-lender-registry/published-directory";

export type CompassLenderChoice = {
  id: string;
  label: string;
};

const CUSTOMER_LENDER_LIMIT = 8;

/**
 * Current-lender choices for a balance-transfer customer.
 * Active Enterprise Lender Directory rows for this organisation.
 * Not limited to lenders that publish an HLBT programme.
 * Soft Go-Live placeholder ids are not registry institutions.
 */
export async function searchCompassLenderDirectory(input: {
  organizationId: string;
  query?: string;
  id?: string;
}): Promise<CompassLenderChoice[]> {
  const id = input.id?.trim() ?? "";
  const query = input.query?.trim() ?? "";
  if (!id && query.length < 2) return [];

  const rows = await prisma.enterpriseLender.findMany({
    where: {
      organizationId: input.organizationId,
      isDeleted: false,
      enabled: true,
      lifecycleStatus: "active",
      operationalStatus: "active",
      status: "active",
      ...(id
        ? { id }
        : {
            OR: [
              { displayName: { contains: query, mode: "insensitive" } },
              { legalName: { contains: query, mode: "insensitive" } },
              { label: { contains: query, mode: "insensitive" } },
              { shortName: { contains: query, mode: "insensitive" } },
              { code: { contains: query, mode: "insensitive" } },
            ],
          }),
    },
    select: {
      id: true,
      code: true,
      label: true,
      displayName: true,
      legalName: true,
      shortName: true,
    },
    orderBy: [{ displayName: "asc" }, { label: "asc" }],
    take: id ? 1 : 24,
  });

  return rows
    .filter((row) => !isSoftGoLiveLenderId(row.id))
    .slice(0, id ? 1 : CUSTOMER_LENDER_LIMIT)
    .map((row) => ({
      id: row.id,
      label: (row.displayName || row.shortName || row.label || row.legalName || row.code).trim(),
    }))
    .filter((row) => row.label.length > 0);
}
