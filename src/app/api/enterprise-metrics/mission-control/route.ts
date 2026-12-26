/**
 * CO-ARCH-005 — Authenticated Mission Control Snapshot read (no heavy compute).
 */
import {
  errorResponse,
  fromAuthError,
  requireAccessToken,
  successResponse,
} from "@/lib/api/auth-route-utils";
import type { ApiResponse } from "@/types/api";
import {
  EME_MISSION_CONTROL_SNAPSHOT_KEY,
  EME_PERIOD_LATEST,
} from "@/constants/enterprise-metrics-engine";
import { enterpriseMetricsEngineService } from "@server/services/enterprise-metrics-engine";
import type { MissionControlExecutiveSnapshotPayload } from "@server/services/enterprise-metrics-engine/compose-mission-control-snapshot";
import { hasOrgWideCaseVisibility } from "@/lib/enterprise-case-visibility";

export async function GET(request: Request) {
  try {
    const actor = requireAccessToken(request);
    const snapshot = await enterpriseMetricsEngineService.getLatestSnapshot<
      MissionControlExecutiveSnapshotPayload
    >(EME_MISSION_CONTROL_SNAPSHOT_KEY, { periodKey: EME_PERIOD_LATEST });

    if (!snapshot) {
      return successResponse({
        snapshot: null,
        metadata: null,
        message:
          "Mission Control Snapshot is not available yet. An Administrator must run Force Recalculate or wait for the scheduled Enterprise Intelligence refresh.",
      });
    }

    const payload = snapshot.payload;
    const visiblePayload = hasOrgWideCaseVisibility(actor.role) || !payload
      ? payload
      : { ...payload, commercialAccounting: { restricted: true, code: "COMMERCIAL_METRICS_RESTRICTED" } };
    const asOf = snapshot.asOf || snapshot.payload?.asOf || null;
    const staleAfterMs = 26 * 60 * 60 * 1000;
    const stale = asOf ? Date.now() - new Date(asOf).getTime() > staleAfterMs : true;
    return successResponse({
      snapshot: visiblePayload,
      metadata: {
        asOf: snapshot.asOf,
        version: snapshot.payload?.version ?? null,
        category: snapshot.category,
        metricKey: snapshot.metricKey,
        score: snapshot.score,
        band: snapshot.band,
        stale,
        recordScope: snapshot.payload?.governance?.recordScope ?? null,
        eteAvailable: snapshot.payload?.governance?.eteAvailable ?? null,
        sourceModules: snapshot.payload?.sourceModules ?? [],
      },
    });
  } catch (err) {
    if ((err as { status?: number }).status === 401) {
      return fromAuthError(err as { status: number; body: ApiResponse<unknown> });
    }
    return errorResponse(
      500,
      "MC_SNAPSHOT_READ_FAILED",
      err instanceof Error ? err.message : "Failed to read Mission Control Snapshot",
    );
  }
}
