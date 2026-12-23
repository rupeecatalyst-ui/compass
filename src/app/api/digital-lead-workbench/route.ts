import {
  errorResponse,
  fromAuthError,
  requireAccessToken,
  successResponse,
} from "@/lib/api/auth-route-utils";
import { isDigitalLeadWorkbenchRole } from "@/constants/digital-lead-workbench";
import { resolveCompassGatewayOrganizationId } from "@server/services/compass-customer-gateway/compass-organization.resolver";
import { digitalLeadWorkbenchService } from "@server/services/digital-lead-workbench/digital-lead-workbench.service";

function isAuthFailure(error: unknown): error is { status: number; body: import("@/types/api").ApiResponse } {
  return Boolean(error && typeof error === "object" && "status" in error && "body" in error);
}

function requireLeadActor(request: Request) {
  const actor = requireAccessToken(request);
  if (!isDigitalLeadWorkbenchRole(actor.role)) {
    throw {
      status: 403,
      body: {
        success: false,
        error: { code: "FORBIDDEN", message: "Digital Lead Workbench access is not permitted for this role." },
      },
    };
  }
  return actor;
}

function routeError(error: unknown) {
  if (isAuthFailure(error)) return fromAuthError(error);
  const next = error as { status?: number; code?: string; message?: string };
  if (next.status) return errorResponse(next.status, next.code ?? "DIGITAL_LEAD_ERROR", next.message ?? "Unable to load digital leads.");
  return errorResponse(500, "DIGITAL_LEAD_LIST_FAILED", "Unable to load digital leads.");
}

export async function GET(request: Request) {
  try {
    const actor = requireLeadActor(request);
    const organizationId = await resolveCompassGatewayOrganizationId();
    const url = new URL(request.url);
    const data = await digitalLeadWorkbenchService.list(organizationId, actor, url.searchParams);
    return successResponse(data);
  } catch (error) {
    return routeError(error);
  }
}
