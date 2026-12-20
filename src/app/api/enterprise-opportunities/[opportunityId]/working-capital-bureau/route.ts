import {
  errorResponse,
  fromAuthError,
  requireAccessToken,
  successResponse,
} from "@/lib/api/auth-route-utils";
import { resolvePilotOrganizationId } from "@server/repositories/ecm/organization.repository";
import {
  captureWorkingCapitalBureauAssessment,
  readWorkingCapitalBureauAssessment,
} from "@server/services/working-capital-bureau/working-capital-bureau.service";

type Ctx = { params: Promise<{ opportunityId: string }> };

export async function GET(request: Request, context: Ctx) {
  try {
    requireAccessToken(request);
    const { opportunityId } = await context.params;
    const organizationId = await resolvePilotOrganizationId();
    return successResponse(await readWorkingCapitalBureauAssessment({ organizationId, opportunityId }));
  } catch (err) {
    if (typeof err === "object" && err && "status" in err && "body" in err) {
      return fromAuthError(err as { status: number; body: never });
    }
    return errorResponse(503, "BUREAU_READ_FAILED", "Working Capital bureau assessment could not be loaded.");
  }
}

export async function POST(request: Request, context: Ctx) {
  try {
    const actor = requireAccessToken(request);
    const { opportunityId } = await context.params;
    const organizationId = await resolvePilotOrganizationId();
    const body = (await request.json().catch(() => ({}))) as { band?: string };
    const result = await captureWorkingCapitalBureauAssessment({
      organizationId,
      opportunityId,
      band: body.band ?? "",
      actorUserId: actor.userId,
    });
    if (!result.ok) return errorResponse(400, result.reason, "Working Capital bureau assessment was not recorded.");
    return successResponse(result);
  } catch (err) {
    if (typeof err === "object" && err && "status" in err && "body" in err) {
      return fromAuthError(err as { status: number; body: never });
    }
    return errorResponse(503, "BUREAU_WRITE_FAILED", "Working Capital bureau assessment could not be recorded.");
  }
}
