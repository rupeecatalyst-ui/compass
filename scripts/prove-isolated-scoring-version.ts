import { PrismaClient } from "@prisma/client";
import { roiCategoryMarks } from "@/lib/commercial-intelligence/bands";
import {
  approvedCommercialScoringContract,
  createCommercialScoringDraftRow,
  resolveEffectiveCommercialScoring,
  resolveHistoricalCommercialScoring,
  transitionCommercialScoringConfiguration,
  type CommercialScoringConfigurationRow,
  type CommercialScoringContract,
} from "@/lib/commercial-intelligence/scoring-configuration";

const url = process.env.DATABASE_URL ?? "";
if (!url.includes("@127.0.0.1:51081/") || !url.includes("/c1_journey_cert")) {
  throw new Error("Refusing to change scoring outside the isolated certification database.");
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

async function persist(organizationId: string, rows: CommercialScoringConfigurationRow[]) {
  for (const row of rows) {
    await prisma.commercialScoringConfiguration.upsert({
      where: { id: row.id },
      create: {
        id: row.id,
        organizationId,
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
        effectiveFrom: new Date(row.effectiveFrom),
        effectiveUntil: row.effectiveUntil ? new Date(row.effectiveUntil) : null,
      },
    });
  }
}

async function advance(rows: CommercialScoringConfigurationRow[], contract: CommercialScoringContract, id: string) {
  const drafted = createCommercialScoringDraftRow({
    id,
    makerUserId: "local-scoring-maker",
    productCode: "PERSONAL_LOAN",
    securityProfile: "unsecured",
    contract,
    effectiveFrom: "2026-06-01T00:00:00.000Z",
    existing: rows,
  });
  if (!drafted.ok) throw new Error(drafted.reason);
  const reviewed = transitionCommercialScoringConfiguration({ rows: [...rows, drafted.row], rowId: id, action: "submit_review", actorUserId: "local-scoring-maker" });
  if (!reviewed.ok) throw new Error(reviewed.reason);
  const approved = transitionCommercialScoringConfiguration({ rows: reviewed.rows, rowId: id, action: "approve", actorUserId: "local-scoring-checker" });
  if (!approved.ok) throw new Error(approved.reason);
  return transitionCommercialScoringConfiguration({ rows: approved.rows, rowId: id, action: "activate", actorUserId: "local-scoring-checker" });
}

async function main() {
  const org = await prisma.organization.findUnique({ where: { slug: "rupee-catalyst" }, select: { id: true } });
  if (!org) throw new Error("Journey organisation is missing.");
  const original = (await prisma.commercialScoringConfiguration.findMany({ where: { organizationId: org.id, isDeleted: false } })).map(toDomain);
  const approved = approvedCommercialScoringContract("PERSONAL_LOAN", "unsecured");
  if (!approved) throw new Error("Approved contract missing.");
  const changed = structuredClone(approved);
  changed.roiMarks = { ...changed.roiMarks, A: "19" };
  const trial = await advance(original, changed, "isolated-scoring-trial-roi-a-19");
  if (!trial.ok) throw new Error(trial.reason);
  await persist(org.id, trial.rows);
  const during = resolveEffectiveCommercialScoring({
    rows: trial.rows,
    productCode: "PERSONAL_LOAN",
    securityProfile: "unsecured",
    asOf: "2026-07-01T00:00:00.000Z",
  });
  if (during.status !== "effective") throw new Error("Trial version was not effective.");
  const trialMark = roiCategoryMarks("A", during.contract);
  if (trialMark.status !== "scored" || trialMark.marks !== "19.000000") throw new Error("Changed configuration was not consumed.");
  const restored = await advance(trial.rows, approved, "isolated-scoring-restored-approved");
  if (!restored.ok) throw new Error(restored.reason);
  await persist(org.id, restored.rows);
  const after = resolveEffectiveCommercialScoring({
    rows: restored.rows,
    productCode: "PERSONAL_LOAN",
    securityProfile: "unsecured",
    asOf: "2026-07-01T00:00:00.000Z",
  });
  if (after.status !== "effective" || after.contract.roiMarks.A !== "20") throw new Error("Approved configuration was not restored.");
  const history = resolveHistoricalCommercialScoring(restored.rows, during.configurationId);
  if (history.status !== "effective" || history.contract.roiMarks.A !== "19") throw new Error("Historical trial version was not preserved.");
  const active = await prisma.commercialScoringConfiguration.count({
    where: { organizationId: org.id, lifecycleStatus: "active", isDeleted: false },
  });
  console.log(`SCORING_VERSION_PROOF trial=19 restored=20 historical=19 active=${active}`);
  await prisma.$disconnect();
}

main().catch(async (error) => {
  console.error(error instanceof Error ? error.message : "Version proof failed.");
  await prisma.$disconnect();
  process.exit(1);
});
