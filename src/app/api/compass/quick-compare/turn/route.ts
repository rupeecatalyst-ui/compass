import type { NextRequest } from "next/server";
import {
  assertCompassGatewayAuthorized,
  compassGatewayError,
  compassGatewaySuccess,
  readBearerJourneyToken,
} from "@/lib/compass-customer-gateway/route-utils";
import { quickCompareService } from "@server/services/compass-quick-compare/quick-compare.service";

export async function POST(request: NextRequest) {
  const auth = assertCompassGatewayAuthorized(request);
  if (auth instanceof Response) return auth;
  const token = readBearerJourneyToken(request);
  if (!token) return compassGatewayError(401, "MISSING_SESSION", "Loan Fitness Check session token is required.");
  try {
    const body = (await request.json()) as {
      field?: string;
      value?: string;
      text?: string;
      consentContact?: boolean;
      consentPromo?: boolean;
      language?: string;
    };
    const data = await quickCompareService.turn({ sessionToken: token, ...body });
    return compassGatewaySuccess(data);
  } catch {
    return compassGatewayError(
      400,
      "QUICK_COMPARE_TURN_FAILED",
      "I could not complete that reply. Your earlier information is saved. Please send the last message again, or continue the loan journey.",
    );
  }
}

export async function GET(request: NextRequest) {
  const auth = assertCompassGatewayAuthorized(request);
  if (auth instanceof Response) return auth;
  const token = readBearerJourneyToken(request);
  if (!token) return compassGatewayError(401, "MISSING_SESSION", "Loan Fitness Check session token is required.");
  try {
    return compassGatewaySuccess(await quickCompareService.resume(token));
  } catch {
    return compassGatewayError(404, "SESSION_NOT_FOUND", "This comparison could not be resumed.");
  }
}

export async function PATCH(request: NextRequest) {
  const auth = assertCompassGatewayAuthorized(request);
  if (auth instanceof Response) return auth;
  const token = readBearerJourneyToken(request);
  if (!token) return compassGatewayError(401, "MISSING_SESSION", "Loan Fitness Check session token is required.");
  try {
    const body = (await request.json().catch(() => ({}))) as { attribution?: Record<string, unknown> };
    return compassGatewaySuccess(await quickCompareService.resume(token, body.attribution ?? body));
  } catch {
    return compassGatewayError(404, "SESSION_NOT_FOUND", "This comparison could not be resumed.");
  }
}
