import type { NextRequest } from "next/server";
import { searchCompassLenderDirectory } from "@server/services/compass-customer-gateway/compass-lender-directory.service";
import { resolveCompassGatewayOrganizationId } from "@server/services/compass-customer-gateway/compass-organization.resolver";
import {
  assertCompassGatewayAuthorized,
  compassGatewayError,
  compassGatewaySuccess,
} from "@/lib/compass-customer-gateway/route-utils";

/**
 * Public current-lender search. Enterprise Lender Directory only.
 * Results appear after the customer types. An id lookup resolves one institution.
 */
export async function GET(request: NextRequest) {
  const auth = assertCompassGatewayAuthorized(request);
  if (auth instanceof Response) return auth;

  try {
    const organizationId = await resolveCompassGatewayOrganizationId();
    const lenders = await searchCompassLenderDirectory({
      organizationId,
      query: request.nextUrl.searchParams.get("q") ?? "",
      id: request.nextUrl.searchParams.get("id") ?? "",
    });
    return compassGatewaySuccess({ lenders });
  } catch {
    return compassGatewayError(503, "LENDER_DIRECTORY_UNAVAILABLE", "Lender search is unavailable.");
  }
}
