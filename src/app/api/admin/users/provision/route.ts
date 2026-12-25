import type { Role } from "@prisma/client";
import { userProvisioningService } from "@server/services/user-provisioning.service";
import { assertAssignableRole } from "@server/services/role-assignment-guard";
import { issueEmployeeInvitation } from "@server/services/invitation-engine/issue-employee-invitation";
import { formatAuthError, provisionUserSchema } from "@server/validators/auth.validators";
import {
  errorResponse,
  fromAuthError,
  requireAccessToken,
  successResponse,
} from "@/lib/api/auth-route-utils";

/** Pilot — provision login credentials for an Enterprise User (SUPER_ADMIN only). */
export async function POST(request: Request) {
  try {
    const actor = requireAccessToken(request);
    if (actor.role !== "SUPER_ADMIN" && actor.role !== "ADMIN") {
      return errorResponse(403, "FORBIDDEN", "Only administrators can provision users.");
    }

    const body = provisionUserSchema.parse(await request.json());
    const role = (body.role ?? "VIEWER") as Role;
    assertAssignableRole(actor.role, role);
    const result = await userProvisioningService.provision({
      ...body,
      role,
      createdByUserId: actor.userId,
    });

    let invitationUrl: string | null = null;
    let invitationExpiresAt: string | null = null;
    try {
      const invitation = await issueEmployeeInvitation({
        userId: result.authUserId,
        actorUserId: actor.userId,
        actorLabel: actor.userId,
        origin: new URL(request.url).origin,
      });
      invitationUrl = invitation.invitationUrl;
      invitationExpiresAt = invitation.expiresAt;
    } catch (err) {
      throw Object.assign(
        new Error(err instanceof Error ? err.message : "Employee invitation could not be issued"),
        { statusCode: 500, code: "INVITATION_ISSUE_FAILED" },
      );
    }

    return successResponse({
      ...result,
      invitationUrl,
      invitationExpiresAt,
      createdBy: actor.userId,
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    if (
      typeof err === "object" &&
      err !== null &&
      "status" in err &&
      "body" in err
    ) {
      const authErr = err as { status: number; body: { success: false; error: { code: string; message: string } } };
      return fromAuthError(authErr);
    }
    return fromAuthError(formatAuthError(err));
  }
}
