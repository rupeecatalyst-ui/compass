/**
 * Administrator-initiated employee invitation.
 * Token is time-limited, single-use, and bound to organisation, role, and branch.
 */
import { ENTERPRISE_INVITATION_DEFAULT_TTL_DAYS } from "@/constants/enterprise-invitation-engine";
import { invitationEngineService } from "@server/services/invitation-engine/invitation-engine.service";
import { ensureInternalEmployeeInvitationAdapterRegistered } from "@server/services/invitation-engine/internal-employee-adapter";
import { prisma } from "@server/lib/prisma";

export function buildEmployeeInvitationPath(token: string): string {
  return `/accept-invitation?token=${encodeURIComponent(token)}`;
}

export async function issueEmployeeInvitation(input: {
  userId: string;
  actorUserId: string;
  actorLabel: string;
  origin?: string;
}) {
  ensureInternalEmployeeInvitationAdapterRegistered();
  const generated = await invitationEngineService.generateLink({
    inviteeKind: "internal_employee",
    entityId: input.userId,
    actorUserId: input.actorUserId,
    actorLabel: input.actorLabel,
    ttlDays: ENTERPRISE_INVITATION_DEFAULT_TTL_DAYS,
    origin: input.origin,
    redirectTarget: "catalyst_one",
  });

  const token = generated.activationToken;
  const base = (input.origin || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(
    /\/$/,
    "",
  );
  return {
    invitationId: generated.invitation.id,
    expiresAt: generated.invitation.expiresAt,
    invitationPath: token ? buildEmployeeInvitationPath(token) : null,
    invitationUrl: token ? `${base}${buildEmployeeInvitationPath(token)}` : null,
  };
}

export async function consumeEmployeeInvitationsForUser(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true },
  });
  if (!user) return;
  await prisma.enterpriseInvitation.updateMany({
    where: {
      inviteeKind: "internal_employee",
      entityId: user.id,
      status: { in: ["draft", "link_generated", "invite_sent"] },
    },
    data: {
      status: "activated",
      activatedAt: new Date(),
      useCount: 1,
      modifiedBy: user.id,
    },
  });
}
