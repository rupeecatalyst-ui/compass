import {
  errorResponse,
  fromAuthError,
  requireAccessToken,
  successResponse,
} from "@/lib/api/auth-route-utils";
import { resolveCaseReadAccess } from "@server/services/enterprise-case-visibility/read-access";
import { enterpriseOpportunityService } from "@server/services/enterprise-opportunity";
import {
  generateAndPersistOpportunityLod,
  loadPersistedOpportunityLod,
} from "@server/services/document-requests/opportunity-lod.service";
import { EdieLodCertificationError } from "@/lib/document-requests/generate-lod";
import {
  enterpriseOpportunityApiGuard,
  mapOpportunityRouteError,
} from "../../_lib/route-utils";

type Ctx = { params: Promise<{ opportunityId: string }> };

export async function GET(request: Request, context: Ctx) {
  try {
    enterpriseOpportunityApiGuard();
    const actor = requireAccessToken(request);
    const readAccess = await resolveCaseReadAccess(actor.userId);
    const { opportunityId } = await context.params;
    const opportunity = await enterpriseOpportunityService.getOpportunity(opportunityId, readAccess);
    const persisted = await loadPersistedOpportunityLod({
      organizationId: opportunity.organizationId,
      opportunityId: opportunity.id,
    });
    return successResponse(persisted);
  } catch (err) {
    const mapped = mapOpportunityRouteError(err);
    if (mapped.status === 401 || mapped.status === 404 || mapped.status === 503) {
      return fromAuthError(mapped as Parameters<typeof fromAuthError>[0]);
    }
    return errorResponse(500, "LOD_LOAD_FAILED", "Failed to load the Opportunity LOD");
  }
}

export async function POST(request: Request, context: Ctx) {
  try {
    enterpriseOpportunityApiGuard();
    const actor = requireAccessToken(request);
    const readAccess = await resolveCaseReadAccess(actor.userId);
    const { opportunityId } = await context.params;
    const opportunity = await enterpriseOpportunityService.getOpportunity(opportunityId, readAccess);
    const body = (await request.json().catch(() => ({}))) as {
      regenerate?: boolean;
      preview?: boolean;
      participants?: import("@/types/loan-participant").LoanParticipant[];
      overlay?: import("@/lib/document-center/quick-lod-decisions").QuickLodOverlay;
    };
    const snapshot = await generateAndPersistOpportunityLod({
      organizationId: opportunity.organizationId,
      opportunityId: opportunity.id,
      actorUserId: actor.userId,
      regenerate: Boolean(body.regenerate),
      preview: Boolean(body.preview),
      participants: Array.isArray(body.participants) ? body.participants : undefined,
      overlay: body.overlay ?? null,
    });
    return successResponse(snapshot);
  } catch (err) {
    if (err instanceof EdieLodCertificationError) {
      return errorResponse(400, "LOD_NOT_READY", err.message);
    }
    const mapped = mapOpportunityRouteError(err);
    if (mapped.status === 401 || mapped.status === 404 || mapped.status === 503) {
      return fromAuthError(mapped as Parameters<typeof fromAuthError>[0]);
    }
    const message = err instanceof Error ? err.message : "Failed to generate LOD";
    return errorResponse(400, "LOD_GENERATE_FAILED", message);
  }
}
