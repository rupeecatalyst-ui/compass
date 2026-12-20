import {
  errorResponse,
  fromAuthError,
  requireAccessToken,
  successResponse,
} from "@/lib/api/auth-route-utils";
import { resolveCompassGatewayOrganizationId } from "@server/services/compass-customer-gateway/compass-organization.resolver";
import { quickCompareService } from "@server/services/compass-quick-compare/quick-compare.service";

const LEAD_ROLES = new Set(["SUPER_ADMIN", "ADMIN", "MANAGER", "ANALYST"]);
const COST_ROLES = new Set(["SUPER_ADMIN", "ADMIN"]);

function isAuthFailure(error: unknown): error is { status: number; body: import("@/types/api").ApiResponse } {
  return Boolean(error && typeof error === "object" && "status" in error && "body" in error);
}

function requireLeadActor(request: Request) {
  const actor = requireAccessToken(request);
  if (!LEAD_ROLES.has(actor.role)) {
    throw {
      status: 403,
      body: {
        success: false,
        error: { code: "FORBIDDEN", message: "Quick Compare lead access is not permitted for this role." },
      },
    };
  }
  return actor;
}

export async function GET(request: Request) {
  try {
    const actor = requireLeadActor(request);
    const organizationId = await resolveCompassGatewayOrganizationId();
    const items = await quickCompareService.listLeads(organizationId);
    const showCost = COST_ROLES.has(actor.role);
    return successResponse({
      items: items.map((item) => ({
        ...item,
        usageJson: showCost
          ? item.usageJson
          : {
              provider: (item.usageJson as { provider?: string } | null)?.provider ?? "deterministic",
              liveOpenAi: Boolean((item.usageJson as { liveOpenAi?: boolean } | null)?.liveOpenAi),
            },
      })),
    });
  } catch (error) {
    if (isAuthFailure(error)) return fromAuthError(error);
    return errorResponse(500, "QUICK_COMPARE_LIST_FAILED", "Unable to load soft leads.");
  }
}

export async function POST(request: Request) {
  try {
    const actor = requireLeadActor(request);
    const organizationId = await resolveCompassGatewayOrganizationId();
    const body = (await request.json()) as {
      action?: string;
      sessionId?: string;
      message?: string;
      available?: boolean;
    };
    if (body.action === "availability") {
      quickCompareService.setBankerAvailable(organizationId, body.available === true);
      return successResponse({ available: body.available === true, actor: actor.userId });
    }
    if (!body.sessionId) return errorResponse(400, "SESSION_REQUIRED", "Session is required.");
    if (body.action === "claim") {
      return successResponse(await quickCompareService.claim(body.sessionId, actor.userId, organizationId));
    }
    if (body.action === "message") {
      await quickCompareService.bankerMessage(body.sessionId, actor.userId, organizationId, body.message || "");
      return successResponse({ ok: true });
    }
    if (body.action === "release") {
      await quickCompareService.releaseToSaarathi(body.sessionId, actor.userId, organizationId);
      return successResponse({ ok: true });
    }
    if (body.action === "redact") {
      if (!COST_ROLES.has(actor.role)) {
        return errorResponse(403, "FORBIDDEN", "Retention redaction requires an administrator.");
      }
      await quickCompareService.redactSession(body.sessionId, organizationId);
      return successResponse({ ok: true });
    }
    return errorResponse(400, "UNKNOWN_ACTION", "Unsupported action.");
  } catch (error) {
    if (error instanceof Error && error.message === "ALREADY_CLAIMED") {
      return errorResponse(409, "ALREADY_CLAIMED", "Another banker already holds this conversation.");
    }
    if (isAuthFailure(error)) return fromAuthError(error);
    return errorResponse(500, "QUICK_COMPARE_ACTION_FAILED", "Unable to update this conversation.");
  }
}
