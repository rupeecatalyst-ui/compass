import { errorResponse, successResponse } from "@/lib/api/auth-route-utils";
import { creditProposalWorkspaceService } from "@server/services/credit-proposal-workspace/credit-proposal-workspace.service";
import { authoriseCreditProposal, mapCreditProposalError } from "../_lib";

type Ctx = { params: Promise<{ opportunityId: string }> };

export async function POST(request: Request, context: Ctx) {
  try {
    const { opportunityId } = await context.params;
    const { actor, readAccess } = await authoriseCreditProposal(request, opportunityId, "view");
    const body = (await request.json().catch(() => ({}))) as {
      lenderId?: string;
      lenderName?: string;
      reason?: string;
      dealId?: string | null;
    };
    const lenderId = String(body.lenderId || "").trim();
    const lenderName = String(body.lenderName || "").trim();
    const reason = String(body.reason || "").trim();
    if (!lenderId || !lenderName || !reason) {
      return errorResponse(400, "DECLINE_REQUIRED", "lenderId, lenderName and reason are required");
    }
    return successResponse(
      await creditProposalWorkspaceService.recordDecline({
        opportunityId,
        actorUserId: actor.userId,
        lenderId,
        lenderName,
        reason,
        dealId: body.dealId ?? null,
        readAccess,
      }),
    );
  } catch (err) {
    const mapped = mapCreditProposalError(err);
    return errorResponse(
      mapped.status,
      mapped.body.error?.code ?? "CREDIT_PROPOSAL_DECLINE_FAILED",
      mapped.body.error?.message ?? "Failed to record lender decline",
    );
  }
}
