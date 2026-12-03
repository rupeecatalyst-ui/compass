/**
 * Prints only COMPASS analysis structure. No tokens, mobiles, or customer names.
 */
import { readFileSync } from "node:fs";

const secret = JSON.parse(readFileSync("C:/Users/abhir/AppData/Local/c1-phase5-compass.json", "utf8"));
const base = "http://127.0.0.1:3018";
const key = secret.gatewayKey;

async function call(path, init = {}) {
  const headers = new Headers(init.headers || {});
  headers.set("x-compass-gateway-key", key);
  const res = await fetch(`${base}${path}`, { ...init, headers });
  const body = await res.json().catch(() => null);
  return { status: res.status, body };
}

const mobile = `9${String(Date.now()).slice(-9)}`;
const start = await call("/api/compass/journey/start", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    productCode: "home-loan",
    mobile,
    city: "Mumbai",
    consentAccepted: true,
  }),
});
const token = start.body?.data?.journeySessionToken;
const patch = await call("/api/compass/journey/answers", {
  method: "PATCH",
  headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
  body: JSON.stringify({
    answers: {
      loanAmount: 5000000,
      propertyValue: 8000000,
      propertyType: "ready",
      incomeType: "salaried",
      monthlyIncome: 150000,
      existingEmi: 0,
      city: "Mumbai",
      otpVerified: true,
    },
  }),
});
const analyze = await call("/api/compass/journey/analyze", {
  method: "POST",
  headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
  body: JSON.stringify({}),
});
const data = analyze.body?.data ?? {};
const advantage = data.advantage;
const config = await call("/api/compass/journey/config?productCode=home-loan");
const fields = Array.isArray(config.body?.data?.fields) ? config.body.data.fields : [];
const required = fields
  .filter((field) => field.mandatoryForRecommendation || field.required)
  .map((field) => ({
    fieldId: field.fieldId,
    fieldType: field.fieldType,
    options: Array.isArray(field.options) ? field.options.map((option) => option.value) : [],
  }));
console.log(JSON.stringify({
  config: config.status,
  otpEnabled: config.body?.data?.otpEnabled ?? null,
  otpVerification: config.body?.data?.otpVerification ?? null,
  required,
}));
console.log(JSON.stringify({
  start: start.status,
  patch: patch.status,
  analyze: analyze.status,
  recommendationStatus: data.recommendations?.status ?? null,
  advantagePresent: advantage != null,
  advantageStatus: advantage?.status ?? null,
  advantageKeys: advantage && typeof advantage === "object" ? Object.keys(advantage) : [],
  missingPublicFieldKeys: data.missingPublicFieldKeys ?? [],
  dtoSource: data.dtoSource ?? null,
}));

const complete = await call("/api/compass/journey/answers", {
  method: "PATCH",
  headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
  body: JSON.stringify({
    answers: {
      employmentTypeCode: "salaried",
      monthlyIncomeLabel: "150000",
      requestedAmountLabel: "5000000",
      propertyValueLabel: "8000000",
      "assessment:incomeAndObligations.existingMonthlyObligations": "0",
      approxCibilScore: "750_799",
      propertyCategory: "residential",
    },
  }),
});
const ready = await call("/api/compass/journey/analyze", {
  method: "POST",
  headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
  body: JSON.stringify({}),
});
const readyData = ready.body?.data ?? {};
const readyAdvantage = readyData.advantage;
console.log(JSON.stringify({
  complete: complete.status,
  analyze: ready.status,
  recommendationStatus: readyData.recommendations?.status ?? null,
  cardCount: Array.isArray(readyData.recommendations?.cards) ? readyData.recommendations.cards.length : 0,
  advantagePresent: readyAdvantage != null,
  advantageStatus: readyAdvantage?.status ?? null,
  eligible: readyAdvantage?.eligible ?? null,
  amount: readyAdvantage?.amount ?? null,
  unavailableReason: readyAdvantage?.unavailableReason ?? null,
  dtoSource: readyAdvantage?.dtoSource ?? null,
  missingPublicFieldKeys: readyData.missingPublicFieldKeys ?? [],
}));
const lod = await call("/api/compass/journey/lod", {
  headers: { authorization: `Bearer ${token}` },
});
console.log(JSON.stringify({
  lod: lod.status,
  itemCount: Array.isArray(lod.body?.data?.items) ? lod.body.data.items.length : 0,
  completionPercent: lod.body?.data?.completionPercent ?? null,
}));
