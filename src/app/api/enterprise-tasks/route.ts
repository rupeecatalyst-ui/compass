import {
  errorResponse,
  fromAuthError,
  requireAccessToken,
  successResponse,
} from "@/lib/api/auth-route-utils";
import { isTokenAuthFailure } from "@/lib/document-workspace/access-decision";
import { canReadEnterpriseTask } from "@/lib/enterprise-task-engine/task-access";
import { isEnterprisePersistencePrisma } from "@/constants/enterprise-persistence";
import { resolveCaseReadAccess } from "@server/services/enterprise-case-visibility/read-access";
import {
  hasOrgWideCaseVisibility,
  resolveVisibilityDownlineUserIds,
} from "@server/services/enterprise-case-visibility/build-visibility-where";
import { listEnterpriseTasks } from "@server/services/enterprise-task-engine/ete-durable.store";

function guard() {
  if (!isEnterprisePersistencePrisma()) {
    throw Object.assign(new Error("Requires ENTERPRISE_PERSISTENCE_MODE=prisma"), {
      statusCode: 503,
      code: "PERSISTENCE_REQUIRED",
    });
  }
}

function wrap(err: unknown) {
  if (isTokenAuthFailure(err)) return fromAuthError(err);
  if (typeof err === "object" && err && "status" in err && "body" in err) {
    const thrown = err as { status: number; body: { error?: { code?: string; message?: string } } };
    return errorResponse(
      thrown.status,
      thrown.body.error?.code ?? "FORBIDDEN",
      thrown.body.error?.message ?? "Request denied",
    );
  }
  const status = typeof err === "object" && err && "statusCode" in err ? Number((err as { statusCode?: number }).statusCode) : 500;
  return errorResponse(status || 500, "TASK_SERVICE_UNAVAILABLE", "The task service could not complete the request.");
}

export async function GET(request: Request) {
  try {
    guard();
    const actor = requireAccessToken(request);
    const access = await resolveCaseReadAccess(actor.userId);
    const orgWide = hasOrgWideCaseVisibility(access.actor.role);
    const downline = orgWide ? [] : await resolveVisibilityDownlineUserIds(access.actor.id);
    const tasks = (await listEnterpriseTasks(access.organizationId)).filter((task) =>
      canReadEnterpriseTask({
        assigneeRef: task.assigneeRef,
        actorUserId: access.actor.id,
        actorRole: access.actor.role,
        downlineUserIds: downline,
        orgWide,
      }),
    );
    return successResponse({ tasks });
  } catch (err) {
    return wrap(err);
  }
}
