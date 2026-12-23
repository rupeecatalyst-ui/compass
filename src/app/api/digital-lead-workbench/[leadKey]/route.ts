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
  if (next.status) {
    return errorResponse(next.status, next.code ?? "DIGITAL_LEAD_ERROR", next.message ?? "Unable to update this digital lead.");
  }
  return errorResponse(500, "DIGITAL_LEAD_ACTION_FAILED", "Unable to update this digital lead.");
}

export async function GET(
  request: Request,
  context: { params: Promise<{ leadKey: string }> },
) {
  try {
    requireLeadActor(request);
    const organizationId = await resolveCompassGatewayOrganizationId();
    const { leadKey } = await context.params;
    const data = await digitalLeadWorkbenchService.detail(organizationId, decodeURIComponent(leadKey));
    return successResponse(data);
  } catch (error) {
    return routeError(error);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ leadKey: string }> },
) {
  try {
    const actor = requireLeadActor(request);
    const organizationId = await resolveCompassGatewayOrganizationId();
    const { leadKey } = await context.params;
    const body = (await request.json()) as Record<string, unknown>;
    const data = await digitalLeadWorkbenchService.act(
      organizationId,
      { userId: actor.userId, role: actor.role },
      decodeURIComponent(leadKey),
      body,
    );
    return successResponse(data);
  } catch (error) {
    return routeError(error);
  }
}
