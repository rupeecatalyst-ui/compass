import { errorResponse, successResponse } from "@/lib/api/auth-route-utils";
import { creditProposalWorkspaceService } from "@server/services/credit-proposal-workspace/credit-proposal-workspace.service";
import { authoriseCreditProposal, mapCreditProposalError } from "../_lib";

type Ctx = { params: Promise<{ opportunityId: string }> };

export async function POST(request: Request, context: Ctx) {
  try {
    const { opportunityId } = await context.params;
    const { actor, readAccess } = await authoriseCreditProposal(request, opportunityId, "share");
    const body = (await request.json().catch(() => ({}))) as {
      submissionId?: string;
      outcome?: "delivered" | "failed";
    };
    const submissionId = String(body.submissionId || "").trim();
    const outcome = body.outcome === "failed" ? "failed" : body.outcome === "delivered" ? "delivered" : null;
    if (!submissionId || !outcome) {
      return errorResponse(400, "RECONCILE_REQUIRED", "submissionId and outcome are required");
    }
    return successResponse(
      await creditProposalWorkspaceService.reconcileDelivery({
        opportunityId,
        actorUserId: actor.userId,
        submissionId,
        outcome,
        readAccess,
      }),
    );
  } catch (err) {
    const mapped = mapCreditProposalError(err);
    return errorResponse(
      mapped.status,
      mapped.body.error?.code ?? "CREDIT_PROPOSAL_RECONCILE_FAILED",
      mapped.body.error?.message ?? "Failed to reconcile lender delivery",
    );
  }
}
