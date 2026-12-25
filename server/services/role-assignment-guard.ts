import type { Role } from "@prisma/client";

const PRIVILEGED_ROLES: Role[] = ["SUPER_ADMIN", "ADMIN"];

export function assertAssignableRole(actorRole: string, targetRole: Role | undefined) {
  if (!targetRole) return;
  if (PRIVILEGED_ROLES.includes(targetRole) && actorRole !== "SUPER_ADMIN") {
    throw Object.assign(
      new Error("Only a Super Administrator can assign administrator roles."),
      { statusCode: 403, code: "PRIVILEGE_ESCALATION_DENIED" },
    );
  }
}
