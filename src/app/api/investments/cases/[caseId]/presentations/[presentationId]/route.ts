import { readFileSync } from "node:fs";
import {
  errorResponse,
  fromAuthError,
  requireAccessToken,
} from "@/lib/api/auth-route-utils";
import { isEnterprisePersistencePrisma } from "@/constants/enterprise-persistence";
import { configureEcmPersistencePorts } from "@/lib/enterprise-persistence/server";
import { InvestmentAccessError, investmentCaseService } from "@server/services/enterprise-investments/investment-case.service";
import type { ApiResponse } from "@/types/api";
import { NextResponse } from "next/server";

type RouteContext = { params: Promise<{ caseId: string; presentationId: string }> };

function guard() {
  if (!isEnterprisePersistencePrisma()) {
    throw new Error("Investments requires ENTERPRISE_PERSISTENCE_MODE=prisma");
  }
  configureEcmPersistencePorts();
}

export async function GET(request: Request, context: RouteContext) {
  try {
    guard();
    const actor = requireAccessToken(request);
    const { caseId, presentationId } = await context.params;
    const file = await investmentCaseService.readPresentationDownload({
      caseId,
      presentationId,
      actor,
    });
    if (!file) return errorResponse(404, "INVESTMENT_PRESENTATION_NOT_FOUND", "Presentation not found.");
    const body = readFileSync(file.filePath);
    return new NextResponse(new Uint8Array(body), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "Content-Disposition": `attachment; filename="${file.fileName}"`,
        "Cache-Control": "no-store",
        "X-Investment-Presentation-Status": file.approvalStatus,
      },
    });
  } catch (err) {
    if (err instanceof InvestmentAccessError) return errorResponse(403, "INVESTMENT_CASE_FORBIDDEN", err.message);
    if (typeof err === "object" && err !== null && "status" in err && "body" in err) {
      return fromAuthError(err as { status: number; body: ApiResponse<unknown> });
    }
    const message = err instanceof Error ? err.message : "Failed to download presentation";
    return errorResponse(500, "INVESTMENT_PRESENTATION_DOWNLOAD_FAILED", message);
  }
}
