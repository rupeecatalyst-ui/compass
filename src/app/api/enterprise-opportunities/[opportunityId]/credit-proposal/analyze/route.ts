import { errorResponse, successResponse } from "@/lib/api/auth-route-utils";
import { creditProposalWorkspaceService } from "@server/services/credit-proposal-workspace/credit-proposal-workspace.service";
import { authoriseCreditProposal, mapCreditProposalError } from "../_lib";

type Ctx = { params: Promise<{ opportunityId: string }> };

export async function POST(request: Request, context: Ctx) {
  try {
    const { opportunityId } = await context.params;
    const { actor, readAccess } = await authoriseCreditProposal(request, opportunityId, "view");
    const body = (await request.json().catch(() => ({}))) as {
      rmNote?: string | null;
      lenderName?: string | null;
      stated?: Record<string, unknown> | null;
    };
    return successResponse(
      await creditProposalWorkspaceService.analyze({
        opportunityId,
        actorUserId: actor.userId,
        rmNote: body.rmNote ?? null,
        lenderName: body.lenderName ?? null,
        stated: body.stated ?? null,
        readAccess,
      }),
    );
  } catch (err) {
    const mapped = mapCreditProposalError(err);
    return errorResponse(
      mapped.status,
      mapped.body.error?.code ?? "CREDIT_PROPOSAL_ANALYZE_FAILED",
      mapped.body.error?.message ?? "Failed to analyse authorised documents",
    );
  }
}
