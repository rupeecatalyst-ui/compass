import {
  errorResponse,
  fromAuthError,
  requireAccessToken,
  successResponse,
} from "@/lib/api/auth-route-utils";
import { isEnterprisePersistencePrisma } from "@/constants/enterprise-persistence";
import { configureEcmPersistencePorts } from "@/lib/enterprise-persistence/server";
import { investmentCaseService } from "@server/services/enterprise-investments/investment-case.service";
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
    requireAccessToken(request);
    const search = new URL(request.url).searchParams.get("search") ?? undefined;
    const [cases, investors] = await Promise.all([
      investmentCaseService.list(search),
      investmentCaseService.searchInvestors(search),
    ]);
    return successResponse({
      cases,
      investors: investors.items,
      journeyPublished: investmentCaseService.journey.published,
    });
  } catch (err) {
    if (typeof err === "object" && err !== null && "status" in err) {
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
      actorUserId: actor.userId,
      ownerName: body.ownerName,
    });
    return successResponse(result, result.idempotentReplay ? 200 : 201);
  } catch (err) {
    if (typeof err === "object" && err !== null && "status" in err) {
      return fromAuthError(err as { status: number; body: ApiResponse<unknown> });
    }
    const message = err instanceof Error ? err.message : "Failed to open investment case";
    return errorResponse(400, "INVESTMENT_CASE_CREATE_FAILED", message);
  }
}
