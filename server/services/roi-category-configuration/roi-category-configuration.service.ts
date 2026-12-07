import { prisma } from "@server/lib/prisma";
import {
  ROI_CATEGORY_CONFIGURATION_PROFILES,
  type RoiCategoryConfigurationRow,
  type RoiCategorySecurityProfile,
} from "@/lib/lender-category-gate/roi-category-configuration";
import {
  readStoredRoiCategory,
  saveRoiCategoryDraft,
  transitionStoredRoiCategory,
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
      await prisma.$transaction(async (tx) => {
        for (const row of rows) {
          await tx.roiCategoryConfiguration.upsert({
            where: { id: row.id },
            create: {
              id: row.id,
              organizationId,
              productCode: row.productCode,
              securityProfile: row.securityProfile,
              categoryAAtMost: row.categoryAAtMost,
              categoryBAtMost: row.categoryBAtMost,
              lineageId: row.lineageId,
              versionNumber: row.versionNumber,
              previousVersionId: row.previousVersionId,
              lifecycleStatus: row.lifecycleStatus,
              labelledUnapproved: row.labelledUnapproved,
              simulationOnly: row.simulationOnly,
              makerUserId: row.makerUserId,
              checkerUserId: row.checkerUserId,
              approvedAt: row.lifecycleStatus === "approved" || row.lifecycleStatus === "active" ? new Date() : null,
              activatedAt: row.lifecycleStatus === "active" ? new Date() : null,
              isDeleted: row.isDeleted === true,
              auditJson: [],
            },
            update: {
              lifecycleStatus: row.lifecycleStatus,
              categoryAAtMost: row.categoryAAtMost,
              categoryBAtMost: row.categoryBAtMost,
              labelledUnapproved: row.labelledUnapproved,
              simulationOnly: row.simulationOnly,
              checkerUserId: row.checkerUserId,
              isDeleted: row.isDeleted === true,
              activatedAt: row.lifecycleStatus === "active" ? new Date() : undefined,
            },
          });
        }
      });
    },
  };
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
  } catch {
    return [];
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
  return saveRoiCategoryDraft(createPrismaRoiCategoryConfigurationStore(), input);
}

export async function transitionRoiCategoryAdministration(input: {
  organizationId: string;
  rowId: string;
  action: "submit_review" | "approve" | "reject" | "activate";
  actorUserId: string;
}) {
  return transitionStoredRoiCategory(createPrismaRoiCategoryConfigurationStore(), input);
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
