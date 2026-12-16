import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@server/lib/prisma";
import {
  COMMERCIAL_SCORING_PROFILES,
  approvedCommercialScoringContract,
  commercialScoringAuthorityStatement,
  createCommercialScoringDraftRow,
  resolveEffectiveCommercialScoring,
  transitionCommercialScoringConfiguration,
  type CommercialScoringConfigurationRow,
  type CommercialScoringContract,
  type CommercialScoringSecurity,
  type CommercialScoringTransitionAction,
} from "@/lib/commercial-intelligence/scoring-configuration";

function toDomain(row: {
  id: string;
  productCode: string;
  securityProfile: string;
  scoringJson: unknown;
  lineageId: string;
  versionNumber: number;
  previousVersionId: string | null;
  lifecycleStatus: string;
  labelledUnapproved: boolean;
  simulationOnly: boolean;
  makerUserId: string;
  checkerUserId: string | null;
  effectiveFrom: Date;
  effectiveUntil: Date | null;
  isDeleted: boolean;
}): CommercialScoringConfigurationRow {
  return {
    id: row.id,
    productCode: row.productCode,
    securityProfile: row.securityProfile === "unsecured" ? "unsecured" : "secured",
    contract: row.scoringJson as CommercialScoringContract,
    lineageId: row.lineageId,
    versionNumber: row.versionNumber,
    previousVersionId: row.previousVersionId,
    lifecycleStatus: row.lifecycleStatus as CommercialScoringConfigurationRow["lifecycleStatus"],
    labelledUnapproved: row.labelledUnapproved,
    simulationOnly: row.simulationOnly,
    makerUserId: row.makerUserId,
    checkerUserId: row.checkerUserId,
    effectiveFrom: row.effectiveFrom.toISOString(),
    effectiveUntil: row.effectiveUntil?.toISOString() ?? null,
    isDeleted: row.isDeleted,
  };
}

function appendAudit(existing: unknown, event: string, lifecycleStatus: string) {
  const prior = Array.isArray(existing) ? [...existing] : [];
  prior.push({ event, lifecycleStatus, at: new Date().toISOString() });
  return prior;
}

type ScoringWriter = Prisma.TransactionClient | typeof prisma;

async function writeScoringRows(tx: ScoringWriter, organizationId: string, rows: CommercialScoringConfigurationRow[], event: string) {
  const ordered = [...rows].sort(
    (left, right) => Number(left.lifecycleStatus === "active") - Number(right.lifecycleStatus === "active"),
  );
  for (const row of ordered) {
    const existing = await tx.commercialScoringConfiguration.findUnique({ where: { id: row.id } });
    const auditJson = appendAudit(existing?.auditJson, event, row.lifecycleStatus) as Prisma.InputJsonValue;
    const data = {
      lifecycleStatus: row.lifecycleStatus,
      scoringJson: row.contract as unknown as Prisma.InputJsonValue,
      labelledUnapproved: row.labelledUnapproved,
      simulationOnly: row.simulationOnly,
      checkerUserId: row.checkerUserId ?? null,
      effectiveFrom: new Date(row.effectiveFrom),
      effectiveUntil: row.effectiveUntil ? new Date(row.effectiveUntil) : null,
      isDeleted: row.isDeleted === true,
      auditJson,
      approvedAt: row.lifecycleStatus === "approved" || row.lifecycleStatus === "active" ? existing?.approvedAt ?? new Date() : existing?.approvedAt ?? null,
      activatedAt: row.lifecycleStatus === "active" ? existing?.activatedAt ?? new Date() : existing?.activatedAt ?? null,
    };
    await tx.commercialScoringConfiguration.upsert({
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

async function lockedScoringMutation<T>(
  organizationId: string,
  run: (rows: CommercialScoringConfigurationRow[], tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${organizationId}), hashtext('commercial-scoring-configuration'))`;
    const stored = await tx.commercialScoringConfiguration.findMany({
      where: { organizationId, isDeleted: false },
      orderBy: { versionNumber: "asc" },
    });
    return run(stored.map(toDomain), tx);
  });
}

export async function loadCommercialScoringRows(organizationId: string): Promise<CommercialScoringConfigurationRow[]> {
  try {
    const rows = await prisma.commercialScoringConfiguration.findMany({
      where: { organizationId, isDeleted: false },
      orderBy: { versionNumber: "asc" },
    });
    return rows.map(toDomain);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes("42P01") || message.includes("does not exist")) return [];
    throw error;
  }
}

export async function listCommercialScoringAdministration(organizationId: string) {
  const rows = await loadCommercialScoringRows(organizationId);
  const effective = COMMERCIAL_SCORING_PROFILES.map((profile) => {
    const resolution = resolveEffectiveCommercialScoring({
      rows,
      productCode: profile.productCode,
      securityProfile: profile.securityProfile,
    });
    return {
      productCode: profile.productCode,
      securityProfile: profile.securityProfile,
      status: resolution.status,
      versionNumber: resolution.status === "effective" ? resolution.versionNumber : null,
      statement: commercialScoringAuthorityStatement(resolution),
    };
  });
  return { rows, effective };
}

export async function saveCommercialScoringDraft(input: {
  organizationId: string;
  makerUserId: string;
  productCode: string;
  securityProfile: string;
  contract?: CommercialScoringContract;
  effectiveFrom: string;
  seedApproved?: boolean;
}) {
  const contract = input.contract
    ?? (input.seedApproved ? approvedCommercialScoringContract(input.productCode, input.securityProfile as CommercialScoringSecurity) : null);
  if (!contract) return { ok: false as const, reason: "SCORING_CONFIGURATION_INCOMPLETE" };
  return lockedScoringMutation(input.organizationId, async (existing, tx) => {
    const drafted = createCommercialScoringDraftRow({
      id: randomUUID(),
      makerUserId: input.makerUserId,
      productCode: input.productCode,
      securityProfile: input.securityProfile,
      contract,
      effectiveFrom: input.effectiveFrom,
      existing,
    });
    if (!drafted.ok) return drafted;
    await writeScoringRows(tx, input.organizationId, [...existing, drafted.row], "create_draft");
    return { ok: true as const, row: drafted.row };
  });
}

export async function transitionCommercialScoringAdministration(input: {
  organizationId: string;
  rowId: string;
  action: CommercialScoringTransitionAction;
  actorUserId: string;
}) {
  return lockedScoringMutation(input.organizationId, async (existing, tx) => {
    const transitioned = transitionCommercialScoringConfiguration({
      rows: existing,
      rowId: input.rowId,
      action: input.action,
      actorUserId: input.actorUserId,
    });
    if (!transitioned.ok) return transitioned;
    await writeScoringRows(tx, input.organizationId, transitioned.rows, input.action);
    return transitioned;
  });
}
