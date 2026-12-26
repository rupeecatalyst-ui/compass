import { errorResponse, requireAccessToken, successResponse } from "@/lib/api/auth-route-utils";
import { isIsolatedCreditIntelligenceRuntime } from "@/lib/credit-proposal-workspace/isolation";
import { creditProposalWorkspaceService } from "@server/services/credit-proposal-workspace/credit-proposal-workspace.service";
import { mapCreditProposalError } from "@/app/api/enterprise-opportunities/[opportunityId]/credit-proposal/_lib";

/** Isolated synthetic inbound ingest. Never polls a live mailbox. */
export async function POST(request: Request) {
  try {
    const actor = requireAccessToken(request);
    if (!isIsolatedCreditIntelligenceRuntime()) {
      return errorResponse(
        403,
        "ISOLATED_RUNTIME_REQUIRED",
        "Synthetic inbound email is restricted to the isolated certification database.",
      );
    }
    const body = (await request.json().catch(() => ({}))) as {
      messageId?: string;
      fromEmail?: string;
      fromName?: string | null;
      subject?: string;
      textBody?: string;
      inReplyTo?: string | null;
      attachments?: Array<{ filename?: string; mimeType?: string; contentBase64?: string | null }>;
    };
    const messageId = String(body.messageId || "").trim();
    const fromEmail = String(body.fromEmail || "").trim();
    const subject = String(body.subject || "").trim();
    if (!messageId || !fromEmail || !subject) {
      return errorResponse(400, "INBOUND_REQUIRED", "messageId, fromEmail and subject are required");
    }
    return successResponse(
      await creditProposalWorkspaceService.ingestIsolatedInbound({
        actorUserId: actor.userId,
        messageId,
        fromEmail,
        fromName: body.fromName ?? null,
        subject,
        textBody: String(body.textBody || ""),
        inReplyTo: body.inReplyTo ?? null,
        attachments: Array.isArray(body.attachments) ? body.attachments : [],
      }),
    );
  } catch (err) {
    const mapped = mapCreditProposalError(err);
    return errorResponse(
      mapped.status,
      mapped.body.error?.code ?? "ISOLATED_INBOUND_FAILED",
      mapped.body.error?.message ?? "Failed to ingest isolated inbound email",
    );
  }
}
