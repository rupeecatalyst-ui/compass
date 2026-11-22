import {
  errorResponse,
  fromAuthError,
  requireAccessToken,
  successResponse,
} from "@/lib/api/auth-route-utils";
import { isEnterprisePersistencePrisma } from "@/constants/enterprise-persistence";
import { configureEcmPersistencePorts } from "@/lib/enterprise-persistence/server";
import { InvestmentAccessError, investmentCaseService } from "@server/services/enterprise-investments/investment-case.service";
import type { MutualFundJourneyAnswers } from "@/lib/enterprise-investments/journey";
import type { ApiResponse } from "@/types/api";

function guard() {
  if (!isEnterprisePersistencePrisma()) {
    throw new Error("Investments requires ENTERPRISE_PERSISTENCE_MODE=prisma");
  }
  configureEcmPersistencePorts();
}

export async function GET(request: Request) {
  try {
    guard();
    const actor = requireAccessToken(request);
    const params = new URL(request.url).searchParams;
    const listed = await investmentCaseService.list({
      actor,
      search: params.get("search") ?? undefined,
      page: Number(params.get("page") ?? "1"),
      pageSize: Number(params.get("pageSize") ?? "25"),
    });
    return successResponse({
      cases: listed.cases,
      investors: listed.investors,
      page: listed.page,
      pageSize: listed.pageSize,
      total: listed.total,
      journeyPublished: investmentCaseService.journey.published,
    });
  } catch (err) {
    if (err instanceof InvestmentAccessError) {
      return errorResponse(403, "INVESTMENT_CASE_FORBIDDEN", err.message);
    }
    if (typeof err === "object" && err !== null && "status" in err && "body" in err) {
      return fromAuthError(err as { status: number; body: ApiResponse<unknown> });
    }
    const message = err instanceof Error ? err.message : "Failed to load investments";
    return errorResponse(500, "INVESTMENTS_LIST_FAILED", message);
  }
}

export async function POST(request: Request) {
  try {
    guard();
    const actor = requireAccessToken(request);
    const body = (await request.json()) as {
      mobile?: string;
      name?: string;
      submissionKey?: string;
      answers?: MutualFundJourneyAnswers;
      ownerName?: string;
    };
    const result = await investmentCaseService.ensureFromJourney({
      mobile: body.mobile ?? "",
      name: body.name ?? "",
      submissionKey: body.submissionKey ?? "",
      answers: body.answers ?? {},
      actor,
      ownerName: body.ownerName,
    });
    return successResponse(result, result.idempotentReplay ? 200 : 201);
  } catch (err) {
    if (err instanceof InvestmentAccessError) {
      return errorResponse(403, "INVESTMENT_CASE_FORBIDDEN", err.message);
    }
    if (typeof err === "object" && err !== null && "status" in err && "body" in err) {
      return fromAuthError(err as { status: number; body: ApiResponse<unknown> });
    }
    const message = err instanceof Error ? err.message : "Failed to open investment case";
    return errorResponse(400, "INVESTMENT_CASE_CREATE_FAILED", message);
  }
}
