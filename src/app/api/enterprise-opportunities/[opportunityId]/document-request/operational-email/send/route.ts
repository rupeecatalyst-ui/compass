import {
  errorResponse,
  fromAuthError,
  requireAccessToken,
  successResponse,
} from "@/lib/api/auth-route-utils";
import { isEnterprisePersistencePrisma } from "@/constants/enterprise-persistence";
import {
  enterpriseOpportunityApiGuard,
  mapOpportunityRouteError,
} from "@/app/api/enterprise-opportunities/_lib/route-utils";
import { enterpriseOpportunityService } from "@server/services/enterprise-opportunity";
import {
  dispatchDocumentRequestOperationalEmail,
  hasDocumentRequestEmailBeenSent,
} from "@server/services/enterprise-communication-center/operational-email-dispatch.service";

type Ctx = { params: Promise<{ opportunityId: string }> };

function requestHostIsStaging(request: Request): boolean {
  const host = (request.headers.get("x-forwarded-host") || request.headers.get("host") || "")
    .split(",")[0]
    ?.trim()
    .toLowerCase();
  return Boolean(
    host?.startsWith("staging-") ||
      host?.includes("staging-catalyst-one") ||
      host?.endsWith(".hostingersite.com"),
  );
}

/** POST — server-side document_request operational email (RecipientRouter + SMTP). */
export async function POST(request: Request, context: Ctx) {
  try {
    if (!isEnterprisePersistencePrisma()) {
      return errorResponse(503, "PERSISTENCE_REQUIRED", "Requires prisma persistence");
    }
    enterpriseOpportunityApiGuard();
    const actor = requireAccessToken(request);
    const { opportunityId } = await context.params;
    const body = (await request.json().catch(() => ({}))) as {
      uploadUrl?: string;
      customerDisplayName?: string;
      loanProduct?: string;
      borrowerType?: string;
      constitution?: string;
      asReminder?: boolean;
      testSubject?: string;
      documentSummary?: string;
      dealId?: string;
      sourceEventId?: string;
      confirmResend?: boolean;
    };

    const uploadUrl = String(body.uploadUrl || "").trim();
    if (!uploadUrl || !uploadUrl.startsWith("http")) {
      return errorResponse(
        400,
        "UPLOAD_URL_REQUIRED",
        "A valid secure upload URL is required.",
      );
    }

    const opp = await enterpriseOpportunityService.getOpportunity(opportunityId);
    const actorName = actor.email || actor.userId || "Relationship Manager";

    if (!body.asReminder && !body.confirmResend) {
      const alreadySent = await hasDocumentRequestEmailBeenSent({
        organizationId: opp.organizationId,
        opportunityId: opp.id,
      });
      if (alreadySent) {
        return errorResponse(
          409,
          "LOD_EMAIL_ALREADY_SENT",
          "This List of Documents was already emailed. Confirm to send again.",
        );
      }
    }

    const result = await dispatchDocumentRequestOperationalEmail({
      organizationId: opp.organizationId,
      opportunityId: opp.id,
      opportunityNumber: opp.opportunityNumber,
      dealId: body.dealId?.trim() || null,
      actorUserId: actor.userId,
      actorName,
      uploadUrl,
      customerDisplayName: String(body.customerDisplayName || opp.primaryContactName || "Customer"),
      loanProduct: String(body.loanProduct || opp.productLabel || "Loan"),
      borrowerType: String(body.borrowerType || "N/A"),
      constitution: String(body.constitution || "N/A"),
      asReminder: Boolean(body.asReminder),
      testSubject: body.testSubject ? String(body.testSubject) : undefined,
      documentSummary: body.documentSummary ? String(body.documentSummary) : undefined,
      sourceEventId: body.sourceEventId ? String(body.sourceEventId) : undefined,
      forceIsolatedTransport: requestHostIsStaging(request),
    });

    return successResponse(result);
  } catch (err) {
    const mapped = mapOpportunityRouteError(err);
    if (mapped.status === 401 || mapped.status === 404 || mapped.status === 503) {
      return fromAuthError(mapped as Parameters<typeof fromAuthError>[0]);
    }
    return errorResponse(
      mapped.status,
      mapped.body.error?.code ?? "DOC_REQ_EMAIL_SEND_FAILED",
      mapped.body.error?.message ?? "Failed to send document request email",
    );
  }
}
