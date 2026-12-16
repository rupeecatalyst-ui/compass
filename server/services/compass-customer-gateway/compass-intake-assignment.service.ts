import type { Prisma } from "@prisma/client";
import { prisma } from "@server/lib/prisma";
import {
  parseAuthorisedProductCodes,
  selectCompassIntakeAssignee,
  type IntakeAssignmentCandidate,
} from "@/lib/compass-intake-assignment/select";

export type CompassIntakeAssignmentResult = {
  status: "assigned" | "preserved" | "unassigned";
  userId: string | null;
  name: string | null;
  reason: string | null;
};

function employeeProfile(roleProfiles: unknown): Record<string, string> {
  if (!roleProfiles || typeof roleProfiles !== "object" || Array.isArray(roleProfiles)) return {};
  const employee = (roleProfiles as Record<string, unknown>).employee;
  if (!employee || typeof employee !== "object" || Array.isArray(employee)) return {};
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(employee)) {
    if (typeof value === "string") out[key] = value;
  }
  return out;
}

function displayName(user: { firstName: string; lastName: string }, contactName: string): string {
  const named = `${user.firstName} ${user.lastName}`.trim();
  return named || contactName.trim() || user.firstName;
}

export async function assignCompassIntakeOwner(input: {
  organizationId: string;
  opportunityId: string;
  productCode: string | null;
  city: string | null;
}): Promise<CompassIntakeAssignmentResult> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${input.organizationId}), hashtext('compass-intake-assignment'))`;
    const current = await tx.enterpriseOpportunity.findFirst({
      where: { id: input.opportunityId, organizationId: input.organizationId },
      select: {
        id: true,
        primaryOwnerUserId: true,
        relationshipManagerName: true,
        sourceCode: true,
        snapshot: true,
      },
    });
    if (!current) return { status: "unassigned", userId: null, name: null, reason: "OPPORTUNITY_MISSING" };
    if (current.primaryOwnerUserId) {
      const owner = await tx.user.findUnique({
        where: { id: current.primaryOwnerUserId },
        select: { id: true },
      });
      if (owner) {
        return {
          status: "preserved",
          userId: owner.id,
          name: current.relationshipManagerName,
          reason: null,
        };
      }
    }

    const contacts = await tx.ecmContact.findMany({
      where: {
        organizationId: input.organizationId,
        isDeleted: false,
        enabled: true,
        linkedUserId: { not: null },
        roles: { has: "employee" },
      },
      select: {
        name: true,
        roleProfiles: true,
        linkedUser: { select: { id: true, isActive: true, role: true, firstName: true, lastName: true } },
      },
    });
    const candidates: IntakeAssignmentCandidate[] = contacts.flatMap((contact) => {
      if (!contact.linkedUser) return [];
      const profile = employeeProfile(contact.roleProfiles);
      return [{
        userId: contact.linkedUser.id,
        name: displayName(contact.linkedUser, contact.name),
        active: contact.linkedUser.isActive,
        role: contact.linkedUser.role,
        designation: profile.designation ?? "",
        department: profile.department ?? "",
        city: profile.city ?? "",
        authorisedProductCodes: parseAuthorisedProductCodes(profile.authorisedProductCodes),
      }];
    });
    const recent = await tx.enterpriseOpportunity.findFirst({
      where: {
        organizationId: input.organizationId,
        id: { not: input.opportunityId },
        primaryOwnerUserId: { not: null },
      },
      orderBy: { updatedAt: "desc" },
      select: { primaryOwnerUserId: true },
    });
    const selected = selectCompassIntakeAssignee({
      candidates,
      productCode: input.productCode,
      city: input.city,
      lastAssignedUserId: recent?.primaryOwnerUserId,
    });
    const priorSnapshot = current.snapshot && typeof current.snapshot === "object" && !Array.isArray(current.snapshot)
      ? current.snapshot as Record<string, unknown>
      : {};
    const assignedAt = new Date().toISOString();
    if (selected.status === "unassigned") {
      await tx.enterpriseOpportunity.update({
        where: { id: current.id },
        data: {
          snapshot: {
            ...priorSnapshot,
            compassIntakeAssignmentStatus: "unassigned",
            compassIntakeAssignmentReason: selected.reason,
            compassIntakeAssignmentAt: assignedAt,
          } as Prisma.InputJsonValue,
        },
      });
      return { status: "unassigned", userId: null, name: null, reason: selected.reason };
    }
    const claimed = await tx.enterpriseOpportunity.updateMany({
      where: { id: current.id, organizationId: input.organizationId, primaryOwnerUserId: null },
      data: {
        primaryOwnerUserId: selected.userId,
        relationshipManagerUserId: selected.userId,
        relationshipManagerName: selected.name,
        snapshot: {
          ...priorSnapshot,
          compassIntakeAssignmentStatus: "assigned",
          compassIntakeAssignmentUserId: selected.userId,
          compassIntakeAssignmentAt: assignedAt,
        } as Prisma.InputJsonValue,
      },
    });
    if (claimed.count === 0) {
      const kept = await tx.enterpriseOpportunity.findFirst({
        where: { id: current.id },
        select: { primaryOwnerUserId: true, relationshipManagerName: true },
      });
      return {
        status: "preserved",
        userId: kept?.primaryOwnerUserId ?? null,
        name: kept?.relationshipManagerName ?? null,
        reason: null,
      };
    }
    return { status: "assigned", userId: selected.userId, name: selected.name, reason: null };
  });
}
