import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@server/lib/prisma";
import {
  ROI_CATEGORY_CONFIGURATION_PROFILES,
  createRoiCategoryDraftRow,
  transitionRoiCategoryConfiguration,
  type RoiCategoryConfigurationRow,
  type RoiCategorySecurityProfile,
  type RoiCategoryTransitionAction,
} from "@/lib/lender-category-gate/roi-category-configuration";
import {
  readStoredRoiCategory,
  type RoiCategoryConfigurationStore,
} from "@/lib/lender-category-gate/roi-category-store";

function toDomain(row: {
  id: string;
  productCode: string;
  securityProfile: string;
  categoryAAtMost: string;
  categoryBAtMost: string;
  lineageId: string;
  versionNumber: number;
  previousVersionId: string | null;
  lifecycleStatus: string;
  labelledUnapproved: boolean;
  simulationOnly: boolean;
  makerUserId: string;
  checkerUserId: string | null;
  isDeleted: boolean;
}): RoiCategoryConfigurationRow {
  return {
    id: row.id,
    productCode: row.productCode,
    securityProfile: row.securityProfile === "unsecured" ? "unsecured" : "secured",
    categoryAAtMost: row.categoryAAtMost,
    categoryBAtMost: row.categoryBAtMost,
    lineageId: row.lineageId,
    versionNumber: row.versionNumber,
    previousVersionId: row.previousVersionId,
    lifecycleStatus: row.lifecycleStatus as RoiCategoryConfigurationRow["lifecycleStatus"],
    labelledUnapproved: row.labelledUnapproved,
    simulationOnly: row.simulationOnly,
    makerUserId: row.makerUserId,
    checkerUserId: row.checkerUserId,
    isDeleted: row.isDeleted,
  };
}

export function createPrismaRoiCategoryConfigurationStore(): RoiCategoryConfigurationStore {
  return {
    async list(organizationId) {
      const rows = await prisma.roiCategoryConfiguration.findMany({
        where: { organizationId, isDeleted: false },
        orderBy: { versionNumber: "asc" },
      });
      return rows.map(toDomain);
    },
    async save(organizationId, rows) {
      await writeRoiCategoryRows(prisma, organizationId, rows, "save");
    },
  };
}

function appendAudit(existing: unknown, event: string, lifecycleStatus: string) {
  const prior = Array.isArray(existing) ? [...existing] : [];
  prior.push({ event, lifecycleStatus, at: new Date().toISOString() });
  return prior;
}

type RoiWriter = Prisma.TransactionClient | typeof prisma;

async function writeRoiCategoryRows(tx: RoiWriter, organizationId: string, rows: RoiCategoryConfigurationRow[], event: string) {
  const ordered = [...rows].sort(
    (left, right) => Number(left.lifecycleStatus === "active") - Number(right.lifecycleStatus === "active"),
  );
  for (const row of ordered) {
    const existing = await tx.roiCategoryConfiguration.findUnique({ where: { id: row.id } });
    if (
      existing &&
      existing.lifecycleStatus === row.lifecycleStatus &&
      existing.categoryAAtMost === row.categoryAAtMost &&
      existing.categoryBAtMost === row.categoryBAtMost &&
      existing.checkerUserId === row.checkerUserId &&
      existing.labelledUnapproved === row.labelledUnapproved &&
      existing.simulationOnly === row.simulationOnly &&
      existing.isDeleted === (row.isDeleted === true)
    ) {
      continue;
    }
    const auditJson = appendAudit(existing?.auditJson, event, row.lifecycleStatus) as Prisma.InputJsonValue;
    const data = {
      lifecycleStatus: row.lifecycleStatus,
      categoryAAtMost: row.categoryAAtMost,
      categoryBAtMost: row.categoryBAtMost,
      labelledUnapproved: row.labelledUnapproved,
      simulationOnly: row.simulationOnly,
      checkerUserId: row.checkerUserId,
      isDeleted: row.isDeleted === true,
      auditJson,
      approvedAt: row.lifecycleStatus === "approved" || row.lifecycleStatus === "active" ? existing?.approvedAt ?? new Date() : existing?.approvedAt ?? null,
      activatedAt: row.lifecycleStatus === "active" ? existing?.activatedAt ?? new Date() : existing?.activatedAt ?? null,
    };
    await tx.roiCategoryConfiguration.upsert({
      where: { id: row.id },
      create: {
        id: row.id,
        organizationId,
        productCode: row.productCode,
        securityProfile: row.securityProfile,
        lineageId: row.lineageId,
        versionNumber: row.versionNumber,
        previousVersionId: row.previousVersionId,
        makerUserId: row.makerUserId,
        ...data,
      },
      update: data,
    });
  }
}

async function lockedRoiCategoryMutation<T>(
  organizationId: string,
  run: (rows: RoiCategoryConfigurationRow[], tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${organizationId}), hashtext('roi-category-configuration'))`;
    const stored = await tx.roiCategoryConfiguration.findMany({
      where: { organizationId, isDeleted: false },
      orderBy: { versionNumber: "asc" },
    });
    return run(stored.map(toDomain), tx);
  });
}

export async function listRoiCategoryAdministration(organizationId: string) {
  const store = createPrismaRoiCategoryConfigurationStore();
  const rows = await store.list(organizationId);
  const effective = await Promise.all(
    ROI_CATEGORY_CONFIGURATION_PROFILES.map(async (profile) => {
      const read = await readStoredRoiCategory(
        store,
        organizationId,
        profile.productCode,
        profile.securityProfile,
      );
      return {
        productCode: profile.productCode,
        securityProfile: profile.securityProfile,
        status: read.resolution.status,
        versionNumber: read.resolution.status === "effective" ? read.resolution.versionNumber : null,
        statement: read.statement,
      };
    }),
  );
  return { rows, effective };
}

export async function loadRoiCategoryRows(organizationId: string): Promise<RoiCategoryConfigurationRow[]> {
  try {
    return await createPrismaRoiCategoryConfigurationStore().list(organizationId);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes("42P01") || message.includes("does not exist")) return [];
    throw error;
  }
}

export async function saveRoiCategoryAdministrationDraft(input: {
  organizationId: string;
  makerUserId: string;
  productCode: string;
  securityProfile: string;
  categoryAAtMost: string;
  categoryBAtMost: string;
}) {
  return lockedRoiCategoryMutation(input.organizationId, async (existing, tx) => {
    const drafted = createRoiCategoryDraftRow({ ...input, id: randomUUID(), existing });
    if (!drafted.ok) return drafted;
    const rows = [...existing, drafted.row];
    await writeRoiCategoryRows(tx, input.organizationId, rows, "create_draft");
    return { ok: true as const, row: drafted.row, rows };
  });
}

export async function transitionRoiCategoryAdministration(input: {
  organizationId: string;
  rowId: string;
  action: RoiCategoryTransitionAction;
  actorUserId: string;
}) {
  return lockedRoiCategoryMutation(input.organizationId, async (existing, tx) => {
    const transitioned = transitionRoiCategoryConfiguration({
      rows: existing,
      rowId: input.rowId,
      action: input.action,
      actorUserId: input.actorUserId,
    });
    if (!transitioned.ok) return transitioned;
    await writeRoiCategoryRows(tx, input.organizationId, transitioned.rows, input.action);
    return transitioned;
  });
}

export async function readRoiCategoryForProduct(
  organizationId: string,
  productCode: string,
  securityProfile: RoiCategorySecurityProfile,
) {
  try {
    return await readStoredRoiCategory(
      createPrismaRoiCategoryConfigurationStore(),
      organizationId,
      productCode,
      securityProfile,
    );
  } catch {
    return {
      resolution: { status: "missing" as const },
      statement: "ROI category configuration is not published.",
    };
  }
}
