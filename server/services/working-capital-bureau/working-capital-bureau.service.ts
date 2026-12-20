import type { Prisma } from "@prisma/client";
import { prisma } from "@server/lib/prisma";
import { WORKING_CAPITAL_BUREAU_BANDS, type WorkingCapitalBureauBand } from "@/lib/commercial-intelligence/bands";

export async function captureWorkingCapitalBureauAssessment(input: {
  organizationId: string;
  opportunityId: string;
  band: string;
  actorUserId: string;
}): Promise<{ ok: true; band: WorkingCapitalBureauBand } | { ok: false; reason: string }> {
  if (!(WORKING_CAPITAL_BUREAU_BANDS as readonly string[]).includes(input.band)) {
    return { ok: false, reason: "BUREAU_ASSESSMENT_INVALID" };
  }
  const row = await prisma.enterpriseOpportunity.findFirst({
    where: { id: input.opportunityId, organizationId: input.organizationId, isDeleted: false },
    select: { id: true, productCode: true, snapshot: true },
  });
  if (!row) return { ok: false, reason: "OPPORTUNITY_NOT_FOUND" };
  const product = row.productCode ?? "";
  if (product !== "WORKING_CAPITAL_SECURED" && product !== "WORKING_CAPITAL_UNSECURED") {
    return { ok: false, reason: "BUREAU_PRODUCT_NOT_WORKING_CAPITAL" };
  }
  const snapshot = row.snapshot && typeof row.snapshot === "object" && !Array.isArray(row.snapshot)
    ? { ...(row.snapshot as Record<string, unknown>) }
    : {};
  snapshot.workingCapitalBureauAssessment = {
    band: input.band,
    capturedAt: new Date().toISOString(),
    capturedByUserId: input.actorUserId,
    source: "catalyst_one_credit_risk",
  };
  await prisma.enterpriseOpportunity.update({
    where: { id: row.id },
    data: { snapshot: snapshot as Prisma.InputJsonValue },
  });
  return { ok: true, band: input.band as WorkingCapitalBureauBand };
}

export async function readWorkingCapitalBureauAssessment(input: {
  organizationId: string;
  opportunityId: string;
}): Promise<{ band: string | null; capturedAt: string | null }> {
  const row = await prisma.enterpriseOpportunity.findFirst({
    where: { id: input.opportunityId, organizationId: input.organizationId, isDeleted: false },
    select: { snapshot: true },
  });
  const snapshot = row?.snapshot && typeof row.snapshot === "object" && !Array.isArray(row.snapshot)
    ? row.snapshot as { workingCapitalBureauAssessment?: { band?: string; capturedAt?: string } }
    : null;
  return {
    band: snapshot?.workingCapitalBureauAssessment?.band ?? null,
    capturedAt: snapshot?.workingCapitalBureauAssessment?.capturedAt ?? null,
  };
}
