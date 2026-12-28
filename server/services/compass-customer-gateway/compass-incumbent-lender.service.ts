import { prisma } from "@server/lib/prisma";
import { resolveCanonicalLenderIdentity } from "@/lib/enterprise-lender-registry/canonical-identity";
import {
  preferenceNamesIncumbent,
  transferIncumbentReference,
} from "@/lib/compass-customer-gateway/transfer-incumbent-lender";

export type TransferIncumbentGuard = {
  lenderId: string;
  excludes: (preference: { lenderRef: string; programmeRef?: string | null }) => boolean;
};

/** Canonical incumbent lender for a governed transfer journey, or null. */
export async function resolveTransferIncumbentLenderId(
  organizationId: string,
  productCode: string,
  answers: Record<string, unknown>,
): Promise<string | null> {
  const reference = transferIncumbentReference(productCode, answers);
  if (!reference) return null;
  const rows = await prisma.enterpriseLender.findMany({
    where: { organizationId },
    select: {
      id: true,
      code: true,
      label: true,
      displayName: true,
      legalName: true,
      shortName: true,
      aliases: true,
      isDeleted: true,
      deletionReason: true,
    },
  });
  const identity = resolveCanonicalLenderIdentity(
    reference,
    rows.map((row) => ({
      ...row,
      aliases: Array.isArray(row.aliases)
        ? row.aliases.filter((alias): alias is string => typeof alias === "string")
        : [],
    })),
  );
  return identity.status === "resolved" ? identity.lenderId : null;
}

export async function loadTransferIncumbentGuard(
  organizationId: string,
  productCode: string,
  answers: Record<string, unknown>,
): Promise<TransferIncumbentGuard | null> {
  const lenderId = await resolveTransferIncumbentLenderId(organizationId, productCode, answers);
  if (!lenderId) return null;
  const programmes = await prisma.enterpriseLenderProgram.findMany({
    where: { organizationId, lenderId },
    select: { id: true, code: true, lenderId: true },
  });
  return {
    lenderId,
    excludes: (preference) => preferenceNamesIncumbent(preference, lenderId, programmes),
  };
}
