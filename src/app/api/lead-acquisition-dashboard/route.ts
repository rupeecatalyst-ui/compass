import {
  errorResponse,
  fromAuthError,
  requireAccessToken,
  successResponse,
} from "@/lib/api/auth-route-utils";
import { leadAcquisitionDashboardService } from "@server/services/lead-acquisition-dashboard/lead-acquisition-dashboard.service";

function isAuthFailure(error: unknown): error is { status: number; body: import("@/types/api").ApiResponse } {
  return Boolean(error && typeof error === "object" && "status" in error && "body" in error);
}

function routeError(error: unknown) {
  if (isAuthFailure(error)) return fromAuthError(error);
  const next = error as { status?: number; code?: string; message?: string };
  if (next.status) {
    return errorResponse(
      next.status,
      next.code ?? "LEAD_ACQUISITION_ERROR",
      next.message ?? "Unable to load lead acquisition.",
    );
  }
  return errorResponse(500, "LEAD_ACQUISITION_LOAD_FAILED", "Unable to load lead acquisition.");
}

export async function GET(request: Request) {
  try {
    const actor = requireAccessToken(request);
    const url = new URL(request.url);
    const data = await leadAcquisitionDashboardService.load(
      { userId: actor.userId, role: actor.role },
      url.searchParams,
    );
    return successResponse(data);
  } catch (error) {
    return routeError(error);
  }
}
