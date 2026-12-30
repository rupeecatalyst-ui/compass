/**
 * Provider-neutral COMPASS OTP adapter.
 * Sending stays disabled until SMS provider + DLT credentials are configured.
 * Never stores plaintext OTP. Never exposes a production bypass code.
 */

import { createHash, randomInt, timingSafeEqual } from "node:crypto";

export type CompassOtpConfig = {
  deliveryEnabled: boolean;
  provider?: string | null;
  dltPrincipalEntityId?: string | null;
  approvedHeader?: string | null;
  approvedTemplateId?: string | null;
  ttlSeconds: number;
  maxAttempts: number;
  resendCooldownSeconds: number;
};

export function readCompassOtpConfig(): CompassOtpConfig {
  const provider = process.env.COMPASS_SMS_OTP_PROVIDER?.trim() || null;
  const dlt = process.env.COMPASS_SMS_DLT_PE_ID?.trim() || null;
  const header = process.env.COMPASS_SMS_OTP_HEADER?.trim() || null;
  const template = process.env.COMPASS_SMS_OTP_TEMPLATE_ID?.trim() || null;
  const flagOn = process.env.COMPASS_OTP_ENABLED === "true";
  const deliveryEnabled = flagOn && Boolean(provider && dlt && header && template);
  return {
    deliveryEnabled,
    provider,
    dltPrincipalEntityId: dlt,
    approvedHeader: header,
    approvedTemplateId: template,
    ttlSeconds: 300,
    maxAttempts: 5,
    resendCooldownSeconds: 60,
  };
}

export function hashOtp(otp: string, salt: string): string {
  return createHash("sha256").update(`${salt}:${otp}`).digest("hex");
}

export type CompassOtpMode = "off" | "staging_test" | "live";

/**
 * Central COMPASS / Sarthi OTP mode.
 * Live delivery wins when the authorised provider is fully configured.
 * Isolated staging transport is simulated verification only.
 */
export function compassOtpMode(): CompassOtpMode {
  if (readCompassOtpConfig().deliveryEnabled) return "live";
  if (isolatedOtpTestTransportEnabled()) return "staging_test";
  return "off";
}

export function compassOtpDigitLength(): 4 | 6 {
  return compassOtpMode() === "staging_test" ? 4 : 6;
}

export function generateNumericOtp(): string {
  if (compassOtpMode() === "staging_test") {
    const configured = process.env.COMPASS_OTP_STAGING_TEST_CODE?.trim() ?? "";
    if (/^\d{4}$/.test(configured)) return configured;
    return String(randomInt(0, 10_000)).padStart(4, "0");
  }
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export function verifyHashedOtp(input: { otp: string; salt: string; hash: string }): boolean {
  const actual = hashOtp(input.otp, input.salt);
  if (actual.length !== input.hash.length) return false;
  try {
    return timingSafeEqual(Buffer.from(actual), Buffer.from(input.hash));
  } catch {
    return false;
  }
}

export function compassOtpUiEnabled(): boolean {
  return compassOtpChallengeAvailable();
}

/**
 * Customer journeys may issue a challenge when production SMS delivery is on,
 * or when the isolated certification transport is on. Isolated transport never
 * turns production delivery on.
 */
export function compassOtpChallengeAvailable(): boolean {
  return compassOtpMode() !== "off";
}

function hostnameFromUrl(value: string | undefined): string {
  try {
    return new URL(value ?? "").hostname.toLowerCase();
  } catch {
    return "";
  }
}

function hostedStagingIsolatedOtpAllowed(): boolean {
  const deployment = (process.env.NEXT_PUBLIC_CATALYST_DEPLOYMENT_ENV ?? "").trim().toLowerCase();
  if (deployment === "production") return false;
  const hosts = [
    hostnameFromUrl(process.env.NEXT_PUBLIC_APP_URL),
    hostnameFromUrl(process.env.NEXT_PUBLIC_COMPASS_URL),
    hostnameFromUrl(process.env.CATALYST_ONE_API_URL),
  ];
  return hosts.some(
    (host) =>
      host.endsWith(".hostingersite.com") ||
      host === "staging-catalyst-one.rupeecatalyst.com" ||
      host === "staging-compass.rupeecatalyst.com",
  );
}

/**
 * In-process certification transport. It never enables production delivery,
 * never accepts a fixed bypass code, and is ignored when the real OTP provider
 * flag is on. Hosted production NODE_ENV stays closed unless the process is
 * the isolated staging surface.
 */
export function isolatedOtpTestTransportEnabled(): boolean {
  if (process.env.COMPASS_OTP_ENABLED === "true") return false;
  if (process.env.COMPASS_OTP_TEST_TRANSPORT !== "isolated") return false;
  if (process.env.NODE_ENV !== "production") return true;
  return hostedStagingIsolatedOtpAllowed();
}
