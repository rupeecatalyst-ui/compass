/**
 * Milestone 06 historical Reports & Analytics.
 * Reads governed registries. Export uses the same compose pack.
 */
import { NextResponse } from "next/server";
import {
  errorResponse,
  fromAuthError,
  requireAccessToken,
  successResponse,
} from "@/lib/api/auth-route-utils";
import { resolveCompassGatewayOrganizationId } from "@server/services/compass-customer-gateway/compass-organization.resolver";
import {
  buildMissionControlReportsCsv,
  composeMissionControlReports,
} from "@server/services/mission-control-reports/compose.service";

function isAuthFailure(error: unknown): error is { status: number; body: import("@/types/api").ApiResponse } {
  return Boolean(error && typeof error === "object" && "status" in error && "body" in error);
}

export async function GET(request: Request) {
  try {
    const actor = requireAccessToken(request);
    const organizationId = await resolveCompassGatewayOrganizationId();
    const url = new URL(request.url);
    const pack = await composeMissionControlReports({
      organizationId,
      actor: { userId: actor.userId, role: actor.role },
      query: url.searchParams,
    });
    if (url.searchParams.get("export") === "csv") {
      const file = buildMissionControlReportsCsv(pack);
      return new NextResponse(file.body, {
        status: 200,
        headers: {
          "Content-Type": file.contentType,
          "Content-Disposition": `attachment; filename="${file.filename}"`,
          "Cache-Control": "no-store",
        },
      });
    }
    return successResponse(pack);
  } catch (error) {
    if (isAuthFailure(error)) return fromAuthError(error);
    const next = error as { status?: number };
    if (next.status === 401) return fromAuthError(error as { status: number; body: import("@/types/api").ApiResponse });
    return errorResponse(
      500,
      "MC_REPORTS_FAILED",
      error instanceof Error ? error.message : "Unable to load reports.",
    );
  }
}
