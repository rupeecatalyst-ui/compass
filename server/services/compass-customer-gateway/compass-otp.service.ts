/**
 * Server-side COMPASS OTP challenges.
 * Production delivery stays closed until an authorised SMS provider is configured.
 * The isolated test transport stores only a hash and is refused in production.
 * Arbitrary numeric values are never accepted.
 */

import { randomBytes } from "node:crypto";
import {
  compassOtpDigitLength,
  compassOtpMode,
  generateNumericOtp,
  hashOtp,
  isolatedOtpTestTransportEnabled,
  readCompassOtpConfig,
  verifyHashedOtp,
} from "@/lib/compass-otp/adapter";
import { CompassJourneyError } from "./compass-journey-errors";

type Proof = { mobile: string; exp: number };
type Challenge = {
  mobile: string;
  salt: string;
  hash: string;
  exp: number;
  attempts: number;
  resendAfter: number;
};

type OtpRuntime = {
  proofs: Map<string, Proof>;
  challenges: Map<string, Challenge>;
  isolatedCodes: Map<string, string>;
  clock: () => number;
};

const globalForOtp = globalThis as typeof globalThis & { __compassOtpRuntime?: OtpRuntime };

function otpRuntime(): OtpRuntime {
  if (!globalForOtp.__compassOtpRuntime) {
    globalForOtp.__compassOtpRuntime = {
      proofs: new Map<string, Proof>(),
      challenges: new Map<string, Challenge>(),
      isolatedCodes: new Map<string, string>(),
      clock: () => Date.now(),
    };
  }
  return globalForOtp.__compassOtpRuntime;
}

function clock(): number {
  return otpRuntime().clock();
}

function digits(mobile: string): string {
  return mobile.replace(/\D/g, "").slice(-10);
}

export function issueOtpVerificationProof(mobile: string): string {
  const token = randomBytes(24).toString("hex");
  otpRuntime().proofs.set(token, { mobile: digits(mobile), exp: clock() + 10 * 60 * 1000 });
  return token;
}

export function hasOtpVerificationProof(mobile: string, token: string | undefined): boolean {
  if (!token) return false;
  const row = otpRuntime().proofs.get(token);
  if (!row || row.exp < clock()) return false;
  return row.mobile === digits(mobile) && row.mobile.length === 10;
}

export function setIsolatedOtpClock(read: () => number): void {
  if (!isolatedOtpTestTransportEnabled()) {
    throw new Error("Isolated OTP test transport is not enabled.");
  }
  otpRuntime().clock = read;
}

export function readIsolatedOtpTestCode(mobile: string): string {
  if (!isolatedOtpTestTransportEnabled()) {
    throw new Error("Isolated OTP test transport is not enabled.");
  }
  const code = otpRuntime().isolatedCodes.get(digits(mobile));
  if (!code) throw new Error("No isolated OTP challenge for this mobile.");
  return code;
}

function issueIsolatedChallenge(mobile: string): { sent: true } {
  const normalized = digits(mobile);
  if (normalized.length !== 10) {
    throw new CompassJourneyError("INVALID_MOBILE", "A valid mobile number is required.", 400);
  }
  const config = readCompassOtpConfig();
  const now = clock();
  const existing = otpRuntime().challenges.get(normalized);
  if (existing && existing.resendAfter > now) {
    throw new CompassJourneyError(
      "OTP_RESEND_COOLDOWN",
      "Please wait before requesting another code.",
      429,
    );
  }
  const otp = generateNumericOtp();
  const salt = randomBytes(16).toString("hex");
  otpRuntime().challenges.set(normalized, {
    mobile: normalized,
    salt,
    hash: hashOtp(otp, salt),
    exp: now + config.ttlSeconds * 1000,
    attempts: 0,
    resendAfter: now + config.resendCooldownSeconds * 1000,
  });
  otpRuntime().isolatedCodes.set(normalized, otp);
  return { sent: true };
}

export function requestCompassCustomerOtp(mobile: string): { sent: true } {
  if (isolatedOtpTestTransportEnabled()) return issueIsolatedChallenge(mobile);
  throw new CompassJourneyError(
    "OTP_UNAVAILABLE",
    "We cannot verify your mobile number yet. Please try again later.",
    503,
  );
}

export function verifyCompassCustomerOtp(input: { mobile: string; otp: string }): {
  verified: boolean;
  otpVerificationToken?: string;
  verificationKind?: "simulated" | "provider";
} {
  const expected = compassOtpDigitLength();
  if (!new RegExp(`^\\d{${expected}}$`).test(input.otp)) return { verified: false };
  if (!isolatedOtpTestTransportEnabled()) return { verified: false };
  const normalized = digits(input.mobile);
  const challenge = otpRuntime().challenges.get(normalized);
  if (!challenge) return { verified: false };
  const config = readCompassOtpConfig();
  if (challenge.exp < clock() || challenge.attempts >= config.maxAttempts) {
    return { verified: false };
  }
  const matched = verifyHashedOtp({ otp: input.otp, salt: challenge.salt, hash: challenge.hash });
  if (!matched) {
    challenge.attempts += 1;
    return { verified: false };
  }
  otpRuntime().isolatedCodes.delete(normalized);
  otpRuntime().challenges.delete(normalized);
  return {
    verified: true,
    otpVerificationToken: issueOtpVerificationProof(normalized),
    verificationKind: compassOtpMode() === "staging_test" ? "simulated" : "provider",
  };
}
