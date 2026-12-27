import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { AUTH_ROUTES, PROTECTED_ROUTES, ROUTES } from "@/constants/routes";
import {
  STAGING_ACCESS_COOKIE,
  isStagingRequest,
  readStagingAccessCookieToken,
  requestHostname,
  shouldSetStagingAccessCookie,
  stagingAccessGranted,
} from "@/lib/staging-surface";

const HEALTH_PATHS = new Set(["/api/health", "/api/partner/health"]);

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );
}

function isAuthPath(pathname: string): boolean {
  return AUTH_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`));
}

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

function denyStaging(): NextResponse {
  return withRobots(
    new NextResponse("Staging authentication required.", {
      status: 401,
      headers: {
        "WWW-Authenticate": 'Basic realm="Rupee Catalyst staging"',
        "Cache-Control": "no-store",
      },
    }),
    true,
  );
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hostname = requestHostname({
    hostname: request.nextUrl.hostname,
    hostHeader: request.headers.get("host"),
    forwardedHost: request.headers.get("x-forwarded-host"),
  });
  const staging = isStagingRequest(hostname);

  if (staging && pathname === "/robots.txt") {
    return withRobots(
      new NextResponse("User-agent: *\nDisallow: /\n", {
        status: 200,
        headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
      }),
      true,
      request,
    );
  }

  if (staging && !HEALTH_PATHS.has(pathname)) {
    const allowed = stagingAccessGranted({
      hostname,
      authorization: request.headers.get("authorization"),
      stagingAccessHeader: request.headers.get("x-staging-access"),
      stagingAccessCookie: request.cookies.get(STAGING_ACCESS_COOKIE)?.value,
    });
    if (!allowed) return denyStaging();
  }

  const accessToken = request.cookies.get("compass-access-token")?.value;

  if (pathname === ROUTES.HOME) {
    const destination = accessToken ? ROUTES.DASHBOARD : ROUTES.LOGIN;
    return withRobots(NextResponse.redirect(new URL(destination, request.url)), staging, request);
  }

  if (pathname === ROUTES.CREATE_ORGANIZATION || pathname.startsWith(`${ROUTES.CREATE_ORGANIZATION}/`)) {
    return withRobots(NextResponse.redirect(new URL(ROUTES.LOGIN, request.url)), staging, request);
  }

  if (isProtectedPath(pathname) && !accessToken) {
    const loginUrl = new URL(ROUTES.LOGIN, request.url);
    loginUrl.searchParams.set("redirect", pathname);
    return withRobots(NextResponse.redirect(loginUrl), staging, request);
  }

  if (isAuthPath(pathname) && accessToken) {
    return withRobots(NextResponse.redirect(new URL(ROUTES.DASHBOARD, request.url)), staging, request);
  }

  return withRobots(NextResponse.next(), staging, request);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
