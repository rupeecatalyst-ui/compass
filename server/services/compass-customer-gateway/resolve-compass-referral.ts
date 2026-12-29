/**
 * Governed COMPASS referral resolution.
 * Reuses Wealth Partner Registry `code` and User `employeeId`.
 * Does not issue tokens, invent partners/employees, or change Opportunity sourceCode.
 */

import { prisma } from "@server/lib/prisma";

export type ResolvedCompassReferral =
  | {
      kind: "wealth_partner";
      partnerId: string;
      partnerCode: string;
      displayName: string;
      contactId: string | null;
    }
  | {
      kind: "employee";
      userId: string;
      employeeId: string;
      displayName: string;
      contactId: string | null;
    };

const GOVERNED_REF = /^[A-Za-z0-9_-]{4,64}$/;

export function sanitizeGovernedReferralRef(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const next = value.trim();
  return GOVERNED_REF.test(next) ? next : null;
}

export async function resolveCompassReferralRef(
  organizationId: string,
  referralRef: string | null | undefined,
): Promise<ResolvedCompassReferral | null> {
  const ref = sanitizeGovernedReferralRef(referralRef);
  if (!ref) return null;

  const partner = await prisma.enterpriseWealthPartner.findFirst({
    where: {
      organizationId,
      code: ref,
      isDeleted: false,
      enabled: true,
      operationalStatus: "active",
    },
    select: { id: true, code: true, displayName: true, contactId: true },
  });
  if (partner) {
    return {
      kind: "wealth_partner",
      partnerId: partner.id,
      partnerCode: partner.code,
      displayName: partner.displayName,
      contactId: partner.contactId,
    };
  }

  const employee = await prisma.user.findFirst({
    where: { employeeId: ref, isActive: true },
    select: { id: true, employeeId: true, firstName: true, lastName: true },
  });
  if (!employee?.employeeId) return null;
  const linked = await prisma.ecmContact.findFirst({
    where: { organizationId, linkedUserId: employee.id, isDeleted: false },
    select: { id: true },
  });
  return {
    kind: "employee",
    userId: employee.id,
    employeeId: employee.employeeId,
    displayName: `${employee.firstName} ${employee.lastName}`.trim(),
    contactId: linked?.id ?? null,
  };
}

export function compassReferralSnapshotFields(
  referralRef: string,
  resolved: ResolvedCompassReferral | null,
): Record<string, unknown> {
  if (!resolved) {
    return { referralRef, referralResolved: false };
  }
  if (resolved.kind === "wealth_partner") {
    return {
      referralRef,
      referralResolved: true,
      referralKind: "wealth_partner",
      referralPartnerId: resolved.partnerId,
      referralPartnerCode: resolved.partnerCode,
    };
  }
  return {
    referralRef,
    referralResolved: true,
    referralKind: "employee",
    referralEmployeeUserId: resolved.userId,
    referralEmployeeId: resolved.employeeId,
  };
}
