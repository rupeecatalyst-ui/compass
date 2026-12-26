/**
 * Mission Control live digital enquiry register and filtered operational summaries.
 * Reads governed Digital Lead / Opportunity / Deal / COMPASS records. No PII beyond existing workbench identity.
 */
import {
  errorResponse,
  fromAuthError,
  requireAccessToken,
  successResponse,
} from "@/lib/api/auth-route-utils";
import { isDigitalLeadWorkbenchRole } from "@/constants/digital-lead-workbench";
import { hasOrgWideCaseVisibility } from "@/lib/enterprise-case-visibility";
import { resolveCompassGatewayOrganizationId } from "@server/services/compass-customer-gateway/compass-organization.resolver";
import { composeMissionControlDigitalIntelligence } from "@server/services/mission-control-digital-intelligence/compose.service";

function isAuthFailure(error: unknown): error is { status: number; body: import("@/types/api").ApiResponse } {
  return Boolean(error && typeof error === "object" && "status" in error && "body" in error);
}

export async function GET(request: Request) {
  try {
    const actor = requireAccessToken(request);
    if (!hasOrgWideCaseVisibility(actor.role) && !isDigitalLeadWorkbenchRole(actor.role)) {
      return errorResponse(403, "FORBIDDEN", "Digital intelligence is not permitted for this role.");
    }
    const organizationId = await resolveCompassGatewayOrganizationId();
    const url = new URL(request.url);
    const data = await composeMissionControlDigitalIntelligence({
      organizationId,
      query: url.searchParams,
    });
    return successResponse(data);
  } catch (error) {
    if (isAuthFailure(error)) return fromAuthError(error);
    const next = error as { status?: number };
    if (next.status === 401) return fromAuthError(error as { status: number; body: import("@/types/api").ApiResponse });
    return errorResponse(
      500,
      "MC_DIGITAL_INTELLIGENCE_FAILED",
      error instanceof Error ? error.message : "Unable to load digital intelligence.",
    );
  }
}
