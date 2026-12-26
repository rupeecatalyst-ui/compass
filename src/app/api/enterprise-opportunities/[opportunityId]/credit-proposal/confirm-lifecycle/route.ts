import { errorResponse, successResponse } from "@/lib/api/auth-route-utils";
import { creditProposalWorkspaceService } from "@server/services/credit-proposal-workspace/credit-proposal-workspace.service";
import { authoriseCreditProposal, mapCreditProposalError } from "../_lib";

type Ctx = { params: Promise<{ opportunityId: string }> };

export async function POST(request: Request, context: Ctx) {
  try {
    const { opportunityId } = await context.params;
    const { actor, readAccess } = await authoriseCreditProposal(request, opportunityId, "view");
    const body = (await request.json().catch(() => ({}))) as { recommendationId?: string };
    const recommendationId = String(body.recommendationId || "").trim();
    if (!recommendationId) {
      return errorResponse(400, "RECOMMENDATION_REQUIRED", "recommendationId is required");
    }
    return successResponse(
      await creditProposalWorkspaceService.confirmLifecycleRecommendation({
        opportunityId,
        actorUserId: actor.userId,
        recommendationId,
        readAccess,
      }),
    );
  } catch (err) {
    const mapped = mapCreditProposalError(err);
    return errorResponse(
      mapped.status,
      mapped.body.error?.code ?? "CREDIT_PROPOSAL_CONFIRM_FAILED",
      mapped.body.error?.message ?? "Failed to confirm lifecycle recommendation",
    );
  }
}
