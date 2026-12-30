/**
 * OTP application-logic certification on the isolated in-process transport.
 * No SMS is sent. Production delivery and the provider flag stay closed.
 * The one-time code is not printed.
 */
import assert from "node:assert/strict";

async function main() {
delete process.env.COMPASS_OTP_ENABLED;
delete process.env.COMPASS_OTP_TEST_TRANSPORT;
process.env.NODE_ENV = "test";

const otp = await import("../server/services/compass-customer-gateway/compass-otp.service.ts");
assert.throws(() => otp.requestCompassCustomerOtp("9000000001"));
assert.equal(otp.verifyCompassCustomerOtp({ mobile: "9000000001", otp: "0000" }).verified, false);
assert.throws(() => otp.readIsolatedOtpTestCode("9000000001"));

process.env.COMPASS_OTP_TEST_TRANSPORT = "isolated";
const adapter = await import("../src/lib/compass-otp/adapter.ts");
assert.equal(adapter.readCompassOtpConfig().deliveryEnabled, false);
assert.equal(adapter.isolatedOtpTestTransportEnabled(), true);
assert.equal(adapter.compassOtpChallengeAvailable(), true);
let now = 1_700_000_000_000;
otp.setIsolatedOtpClock(() => now);

const mobileA = "9000000001";
const mobileB = "9000000002";

assert.equal(otp.verifyCompassCustomerOtp({ mobile: mobileA, otp: "0000" }).verified, false);
assert.equal(otp.verifyCompassCustomerOtp({ mobile: mobileA, otp: "1234" }).verified, false);
assert.equal(otp.verifyCompassCustomerOtp({ mobile: mobileA, otp: "123456" }).verified, false);
assert.equal(adapter.compassOtpMode(), "staging_test");
assert.equal(adapter.compassOtpDigitLength(), 4);

otp.requestCompassCustomerOtp(mobileA);
const codeA = otp.readIsolatedOtpTestCode(mobileA);
assert.equal(/^\d{4}$/.test(codeA), true);
assert.throws(() => otp.requestCompassCustomerOtp(mobileA));
assert.equal(otp.verifyCompassCustomerOtp({ mobile: mobileB, otp: codeA }).verified, false);
assert.equal(otp.verifyCompassCustomerOtp({ mobile: mobileA, otp: "0000" }).verified, false);
const accepted = otp.verifyCompassCustomerOtp({ mobile: mobileA, otp: codeA });
assert.equal(accepted.verified, true);
assert.equal(otp.hasOtpVerificationProof(mobileA, accepted.otpVerificationToken), true);
assert.equal(otp.hasOtpVerificationProof(mobileB, accepted.otpVerificationToken), false);
assert.equal(otp.verifyCompassCustomerOtp({ mobile: mobileA, otp: codeA }).verified, false);

now += 61_000;
otp.requestCompassCustomerOtp(mobileA);
const expiring = otp.readIsolatedOtpTestCode(mobileA);
now += 301_000;
assert.equal(otp.verifyCompassCustomerOtp({ mobile: mobileA, otp: expiring }).verified, false);
assert.equal(otp.hasOtpVerificationProof(mobileA, "expired-token"), false);

now += 1_000;
otp.requestCompassCustomerOtp(mobileB);
const replaced = otp.readIsolatedOtpTestCode(mobileB);
now += 61_000;
otp.requestCompassCustomerOtp(mobileB);
const resent = otp.readIsolatedOtpTestCode(mobileB);
assert.notEqual(replaced, resent);
assert.equal(otp.verifyCompassCustomerOtp({ mobile: mobileB, otp: replaced }).verified, false);
const resentProof = otp.verifyCompassCustomerOtp({ mobile: mobileB, otp: resent });
assert.equal(resentProof.verified, true);
assert.equal(otp.hasOtpVerificationProof(mobileA, resentProof.otpVerificationToken), false);

now += 61_000;
otp.requestCompassCustomerOtp(mobileA);
const locked = otp.readIsolatedOtpTestCode(mobileA);
for (let attempt = 0; attempt < 5; attempt += 1) {
  assert.equal(otp.verifyCompassCustomerOtp({ mobile: mobileA, otp: "1111" }).verified, false);
}
assert.equal(otp.verifyCompassCustomerOtp({ mobile: mobileA, otp: locked }).verified, false);

process.env.NODE_ENV = "production";
delete process.env.NEXT_PUBLIC_CATALYST_DEPLOYMENT_ENV;
delete process.env.NEXT_PUBLIC_APP_URL;
assert.equal(adapter.isolatedOtpTestTransportEnabled(), false);
assert.equal(adapter.compassOtpChallengeAvailable(), false);
try {
  otp.requestCompassCustomerOtp(mobileB);
  assert.fail("production OTP request must stay closed");
} catch (error) {
  assert.equal(error instanceof Error && "code" in error ? error.code : "", "OTP_UNAVAILABLE");
}
assert.throws(() => otp.readIsolatedOtpTestCode(mobileB));
process.env.NEXT_PUBLIC_CATALYST_DEPLOYMENT_ENV = "Preview";
process.env.NEXT_PUBLIC_APP_URL = "https://iconic-blue-guanaco-61.hostingersite.com";
assert.equal(adapter.readCompassOtpConfig().deliveryEnabled, false);
assert.equal(adapter.isolatedOtpTestTransportEnabled(), true);
assert.equal(adapter.compassOtpChallengeAvailable(), true);
process.env.NEXT_PUBLIC_CATALYST_DEPLOYMENT_ENV = "production";
assert.equal(adapter.isolatedOtpTestTransportEnabled(), false);
delete process.env.NEXT_PUBLIC_APP_URL;
delete process.env.NEXT_PUBLIC_CATALYST_DEPLOYMENT_ENV;
process.env.NODE_ENV = "test";
process.env.COMPASS_OTP_ENABLED = "true";
assert.throws(() => otp.requestCompassCustomerOtp(mobileB));
delete process.env.COMPASS_OTP_ENABLED;
delete process.env.COMPASS_OTP_TEST_TRANSPORT;
assert.throws(() => otp.requestCompassCustomerOtp(mobileB));

console.log("COMPASS_OTP_ISOLATED_TRANSPORT: PASS");
}

main();
