/**
 * Load / seed the Enterprise Document Master from Prisma.
 * EDIE catalogue is the migration source, not a runtime competitor after seed.
 */

import { Prisma, type DocumentRegistryCategory } from "@prisma/client";
import { prisma } from "@server/lib/prisma";
import { resolvePilotOrganizationId } from "@server/repositories/ecm/organization.repository";
import { mapTypeRow } from "@server/repositories/document-registry/mappers";
import { buildCertifiedDocumentMasterSeed } from "@/lib/enterprise-document-master/seed-from-edie";
import { parseJsonStringArray } from "@/lib/enterprise-document-master/applicability";
import type { EnterpriseDocumentMasterRecord } from "@/types/enterprise-document-master";

function jsonInput(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === undefined || value === null) return undefined;
  return value as Prisma.InputJsonValue;
}

const CATEGORIES = new Set(["identity", "financial", "legal", "operational", "compliance", "communication", "general"]);

function asCategory(value: string): DocumentRegistryCategory {
  return (CATEGORIES.has(value) ? value : "general") as DocumentRegistryCategory;
}

export function toMasterRecord(row: ReturnType<typeof mapTypeRow>): EnterpriseDocumentMasterRecord {
  return {
    id: row.id,
    code: row.code,
    label: row.label,
    description: row.description,
    category: row.category,
    enabled: row.enabled,
    status: row.status,
    masterScope: row.masterScope === "loan" ? "loan" : "organization",
    mandatory: Boolean(row.mandatory),
    requirementPeriod: row.requirementPeriod,
    applicableProductCodes: parseJsonStringArray(row.applicableProductCodes),
    applicableBorrowerProfiles: parseJsonStringArray(row.applicableBorrowerProfiles),
    applicableConstitutions: parseJsonStringArray(row.applicableConstitutions),
    applicabilityAllProducts: Boolean(row.applicabilityAllProducts),
    applicabilityAllBorrowerProfiles: Boolean(row.applicabilityAllBorrowerProfiles),
    applicabilityAllConstitutions: Boolean(row.applicabilityAllConstitutions),
    lodRules: (row.lodRules as EnterpriseDocumentMasterRecord["lodRules"]) ?? null,
    customMetadata: row.customMetadata ?? null,
  };
}

export async function listLoanDocumentMaster(
  organizationId?: string,
): Promise<EnterpriseDocumentMasterRecord[]> {
  const orgId = organizationId ?? (await resolvePilotOrganizationId());
  const rows = await prisma.enterpriseDocumentType.findMany({
    where: {
      organizationId: orgId,
      isDeleted: false,
      masterScope: "loan",
    },
    orderBy: [{ sortOrder: "asc" }, { label: "asc" }],
  });
  return rows.map((row) => toMasterRecord(mapTypeRow(row)));
}

export async function ensureCertifiedDocumentMasterSeed(input?: {
  organizationId?: string;
  actorUserId?: string;
  refreshCertified?: boolean;
}): Promise<{ created: number; updated: number; total: number }> {
  const organizationId = input?.organizationId ?? (await resolvePilotOrganizationId());
  const actor = input?.actorUserId ?? "system:document-master-migrate";
  const seed = buildCertifiedDocumentMasterSeed();
  let created = 0;
  let updated = 0;

  for (const record of seed) {
    const existing = await prisma.enterpriseDocumentType.findUnique({
      where: { organizationId_code: { organizationId, code: record.code } },
    });
    const data = {
      label: record.label,
      description: record.description ?? null,
      category: asCategory(record.category),
      enabled: record.enabled,
      status: "active" as const,
      masterScope: "loan",
      mandatory: record.mandatory,
      requirementPeriod: record.requirementPeriod ?? null,
      applicableProductCodes: record.applicableProductCodes,
      applicableBorrowerProfiles: record.applicableBorrowerProfiles,
      applicableConstitutions: record.applicableConstitutions,
      applicabilityAllProducts: record.applicabilityAllProducts,
      applicabilityAllBorrowerProfiles: record.applicabilityAllBorrowerProfiles,
      applicabilityAllConstitutions: record.applicabilityAllConstitutions,
      lodRules: jsonInput(record.lodRules),
      customMetadata: jsonInput(record.customMetadata),
      modifiedBy: actor,
    };
    if (!existing) {
      await prisma.enterpriseDocumentType.create({
        data: {
          organizationId,
          code: record.code,
          createdBy: actor,
          ...data,
        },
      });
      created += 1;
      continue;
    }
    const migrated =
      existing.customMetadata &&
      typeof existing.customMetadata === "object" &&
      !Array.isArray(existing.customMetadata) &&
      (existing.customMetadata as { migratedFrom?: string }).migratedFrom === "edie-certified-catalog";
    if (
      input?.refreshCertified ||
      existing.masterScope !== "loan" ||
      existing.customMetadata == null ||
      migrated
    ) {
      await prisma.enterpriseDocumentType.update({
        where: { id: existing.id },
        data,
      });
      updated += 1;
    }
  }

  const total = await prisma.enterpriseDocumentType.count({
    where: { organizationId, isDeleted: false, masterScope: "loan" },
  });
  return { created, updated, total };
}

export async function loadAuthoritativeLoanDocumentMaster(
  organizationId?: string,
): Promise<EnterpriseDocumentMasterRecord[]> {
  const orgId = organizationId ?? (await resolvePilotOrganizationId());
  let records = await listLoanDocumentMaster(orgId);
  if (!records.length) {
    await ensureCertifiedDocumentMasterSeed({ organizationId: orgId });
    records = await listLoanDocumentMaster(orgId);
  }
  return records.filter((row) => row.enabled);
}
