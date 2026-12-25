/**
 * Internal employee invitation adapter.
 * Employees are provisioned by administrators first. Activation never creates
 * a user, never changes role, and never creates an organisation.
 */
import { prisma } from "@server/lib/prisma";
import {
  registerInvitationAdapter,
  type InvitationActivationAdapter,
} from "@server/services/invitation-engine/invitation-engine.service";

const internalEmployeeAdapter: InvitationActivationAdapter = {
  inviteeKind: "internal_employee",
  async resolveRecipient(entityId) {
    const user = await prisma.user.findUnique({ where: { id: entityId } });
    if (!user || !user.isActive) {
      throw Object.assign(new Error("Invited employee account was not found"), {
        statusCode: 404,
        code: "EMPLOYEE_NOT_FOUND",
      });
    }
    const branch = user.department?.trim() || "unassigned";
    return {
      email: user.email,
      name: `${user.firstName} ${user.lastName}`.trim(),
      label: `role:${user.role}|branch:${branch}`,
    };
  },
  async onActivated(input) {
    const user = await prisma.user.findUnique({ where: { id: input.entityId } });
    if (!user) return;
    if (user.email.trim().toLowerCase() !== input.email.trim().toLowerCase()) {
      throw Object.assign(new Error("Invitation email does not match the authorised employee"), {
        statusCode: 403,
        code: "INVITATION_EMAIL_MISMATCH",
      });
    }
    await prisma.user.update({
      where: { id: user.id },
      data: {
        mustChangePassword: false,
        isActive: true,
      },
    });
  },
};

let registered = false;
export function ensureInternalEmployeeInvitationAdapterRegistered() {
  if (registered) return;
  registerInvitationAdapter(internalEmployeeAdapter);
  registered = true;
}
