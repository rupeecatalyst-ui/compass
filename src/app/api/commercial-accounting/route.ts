import {
  errorResponse,
  requireAccessToken,
  successResponse,
} from "@/lib/api/auth-route-utils";
import { enterpriseCommercialAccountingService } from "@server/services/enterprise-commercial-accounting/enterprise-commercial-accounting.service";

function routeError(error: unknown, fallback: string) {
  const auth = error as { status?: number; body?: unknown };
  if (auth.status && auth.body) {
    return errorResponse(auth.status, "AUTH_ERROR", "Authentication required");
  }
  const status = (error as { statusCode?: number }).statusCode ?? 500;
  return errorResponse(
    status,
    (error as { code?: string }).code ?? fallback,
    error instanceof Error ? error.message : "Commercial accounting request failed",
  );
}

function ownerIds(url: URL) {
  return url.searchParams
    .getAll("ownerUserId")
    .flatMap((value) => value.split(","))
    .map((value) => value.trim())
    .filter(Boolean);
}

export async function GET(request: Request) {
  try {
    const actor = requireAccessToken(request);
    const url = new URL(request.url);
    const view = url.searchParams.get("view") ?? "metrics";
    const reader = { userId: actor.userId, role: actor.role };
    if (view === "registry") {
      return successResponse(
        await enterpriseCommercialAccountingService.registry({
          q: url.searchParams.get("q"),
          financialYear: url.searchParams.get("financialYear"),
          ownerUserIds: ownerIds(url),
          product: url.searchParams.get("product"),
          lender: url.searchParams.get("lender"),
          status: url.searchParams.get("status"),
          closure: url.searchParams.get("closure"),
        }, reader),
      );
    }
    if (view === "obligations") {
      return successResponse(await enterpriseCommercialAccountingService.obligations(reader));
    }
    if (view === "case") {
      const caseId = url.searchParams.get("caseId")?.trim();
      if (!caseId) return errorResponse(400, "CASE_REQUIRED", "caseId is required");
      return successResponse(await enterpriseCommercialAccountingService.caseDetail(caseId, reader));
    }
    return successResponse(
      await enterpriseCommercialAccountingService.metrics({
        financialYear: url.searchParams.get("financialYear"),
        ownerUserIds: ownerIds(url),
        product: url.searchParams.get("product"),
        lender: url.searchParams.get("lender"),
      }, reader),
    );
  } catch (error) {
    return routeError(error, "COMMERCIAL_ACCOUNTING_GET_FAILED");
  }
}

export async function POST(request: Request) {
  try {
    const actor = requireAccessToken(request);
    const body = (await request.json()) as Record<string, unknown>;
    const action = String(body.action ?? "");
    const caseId = typeof body.caseId === "string" ? body.caseId : "";
    const settlementId = typeof body.settlementId === "string" ? body.settlementId : "";
    const opportunityId = typeof body.opportunityId === "string" ? body.opportunityId : "";
    const reason = typeof body.reason === "string" ? body.reason : "";
    const settlement = {
      amount: Number(body.amount),
      settlementDate: String(body.settlementDate ?? ""),
      idempotencyKey: String(body.idempotencyKey ?? ""),
      externalReference: typeof body.externalReference === "string" ? body.externalReference : null,
      remarks: typeof body.remarks === "string" ? body.remarks : null,
      supportingDocumentId: typeof body.supportingDocumentId === "string" ? body.supportingDocumentId : null,
    };
    switch (action) {
      case "confirm-revenue":
        return successResponse(
          await enterpriseCommercialAccountingService.confirmRevenue(
            caseId,
            {
              commissionPercent: Number(body.commissionPercent),
              invoicePartyId: typeof body.invoicePartyId === "string" ? body.invoicePartyId : null,
              echoedGross: body.grossCommercialRevenue == null ? null : Number(body.grossCommercialRevenue),
            },
            actor,
          ),
        );
      case "complete-billing":
        return successResponse(
          await enterpriseCommercialAccountingService.completeBilling(
            caseId,
            { externalBillingReference: typeof body.externalBillingReference === "string" ? body.externalBillingReference : null },
            actor,
          ),
        );
      case "submit-revenue-settlement":
        return successResponse(await enterpriseCommercialAccountingService.submitRevenueSettlement(caseId, settlement, actor));
      case "post-revenue-settlement":
        return successResponse(await enterpriseCommercialAccountingService.postRevenueSettlement(settlementId, actor));
      case "reject-revenue-settlement":
        return successResponse(await enterpriseCommercialAccountingService.rejectRevenueSettlement(settlementId, reason, actor));
      case "void-revenue-settlement":
        return successResponse(await enterpriseCommercialAccountingService.voidRevenueSettlement(settlementId, reason, actor));
      case "submit-partner-settlement":
        return successResponse(await enterpriseCommercialAccountingService.submitPartnerSettlement(opportunityId, settlement, actor));
      case "post-partner-settlement":
        return successResponse(await enterpriseCommercialAccountingService.postPartnerSettlement(settlementId, actor));
      case "reject-partner-settlement":
        return successResponse(await enterpriseCommercialAccountingService.rejectPartnerSettlement(settlementId, reason, actor));
      case "void-partner-settlement":
        return successResponse(await enterpriseCommercialAccountingService.voidPartnerSettlement(settlementId, reason, actor));
      case "submit-advantage-settlement":
        return successResponse(await enterpriseCommercialAccountingService.submitAdvantageSettlement(opportunityId, settlement, actor));
      case "post-advantage-settlement":
        return successResponse(await enterpriseCommercialAccountingService.postAdvantageSettlement(settlementId, actor));
      case "reject-advantage-settlement":
        return successResponse(await enterpriseCommercialAccountingService.rejectAdvantageSettlement(settlementId, reason, actor));
      case "void-advantage-settlement":
        return successResponse(await enterpriseCommercialAccountingService.voidAdvantageSettlement(settlementId, reason, actor));
      case "adjust-revenue":
        return successResponse(
          await enterpriseCommercialAccountingService.adjustRevenue(
            caseId,
            {
              revisedDisbursementAmount:
                body.revisedDisbursementAmount == null ? null : Number(body.revisedDisbursementAmount),
              revisedCommissionPercent:
                body.revisedCommissionPercent == null ? null : Number(body.revisedCommissionPercent),
              reason,
            },
            actor,
          ),
        );
      case "preview-conversion":
        return successResponse(await enterpriseCommercialAccountingService.previewConversion(caseId));
      case "approve-conversion":
        return successResponse(
          await enterpriseCommercialAccountingService.approveConversion(
            caseId,
            String(body.idempotencyKey ?? ""),
            actor,
          ),
        );
      default:
        return errorResponse(400, "UNKNOWN_ACTION", "Unknown commercial accounting action");
    }
  } catch (error) {
    return routeError(error, "COMMERCIAL_ACCOUNTING_POST_FAILED");
  }
}
