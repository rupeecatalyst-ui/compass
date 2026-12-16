import {
  errorResponse,
  fromAuthError,
  requireAccessToken,
  successResponse,
} from "@/lib/api/auth-route-utils";
import { isTokenAuthFailure } from "@/lib/document-workspace/access-decision";
import { canReadEnterpriseTask } from "@/lib/enterprise-task-engine/task-access";
import { ROLES } from "@/constants/roles";
import { isEnterprisePersistencePrisma } from "@/constants/enterprise-persistence";
import { deriveEteTaskColour } from "@/lib/enterprise-task-engine/validation-engine";
import type { EteTask } from "@/types/enterprise-task-engine";
import { resolveCaseReadAccess } from "@server/services/enterprise-case-visibility/read-access";
import {
  hasOrgWideCaseVisibility,
  resolveVisibilityDownlineUserIds,
} from "@server/services/enterprise-case-visibility/build-visibility-where";
import {
  readEnterpriseTask,
  saveEnterpriseTaskState,
} from "@server/services/enterprise-task-engine/ete-durable.store";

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
  return errorResponse(500, "TASK_SERVICE_UNAVAILABLE", "The task service could not complete the request.");
}

function canMutate(input: {
  assigneeRef: string;
  actorUserId: string;
  actorRole: string;
  downlineUserIds: string[];
  orgWide: boolean;
}): boolean {
  if (!canReadEnterpriseTask(input)) return false;
  if (input.orgWide) return true;
  if (input.assigneeRef === `user:${input.actorUserId}`) {
    return input.actorRole === ROLES.ANALYST || input.actorRole === ROLES.MANAGER;
  }
  return input.actorRole === ROLES.MANAGER && input.downlineUserIds.includes(input.assigneeRef.replace(/^user:/, ""));
}

export async function POST(request: Request, context: { params: Promise<{ taskId: string }> }) {
  try {
    guard();
    const actor = requireAccessToken(request);
    const { taskId } = await context.params;
    const body = (await request.json()) as { action?: string; assigneeRef?: string };
    const access = await resolveCaseReadAccess(actor.userId);
    const existing = await readEnterpriseTask(access.organizationId, taskId);
    if (!existing) return errorResponse(404, "NOT_FOUND", "Record not found");
    const orgWide = hasOrgWideCaseVisibility(access.actor.role);
    const downline = orgWide ? [] : await resolveVisibilityDownlineUserIds(access.actor.id);
    const scope = {
      assigneeRef: existing.assigneeRef,
      actorUserId: access.actor.id,
      actorRole: access.actor.role,
      downlineUserIds: downline,
      orgWide,
    };
    if (!canMutate(scope)) return errorResponse(403, "FORBIDDEN", "You are not allowed to perform this action.");
    const action = body.action;
    const now = new Date().toISOString();
    let next: EteTask = existing;
    if (action === "complete") {
      next = {
        ...existing,
        enabled: false,
        status: "completed",
        chanakyaMonitoring: false,
        completedAt: existing.completedAt ?? now,
        completedBy: existing.completedBy ?? access.actor.id,
        modifiedBy: access.actor.id,
        modifiedOn: now,
      };
    } else if (action === "reopen") {
      if (existing.status !== "completed") return errorResponse(409, "TASK_NOT_COMPLETED", "Only a completed task can be reopened.");
      next = {
        ...existing,
        enabled: true,
        status: "open",
        completedAt: undefined,
        completedBy: undefined,
        chanakyaMonitoring: true,
        colourStatus: deriveEteTaskColour(existing.dueOn),
        modifiedBy: access.actor.id,
        modifiedOn: now,
      };
    } else if (action === "reassign") {
      const assigneeRef = body.assigneeRef?.trim() ?? "";
      if (!assigneeRef.startsWith("user:") && assigneeRef !== "system:compass-intake") {
        return errorResponse(400, "VALIDATION", "A governed assignee reference is required.");
      }
      if (existing.status === "completed") {
        return errorResponse(409, "TASK_COMPLETED", "Completed task ownership is not transferred.");
      }
      next = { ...existing, assigneeRef, modifiedBy: access.actor.id, modifiedOn: now };
    } else {
      return errorResponse(400, "VALIDATION", "The task action is not recognised.");
    }
    const saved = await saveEnterpriseTaskState(access.organizationId, next);
    return successResponse({ task: saved });
  } catch (err) {
    return wrap(err);
  }
}
