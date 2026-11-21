import type { EcmContactRole } from "@/types/enterprise-contact-master";

/**
 * Add the existing investor role without replacing borrower or any other role.
 * The first existing role stays primary.
 */
export function mergeInvestorRoleOntoContact(input: {
  existingRoles: EcmContactRole[];
  existingProfiles?: Partial<Record<EcmContactRole, Record<string, string>>> | null;
  actorUserId: string;
  profile?: Record<string, string>;
}): {
  roles: EcmContactRole[];
  roleProfiles: Partial<Record<EcmContactRole, Record<string, string>>>;
  added: boolean;
} {
  const existing = input.existingRoles.filter(Boolean);
  const added = !existing.includes("investor");
  const roles = added ? [...existing, "investor" as EcmContactRole] : [...existing];
  const safeRoles = roles.length > 0 ? roles : (["investor"] as EcmContactRole[]);
  const now = new Date().toISOString();
  const previous = input.existingProfiles?.investor ?? {};
  return {
    roles: safeRoles,
    added,
    roleProfiles: {
      ...(input.existingProfiles ?? {}),
      investor: {
        ...previous,
        ...(input.profile ?? {}),
        assignedAt: previous.assignedAt || now,
        assignedBy: input.actorUserId,
        assignedReason: previous.assignedReason || "investment_journey",
      },
    },
  };
}
