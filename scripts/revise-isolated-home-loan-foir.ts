/**
 * Isolated governed revision: complete remaining Home Loan programmes with the
 * same salaried FOIR already published on the other Home Loan and HLBT programmes.
 * Writes only the isolated certification database.
 */
import { prisma } from "../server/lib/prisma";
import { productProgrammeOperationsService } from "../server/services/product-programme-operations/programme.service";
import { lenderRegistryService } from "../server/services/lender-registry/lender-registry.service";
import { programRecordToStructuredPayload } from "../src/lib/product-programme-operations/to-registry-input";
import { resolvePilotOrganizationId } from "../server/repositories/ecm/organization.repository";

const CODES = ["CFG_HOME_LOAN_BF_CENTRAL", "BASE_HDFC_HOME_LOAN"] as const;
const FRAMEWORK_FOIR = "70.00";

function assertIsolatedDatabase(): void {
  const url = process.env.DATABASE_URL ?? "";
  if (!url.includes("127.0.0.1:51081") || /supabase|pooler|hostinger|rupeecatalyst|amazonaws/i.test(url)) {
    throw new Error("Refusing to revise programmes outside the isolated certification database.");
  }
}

function exactDecimal(value: unknown): unknown {
  if (value == null || value === "") return value ?? null;
  if (typeof value === "string") return value;
  if (typeof value === "number" && Number.isFinite(value)) return value.toFixed(2);
  if (typeof value === "object" && value !== null && "toFixed" in value && typeof (value as { toFixed?: unknown }).toFixed === "function") {
    return (value as { toFixed: (digits: number) => string }).toFixed(2);
  }
  return value;
}

function isoDate(value: unknown): unknown {
  if (value == null || value === "") return value ?? null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  return value;
}

async function main() {
  assertIsolatedDatabase();
  const organizationId = await resolvePilotOrganizationId();
  const maker = await prisma.user.findUnique({ where: { email: "isolated-config-maker@example.com" }, select: { id: true } });
  const checker = await prisma.user.findUnique({ where: { email: "isolated-config-checker@example.com" }, select: { id: true } });
  if (!maker || !checker) throw new Error("Isolated maker and checker are required.");

  const results = [];
  for (const code of CODES) {
    const published = await prisma.enterpriseLenderProgram.findFirst({
      where: { organizationId, code, isDeleted: false, isLivePublished: true },
    });
    if (!published) {
      results.push({ code, status: "missing-published" });
      continue;
    }
    if (published.maxFoirExact != null && String(published.maxFoirExact) === FRAMEWORK_FOIR) {
      results.push({ code, status: "already-complete", maxFoirExact: FRAMEWORK_FOIR });
      continue;
    }
    await lenderRegistryService.governProgramme(
      published.id,
      { action: "unpublish", expectedVersionNumber: published.versionNumber, reason: "Complete Home Loan salaried FOIR from the published framework." },
      maker.id,
      "isolated-config-maker",
    );
    const unpublished = await prisma.enterpriseLenderProgram.findUnique({ where: { id: published.id } });
    if (!unpublished) throw new Error(`Programme disappeared after unpublish: ${code}`);
    const current = programRecordToStructuredPayload(unpublished as never) as unknown as Record<string, unknown>;
    const body: Record<string, unknown> = {
      ...current,
      maxFoirExact: FRAMEWORK_FOIR,
      expectedLockVersion: unpublished.lockVersion ?? 1,
      changeReason: "Complete Home Loan salaried FOIR from the published framework.",
    };
    for (const key of Object.keys(body)) {
      if (key.endsWith("Exact")) body[key] = exactDecimal(body[key]);
    }
    body.effectiveFrom = isoDate(body.effectiveFrom);
    body.reviewAt = isoDate(body.reviewAt);
    body.effectiveUntil = isoDate(body.effectiveUntil);
    delete body.employmentFamily;
    delete body.eligibleStates;
    delete body.eligibleCities;
    await productProgrammeOperationsService.update({
      organizationId,
      actorUserId: maker.id,
      actorRole: "ADMIN",
      actorName: "isolated-programme-configuration",
      programId: unpublished.id,
      body,
    });
    const drafted = await prisma.enterpriseLenderProgram.findUnique({ where: { id: unpublished.id } });
    await productProgrammeOperationsService.submit({
      organizationId,
      actorUserId: maker.id,
      actorRole: "ADMIN",
      programId: unpublished.id,
      actorName: "isolated-config-maker",
      expectedVersionNumber: drafted?.versionNumber,
    });
    const submitted = await prisma.enterpriseLenderProgram.findUnique({ where: { id: unpublished.id } });
    await productProgrammeOperationsService.approve({
      organizationId,
      actorUserId: checker.id,
      actorRole: "ADMIN",
      programId: unpublished.id,
      actorName: "isolated-config-checker",
      approvalReason: "Home Loan FOIR completed from the published Home Loan framework.",
      expectedVersionNumber: submitted?.versionNumber,
    });
    await productProgrammeOperationsService.publish({
      organizationId,
      actorUserId: checker.id,
      actorRole: "ADMIN",
      programId: unpublished.id,
      actorName: "isolated-config-checker",
    });
    const republished = await prisma.enterpriseLenderProgram.findUnique({ where: { id: unpublished.id } });
    results.push({
      code,
      status: republished?.isLivePublished ? "republished" : "publish-failed",
      maxFoirExact: republished?.maxFoirExact == null ? null : String(republished.maxFoirExact),
      publicationState: republished?.publicationState ?? null,
    });
  }
  console.log(JSON.stringify({ results }, null, 2));
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.stack ?? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
