import { resolveCaseReadAccess } from "@server/services/enterprise-case-visibility/read-access";
import { resolveDocumentWorkspaceAccess } from "@server/services/document-workspace/document-workspace-access.service";
import { requireAccessToken } from "@/lib/api/auth-route-utils";
import {
  enterpriseOpportunityApiGuard,
  mapOpportunityRouteError,
} from "../../_lib/route-utils";
import type { DocumentWorkspaceCapability } from "@/lib/document-workspace/access-decision";

export async function authoriseCreditProposal(
  request: Request,
  opportunityId: string,
  capability: DocumentWorkspaceCapability,
) {
  enterpriseOpportunityApiGuard();
  const actor = requireAccessToken(request);
  await resolveDocumentWorkspaceAccess({
    userId: actor.userId,
    capability,
    opportunityId,
  });
  const readAccess = await resolveCaseReadAccess(actor.userId);
  return { actor, readAccess };
}

export function mapCreditProposalError(err: unknown) {
  if (typeof err === "object" && err !== null && "status" in err && !("body" in err)) {
    const status = Number((err as { status?: number }).status);
    const message = err instanceof Error ? err.message : "Credit proposal request failed";
    const code =
      "code" in err && typeof (err as { code?: unknown }).code === "string"
        ? (err as { code: string }).code
        : "CREDIT_PROPOSAL_ERROR";
    if (Number.isFinite(status) && status >= 400) {
      return {
        status,
        body: { success: false as const, error: { code, message } },
      };
    }
  }
  return mapOpportunityRouteError(err);
}
