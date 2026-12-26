import { errorResponse, successResponse } from "@/lib/api/auth-route-utils";
import { creditProposalWorkspaceService } from "@server/services/credit-proposal-workspace/credit-proposal-workspace.service";
import { authoriseCreditProposal, mapCreditProposalError } from "../_lib";

type Ctx = { params: Promise<{ opportunityId: string }> };

export async function POST(request: Request, context: Ctx) {
  try {
    const { opportunityId } = await context.params;
    const { actor, readAccess } = await authoriseCreditProposal(request, opportunityId, "share");
    const body = (await request.json().catch(() => ({}))) as {
      lenderId?: string;
      lenderName?: string;
      to?: string[];
      cc?: string[];
      bcc?: string[];
      subject?: string;
      textBody?: string;
      attachmentDocumentIds?: string[];
      confirmed?: boolean;
      externalRecord?: boolean;
      isolatedDeliveryOutcome?: "delivered" | "failed" | "ambiguous";
      isolatedAgeHours?: number;
    };
    const lenderId = String(body.lenderId || "").trim();
    const lenderName = String(body.lenderName || "").trim();
    if (!lenderId || !lenderName) {
      return errorResponse(400, "LENDER_REQUIRED", "lenderId and lenderName are required");
    }
    return successResponse(
      await creditProposalWorkspaceService.submitToLender({
        opportunityId,
        actorUserId: actor.userId,
        lenderId,
        lenderName,
        to: Array.isArray(body.to) ? body.to : [],
        cc: Array.isArray(body.cc) ? body.cc : [],
        bcc: Array.isArray(body.bcc) ? body.bcc : [],
        subject: String(body.subject || "").trim(),
        textBody: String(body.textBody || ""),
        attachmentDocumentIds: Array.isArray(body.attachmentDocumentIds)
          ? body.attachmentDocumentIds
          : [],
        confirmed: Boolean(body.confirmed),
        externalRecord: Boolean(body.externalRecord),
        isolatedDeliveryOutcome: body.isolatedDeliveryOutcome,
        isolatedAgeHours:
          typeof body.isolatedAgeHours === "number" ? body.isolatedAgeHours : undefined,
        readAccess,
      }),
    );
  } catch (err) {
    const mapped = mapCreditProposalError(err);
    return errorResponse(
      mapped.status,
      mapped.body.error?.code ?? "CREDIT_PROPOSAL_SUBMIT_FAILED",
      mapped.body.error?.message ?? "Failed to submit proposal to lender",
    );
  }
}
