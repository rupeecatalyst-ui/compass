import { PrismaClient } from "@prisma/client";
import {
  COMMERCIAL_SCORING_PROFILES,
  approvedCommercialScoringContract,
  createCommercialScoringDraftRow,
  resolveEffectiveCommercialScoring,
  transitionCommercialScoringConfiguration,
  type CommercialScoringConfigurationRow,
  type CommercialScoringContract,
} from "@/lib/commercial-intelligence/scoring-configuration";

const url = process.env.DATABASE_URL ?? "";
if (!url.includes("@127.0.0.1:51081/") || !url.includes("/c1_journey_cert")) {
  throw new Error("Refusing to activate scoring outside the isolated certification database.");
}

const prisma = new PrismaClient({ datasources: { db: { url } } });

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

async function main() {
  const identity = await prisma.$queryRaw<Array<{ database: string; port: number }>>`
    SELECT current_database() AS database, inet_server_port() AS port
  `;
  if (identity[0]?.database !== "c1_journey_cert" || Number(identity[0]?.port) !== 51081) {
    throw new Error("Isolated database identity check failed.");
  }
  const org = await prisma.organization.findUnique({ where: { slug: "rupee-catalyst" }, select: { id: true } });
  if (!org) throw new Error("Journey organisation is missing.");
  const stored = await prisma.commercialScoringConfiguration.findMany({ where: { organizationId: org.id, isDeleted: false } });
  let rows = stored.map(toDomain);
  const maker = "local-scoring-maker";
  const checker = "local-scoring-checker";
  for (const profile of COMMERCIAL_SCORING_PROFILES) {
    const current = resolveEffectiveCommercialScoring({
      rows,
      productCode: profile.productCode,
      securityProfile: profile.securityProfile,
    });
    if (current.status === "effective") continue;
    const contract = approvedCommercialScoringContract(profile.productCode, profile.securityProfile);
    if (!contract) throw new Error(`${profile.productCode} has no approved contract.`);
    const drafted = createCommercialScoringDraftRow({
      id: crypto.randomUUID(),
      makerUserId: maker,
      productCode: profile.productCode,
      securityProfile: profile.securityProfile,
      contract,
      effectiveFrom: "2026-01-01T00:00:00.000Z",
      existing: rows,
    });
    if (!drafted.ok) throw new Error(`${profile.productCode} draft ${drafted.reason}`);
    const reviewed = transitionCommercialScoringConfiguration({ rows: [...rows, drafted.row], rowId: drafted.row.id, action: "submit_review", actorUserId: maker });
    if (!reviewed.ok) throw new Error(`${profile.productCode} review ${reviewed.reason}`);
    const approved = transitionCommercialScoringConfiguration({ rows: reviewed.rows, rowId: drafted.row.id, action: "approve", actorUserId: checker });
    if (!approved.ok) throw new Error(`${profile.productCode} approve ${approved.reason}`);
    const activated = transitionCommercialScoringConfiguration({ rows: approved.rows, rowId: drafted.row.id, action: "activate", actorUserId: checker });
    if (!activated.ok) throw new Error(`${profile.productCode} activate ${activated.reason}`);
    rows = activated.rows;
  }
  for (const row of rows) {
    await prisma.commercialScoringConfiguration.upsert({
      where: { id: row.id },
      create: {
        id: row.id,
        organizationId: org.id,
        productCode: row.productCode,
        securityProfile: row.securityProfile,
        scoringJson: row.contract,
        lineageId: row.lineageId,
        versionNumber: row.versionNumber,
        previousVersionId: row.previousVersionId,
        lifecycleStatus: row.lifecycleStatus,
        labelledUnapproved: row.labelledUnapproved,
        simulationOnly: row.simulationOnly,
        makerUserId: row.makerUserId,
        checkerUserId: row.checkerUserId,
        effectiveFrom: new Date(row.effectiveFrom),
        effectiveUntil: row.effectiveUntil ? new Date(row.effectiveUntil) : null,
        auditJson: [],
      },
      update: {
        lifecycleStatus: row.lifecycleStatus,
        scoringJson: row.contract,
        labelledUnapproved: row.labelledUnapproved,
        simulationOnly: row.simulationOnly,
        checkerUserId: row.checkerUserId,
        effectiveUntil: row.effectiveUntil ? new Date(row.effectiveUntil) : null,
      },
    });
  }
  const active = rows.filter((row) => row.lifecycleStatus === "active");
  console.log(`SCORING_ACTIVE ${active.length}`);
  for (const row of active) console.log(`${row.productCode} ${row.securityProfile} v${row.versionNumber} roiA=${row.contract.roiMarks.A}`);
  await prisma.$disconnect();
}

main().catch(async (error) => {
  console.error(error instanceof Error ? error.message : "Activation failed.");
  await prisma.$disconnect();
  process.exit(1);
});
