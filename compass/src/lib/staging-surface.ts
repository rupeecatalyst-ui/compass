/**
 * Isolated Hostinger staging identity. Production COMPASS stays indexable.
 */

const STAGING_HOSTS = new Set([
  "staging-catalyst-one.rupeecatalyst.com",
  "staging-compass.rupeecatalyst.com",
  "staging-sarthi.rupeecatalyst.com",
]);

export function normalizeHostname(hostname: string | null | undefined): string {
  return (hostname ?? "").trim().toLowerCase().replace(/\.$/, "").split(":")[0] ?? "";
}

export function isProductionPublicHost(hostname: string | null | undefined): boolean {
  const host = normalizeHostname(hostname);
  return (
    host === "catalyst-one.rupeecatalyst.com" ||
    host === "www.rupeecatalyst.com" ||
    host === "rupeecatalyst.com"
  );
}

export function isStagingSurfaceHost(hostname: string | null | undefined): boolean {
  const host = normalizeHostname(hostname);
  if (!host) return false;
  if (isProductionPublicHost(host)) return false;
  return host.endsWith(".hostingersite.com") || STAGING_HOSTS.has(host);
}

export function requestHostname(input: {
  hostname?: string | null;
  hostHeader?: string | null;
  forwardedHost?: string | null;
}): string {
  const forwarded = (input.forwardedHost ?? "").split(",")[0]?.trim();
  return normalizeHostname(forwarded || input.hostHeader || input.hostname);
}

export function isStagingRequest(
  hostname: string | null | undefined,
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (isProductionPublicHost(hostname)) return false;
  if (isStagingSurfaceHost(hostname)) return true;
  return isStagingSurfaceFromEnv(env);
}

export function hostnameFromUrl(value: string | undefined): string {
  try {
    return new URL(value ?? "").hostname.toLowerCase();
  } catch {
    return "";
  }
}

export function isStagingSurfaceFromEnv(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return (
    isStagingSurfaceHost(hostnameFromUrl(process.env.NEXT_PUBLIC_COMPASS_URL)) ||
    isStagingSurfaceHost(hostnameFromUrl(process.env.CATALYST_ONE_API_URL)) ||
    isStagingSurfaceHost(hostnameFromUrl(env.NEXT_PUBLIC_COMPASS_URL)) ||
    isStagingSurfaceHost(hostnameFromUrl(env.CATALYST_ONE_API_URL))
  );
}

export function readStagingAccessCredentials(
  env: Record<string, string | undefined> = process.env,
): { user: string; password: string } | null {
  const user = env.STAGING_ACCESS_USER?.trim() ?? "";
  const password = env.STAGING_ACCESS_PASSWORD ?? "";
  if (!user || !password) return null;
  return { user, password };
}

function decodeBasic(header: string): { user: string; password: string } | null {
  if (!header.toLowerCase().startsWith("basic ")) return null;
  try {
    const decoded = atob(header.slice(6).trim());
    const split = decoded.indexOf(":");
    if (split < 1) return null;
    return { user: decoded.slice(0, split), password: decoded.slice(split + 1) };
  } catch {
    return null;
  }
}

export const STAGING_ACCESS_COOKIE = "rc-staging-gate";

export function readStagingAccessCookieToken(
  env: Record<string, string | undefined> = process.env,
): string | null {
  const token = env.STAGING_ACCESS_TOKEN?.trim() ?? "";
  return token || null;
}

export function stagingAccessGranted(input: {
  hostname: string;
  authorization?: string | null;
  stagingAccessHeader?: string | null;
  stagingAccessCookie?: string | null;
  env?: Record<string, string | undefined>;
}): boolean {
  const env = input.env ?? process.env;
  if (!isStagingRequest(input.hostname, env)) return true;
  const expected = readStagingAccessCredentials(env);
  const cookieToken = readStagingAccessCookieToken(env);
  if (!expected || !cookieToken) return false;
  if ((input.stagingAccessCookie ?? "").trim() === cookieToken) return true;
  const basic = decodeBasic(input.authorization ?? "");
  if (basic && basic.user === expected.user && basic.password === expected.password) return true;
  const custom = (input.stagingAccessHeader ?? "").trim();
  if (!custom) return false;
  try {
    const decoded = atob(custom);
    const split = decoded.indexOf(":");
    if (split < 1) return false;
    return decoded.slice(0, split) === expected.user && decoded.slice(split + 1) === expected.password;
  } catch {
    return false;
  }
}

export function shouldSetStagingAccessCookie(input: {
  hostname: string;
  authorization?: string | null;
  env?: Record<string, string | undefined>;
}): boolean {
  const env = input.env ?? process.env;
  if (!isStagingRequest(input.hostname, env)) return false;
  const expected = readStagingAccessCredentials(env);
  if (!expected) return false;
  const basic = decodeBasic(input.authorization ?? "");
  return Boolean(basic && basic.user === expected.user && basic.password === expected.password);
}

export function encodeStagingAccessHeader(
  env: Record<string, string | undefined> = process.env,
): string | null {
  const creds = readStagingAccessCredentials(env);
  if (!creds) return null;
  return btoa(`${creds.user}:${creds.password}`);
}
