import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";
import {
  createRoiCategoryDraftRow,
  resolveEffectiveRoiCategoryConfiguration,
  roiCategoryAuthorityStatement,
  transitionRoiCategoryConfiguration,
  type RoiCategoryConfigurationRow,
  type RoiCategoryResolution,
  type RoiCategorySecurityProfile,
  type RoiCategoryTransitionAction,
} from "@/lib/lender-category-gate/roi-category-configuration";

export type RoiCategoryConfigurationStore = {
  list(organizationId: string): Promise<RoiCategoryConfigurationRow[]>;
  save(organizationId: string, rows: RoiCategoryConfigurationRow[]): Promise<void>;
};

type FileEnvelope = Record<string, RoiCategoryConfigurationRow[]>;

export function createFileRoiCategoryConfigurationStore(filePath: string): RoiCategoryConfigurationStore {
  const read = (): FileEnvelope => {
    try {
      const parsed = JSON.parse(readFileSync(filePath, "utf8")) as FileEnvelope;
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  };
  return {
    async list(organizationId) {
      return read()[organizationId] ?? [];
    },
    async save(organizationId, rows) {
      const envelope = read();
      envelope[organizationId] = rows;
      mkdirSync(dirname(filePath), { recursive: true });
      writeFileSync(filePath, JSON.stringify(envelope), "utf8");
    },
  };
}

export async function saveRoiCategoryDraft(
  store: RoiCategoryConfigurationStore,
  input: {
    organizationId: string;
    makerUserId: string;
    productCode: string;
    securityProfile: string;
    categoryAAtMost: string;
    categoryBAtMost: string;
    id?: string;
  },
): Promise<{ ok: true; row: RoiCategoryConfigurationRow; rows: RoiCategoryConfigurationRow[] } | { ok: false; reason: string }> {
  const existing = await store.list(input.organizationId);
  const drafted = createRoiCategoryDraftRow({ ...input, id: input.id ?? randomUUID(), existing });
  if (!drafted.ok) return drafted;
  const rows = [...existing, drafted.row];
  await store.save(input.organizationId, rows);
  return { ok: true, row: drafted.row, rows };
}

export async function transitionStoredRoiCategory(
  store: RoiCategoryConfigurationStore,
  input: {
    organizationId: string;
    rowId: string;
    action: RoiCategoryTransitionAction;
    actorUserId: string;
  },
): Promise<{ ok: true; rows: RoiCategoryConfigurationRow[] } | { ok: false; reason: string }> {
  const existing = await store.list(input.organizationId);
  const transitioned = transitionRoiCategoryConfiguration({
    rows: existing,
    rowId: input.rowId,
    action: input.action,
    actorUserId: input.actorUserId,
  });
  if (!transitioned.ok) return transitioned;
  await store.save(input.organizationId, transitioned.rows);
  return transitioned;
}

export async function readStoredRoiCategory(
  store: RoiCategoryConfigurationStore,
  organizationId: string,
  productCode: string,
  securityProfile: RoiCategorySecurityProfile,
): Promise<{ resolution: RoiCategoryResolution; statement: string }> {
  const rows = await store.list(organizationId);
  const resolution = resolveEffectiveRoiCategoryConfiguration(rows, productCode, securityProfile);
  return { resolution, statement: roiCategoryAuthorityStatement(resolution) };
}
