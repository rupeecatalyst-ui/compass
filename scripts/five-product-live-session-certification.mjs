/**
 * Live HTTP session certification against a local Catalyst One server.
 * Refuses any non-loopback base URL. Synthetic customers only.
 * Does not publish journeys or call production.
 */
import assert from "node:assert/strict";

const base = (process.env.CATALYST_CERT_URL || "http://127.0.0.1:3100").replace(/\/$/, "");
const key = process.env.COMPASS_GATEWAY_API_KEY || "";
let host = "";
try {
  host = new URL(base).hostname;
} catch {
  console.error("CATALYST_CERT_URL is not a URL.");
  process.exit(2);
}
if (host !== "127.0.0.1" && host !== "localhost") {
  console.error("Live session certification refuses a non-loopback server.");
  process.exit(2);
}
if (!key) {
  console.error("COMPASS_GATEWAY_API_KEY is required for the local server.");
  process.exit(2);
}

const EDUCATION_CLOSED =
  "Education Loan recommendations stay closed until the score-conversion contract is approved.";
const WC_EXECUTIVE =
  "Based on your current business profile, our executive shall get in touch with you to explore other suitable funding products and opportunities.";
const WC_CLOSED =
  "Working Capital recommendations stay closed until the bureau assessment and score-conversion contracts are approved.";

function headers(token) {
  const result = {
    "content-type": "application/json",
    "x-compass-gateway-key": key,
  };
  if (token) result.authorization = `Bearer ${token}`;
  return result;
}

async function call(method, path, { token, body, form } = {}) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: form
      ? { "x-compass-gateway-key": key, ...(token ? { authorization: `Bearer ${token}` } : {}) }
      : headers(token),
    body: form || (body == null ? undefined : JSON.stringify(body)),
  });
  const payload = await response.json().catch(() => null);
  return { status: response.status, payload };
}

function dataOf(result, label) {
  if (!result.payload?.success) {
    throw new Error(`${label} ${result.status} ${result.payload?.error?.code || ""} ${result.payload?.error?.message || ""}`);
  }
  return result.payload.data;
}

async function start(productCode, mobile, displayName) {
  const result = await call("POST", "/api/compass/journey/start", {
    body: { productCode, mobile, displayName },
  });
  const data = dataOf(result, `start ${productCode}`);
  assert.equal(result.status, 201);
  assert.equal(data.otpRequired, false);
  assert.ok(data.journeySessionToken);
  assert.ok(data.opportunityRef);
  return data;
}

async function save(token, answers) {
  const result = await call("PATCH", "/api/compass/journey/answers", {
    token,
    body: { answers },
  });
  dataOf(result, "answers");
  assert.equal(result.status, 200);
}

async function analyze(token) {
  const result = await call("POST", "/api/compass/journey/analyze", { token, body: {} });
  return { status: result.status, data: result.payload?.success ? result.payload.data : null, error: result.payload?.error };
}

const withoutIdentity = (answers) => {
  const next = { ...answers };
  delete next.mobile;
  delete next.displayName;
  return next;
};

const personal = withoutIdentity({
  ageYears: "35",
  organisationType: "private_limited",
  totalWorkExperienceYears: "7",
  currentOrganisationExperienceYears: "3",
  netMonthlySalary: "100000",
  residenceCity: "Mumbai",
  residenceAccommodation: "rented",
  fundingRequirement: "500000",
  existingMonthlyEmi: "10000",
  cibilBand: "band_750_plus",
  repaymentHistory: "all_on_time",
});

const lap = withoutIdentity({
  businessConstitution: "proprietorship",
  natureOfBusiness: "manufacturing",
  businessVintageYears: "8",
  annualTurnover: "12000000",
  propertyType: "residential",
  propertyOccupancy: "self_occupied",
  propertyCity: "Mumbai",
  propertyMarketValue: "20000000",
  existingMortgage: "no",
  freshFunding: "8000000",
  cibilBand: "band_750_plus",
  repaymentHistory: "all_on_time",
});

const business = withoutIdentity({
  businessConstitution: "proprietorship",
  natureOfBusiness: "manufacturing",
  businessVintageYears: "8",
  annualTurnover: "12000000",
  businessCity: "Mumbai",
  hasExistingBusinessLoans: "yes",
  existingBusinessLoans: JSON.stringify([
    { id: "a", lenderId: "axis-bank", originalAmount: "1000000" },
    { id: "b", lenderId: "hdfc-bank", originalAmount: "2500000" },
  ]),
  fundingRequirement: "5000000",
  cibilBand: "band_750_plus",
  repaymentHistory: "all_on_time",
});

const education = withoutIdentity({
  ageYears: "24",
  residenceCity: "Mumbai",
  residenceAccommodation: "rented",
  employmentType: "salaried",
  organisationType: "private_limited",
  totalWorkExperienceYears: "3",
  currentOrganisationExperienceYears: "2",
  netMonthlySalary: "80000",
  studyLocation: "india",
  courseType: "undergraduate",
  fieldOfStudy: "engineering",
  fundingRequirement: "1200000",
  collateralChoice: "no",
  existingMonthlyEmi: "0",
  cibilBand: "band_750_plus",
  repaymentHistory: "all_on_time",
  mobile: "1111111111",
  displayName: "Forged Customer",
});
delete education.mobile;
delete education.displayName;

const workingContinue = withoutIdentity({
  businessConstitution: "proprietorship",
  natureOfBusiness: "manufacturing",
  businessCity: "Mumbai",
  hasExistingFacilities: "no",
  fundingPurpose: "stock,machinery",
  businessVintageYears: "8",
  turnoverTwoYearsPrior: "10000000",
  turnoverLastCompletedYear: "12000000",
  projectedTurnover: "15000000",
  netProfitStatus: "not_known",
  fundingRequirement: "5000000",
  collateralChoice: "either",
  collateralProperties: JSON.stringify([
    { id: "p1", propertyType: "residential", propertyCity: "Mumbai", propertyMarketValue: "8000000" },
  ]),
  bankingConduct: "all_regular",
});

const report = [];

for (const productCode of ["personal-loan", "loan-against-property", "business-loan", "education-loan", "working-capital", "home-loan", "home-loan-balance-transfer"]) {
  const config = await call("GET", `/api/compass/journey/config?productCode=${productCode}`);
  const data = dataOf(config, `config ${productCode}`);
  report.push({
    productCode,
    advantageEnabled: data.advantageEnabled,
    fieldCount: Array.isArray(data.fields) ? data.fields.length : null,
    source: data.dtoSource || data.sourceReference || null,
  });
  if (["personal-loan", "loan-against-property", "business-loan", "education-loan", "working-capital"].includes(productCode)) {
    assert.equal(data.advantageEnabled, false);
  }
}

const pl = await start("personal-loan", "9810000031", "Asha Rao");
await save(pl.journeySessionToken, personal);
const plAnalysis = await analyze(pl.journeySessionToken);
assert.equal(plAnalysis.status, 200, JSON.stringify(plAnalysis.error));
assert.ok((plAnalysis.data.recommendations.cards || []).length > 0);

const lapSession = await start("loan-against-property", "9810000032", "Ravi Shah");
await save(lapSession.journeySessionToken, lap);
const lapAnalysis = await analyze(lapSession.journeySessionToken);
assert.equal(lapAnalysis.status, 200, JSON.stringify(lapAnalysis.error));
assert.ok((lapAnalysis.data.recommendations.cards || []).length > 0);

const ubl = await start("business-loan", "9810000033", "Ravi Shah");
await save(ubl.journeySessionToken, business);
const ublAnalysis = await analyze(ubl.journeySessionToken);
assert.equal(ublAnalysis.status, 200, JSON.stringify(ublAnalysis.error));
assert.ok((ublAnalysis.data.recommendations.cards || []).length > 0);

const edu = await start("education-loan", "9810000034", "Meera Iyer");
await save(edu.journeySessionToken, { ...education, mobile: "1111111111", displayName: "Forged Customer" });
const eduAnalysis = await analyze(edu.journeySessionToken);
assert.equal(eduAnalysis.status, 200, JSON.stringify(eduAnalysis.error));
assert.equal(eduAnalysis.data.recommendations.message, EDUCATION_CLOSED);
assert.equal((eduAnalysis.data.recommendations.cards || []).length, 0);

const other = await start("education-loan", "9810000035", "Arun Shah");
const resumeEdu = dataOf(await call("GET", "/api/compass/journey/resume", { token: edu.journeySessionToken }), "resume edu");
const resumeOther = dataOf(await call("GET", "/api/compass/journey/resume", { token: other.journeySessionToken }), "resume other");
assert.equal(resumeEdu.displayName, "Meera Iyer");
assert.equal(resumeOther.displayName, "Arun Shah");
assert.notEqual(resumeEdu.opportunityRef, resumeOther.opportunityRef);
const crossed = await call("GET", "/api/compass/journey/resume", { token: `${edu.journeySessionToken.slice(0, -1)}x` });
assert.equal(crossed.status, 401);

const consent = { consentAccepted: true, lenderShareAccepted: true, declarationsAccepted: true };
const submitted = dataOf(await call("POST", "/api/compass/journey/submit", { token: edu.journeySessionToken, body: consent }), "submit");
assert.equal(submitted.submitted, true);
assert.equal(submitted.reference, edu.opportunityRef);
const again = dataOf(await call("POST", "/api/compass/journey/submit", { token: edu.journeySessionToken, body: consent }), "resubmit");
assert.equal(again.submitted, true);
assert.equal(again.reference, edu.opportunityRef);
const duplicate = await call("POST", "/api/compass/journey/start", {
  body: { productCode: "education-loan", mobile: "9810000034", displayName: "Meera Iyer" },
});
assert.equal(duplicate.status, 409);
assert.equal(duplicate.payload?.error?.code, "ACTIVE_APPLICATION_EXISTS");

const lod = dataOf(await call("GET", "/api/compass/journey/lod", { token: edu.journeySessionToken }), "lod");
assert.equal(typeof lod.mandatoryPending === "number" || Array.isArray(lod.items) || lod.dtoSource != null, true);

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const form = new FormData();
form.append("file", new Blob([png], { type: "image/png" }), "note.png");
const uploaded = await call("POST", "/api/compass/journey/documents", { token: edu.journeySessionToken, form });
assert.equal(uploaded.status, 201, JSON.stringify(uploaded.payload?.error));
assert.ok(uploaded.payload.data.uploadedCount >= 1);

const wcStop = await start("working-capital", "9810000036", "Kiran Desai");
await save(wcStop.journeySessionToken, { businessVintageYears: "1" });
const wcStopAnalysis = await analyze(wcStop.journeySessionToken);
assert.equal(wcStopAnalysis.status, 200, JSON.stringify(wcStopAnalysis.error));
assert.equal(wcStopAnalysis.data.recommendations.message, WC_EXECUTIVE);
assert.equal(wcStopAnalysis.data.recommendations.assistedOffer?.body, WC_EXECUTIVE);
assert.equal((wcStopAnalysis.data.recommendations.cards || []).length, 0);

const wcGo = await start("working-capital", "9810000037", "Kiran Desai");
await save(wcGo.journeySessionToken, workingContinue);
const wcGoAnalysis = await analyze(wcGo.journeySessionToken);
assert.equal(wcGoAnalysis.status, 200, JSON.stringify(wcGoAnalysis.error));
assert.equal(wcGoAnalysis.data.recommendations.message, WC_CLOSED);
assert.equal((wcGoAnalysis.data.recommendations.cards || []).length, 0);

const otp = await call("POST", "/api/compass/journey/otp", { body: { mobile: "9810000038" } });
assert.equal(otp.status, 503);
assert.equal(otp.payload?.error?.code, "OTP_UNAVAILABLE");
const otpVerify = await call("POST", "/api/compass/journey/otp", {
  body: { action: "verify", mobile: "9810000038", otp: "000000" },
});
assert.equal(otpVerify.payload?.data?.verified, false);

console.log(`FIVE_PRODUCT_LIVE_SESSION: PASS ${JSON.stringify(report)}`);
