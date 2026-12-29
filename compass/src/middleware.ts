import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import {
  STAGING_ACCESS_COOKIE,
  isStagingRequest,
  readStagingAccessCookieToken,
  requestHostname,
  shouldSetStagingAccessCookie,
  stagingAccessGranted,
} from "@/lib/staging-surface";

const HEALTH_PATHS = new Set(["/api/health", "/api/partner/health"]);

function withRobots(response: NextResponse, staging: boolean, request?: NextRequest): NextResponse {
  if (staging) response.headers.set("X-Robots-Tag", "noindex, nofollow");
  if (
    staging &&
    request &&
    shouldSetStagingAccessCookie({
      hostname: requestHostname({
        hostname: request.nextUrl.hostname,
        hostHeader: request.headers.get("host"),
        forwardedHost: request.headers.get("x-forwarded-host"),
      }),
      authorization: request.headers.get("authorization"),
    })
  ) {
    const token = readStagingAccessCookieToken();
    if (token) {
      response.cookies.set(STAGING_ACCESS_COOKIE, token, {
        httpOnly: true,
        secure: true,
        sameSite: "lax",
        path: "/",
      });
    }
  }
  return response;
}

export function middleware(request: NextRequest) {
  const hostname = requestHostname({
    hostname: request.nextUrl.hostname,
    hostHeader: request.headers.get("host"),
    forwardedHost: request.headers.get("x-forwarded-host"),
  });
  const staging = isStagingRequest(hostname);
  const sarthiHost = hostname === "sarthi.rupeecatalyst.com" || hostname === "staging-sarthi.rupeecatalyst.com";
  const rewriteSarthiRoot = sarthiHost && (request.nextUrl.pathname === "/" || request.nextUrl.pathname === "");
  if (!staging && !sarthiHost) return NextResponse.next();
  if (!staging && rewriteSarthiRoot) {
    const url = request.nextUrl.clone();
    url.pathname = "/sarthi";
    return NextResponse.rewrite(url);
  }
  if (!staging) return NextResponse.next();

  if (request.nextUrl.pathname === "/robots.txt") {
    return withRobots(
      new NextResponse("User-agent: *\nDisallow: /\n", {
        status: 200,
        headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
      }),
      true,
      request,
    );
  }

  if (HEALTH_PATHS.has(request.nextUrl.pathname)) {
    return withRobots(NextResponse.next(), true, request);
  }

    const allowed = stagingAccessGranted({
    hostname,
    authorization: request.headers.get("authorization"),
    stagingAccessHeader: request.headers.get("x-staging-access"),
    stagingAccessCookie: request.cookies.get(STAGING_ACCESS_COOKIE)?.value,
  });
  if (!allowed) {
    return withRobots(
      new NextResponse("Staging authentication required.", {
        status: 401,
        headers: {
          "WWW-Authenticate": 'Basic realm="Rupee Catalyst staging"',
          "Cache-Control": "no-store",
        },
      }),
      true,
      request,
    );
  }

  if (rewriteSarthiRoot) {
    const url = request.nextUrl.clone();
    url.pathname = "/sarthi";
    return withRobots(NextResponse.rewrite(url), true, request);
  }

  return withRobots(NextResponse.next(), true, request);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
