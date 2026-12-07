/**
 * Local HTTP certification for the five unpublished governed journeys.
 * Isolated Prisma stand-in only. Refuses a non-loopback DATABASE_URL.
 * Does not publish journeys, migrate a database, or call production.
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

const databaseUrl = process.env.DATABASE_URL ?? "";
if (databaseUrl && !/127\.0\.0\.1|localhost/i.test(databaseUrl)) {
  console.error("Remote DATABASE_URL is present. Five-product HTTP certification stopped.");
  process.exit(2);
}
delete process.env.DATABASE_URL;
delete process.env.DIRECT_URL;

process.env.NODE_ENV = "test";
process.env.GOVERNED_LOCAL_JOURNEY_FIXTURES = "1";
process.env.COMPASS_E2E_ORG_SLUG = "five-product-local";
process.env.COMPASS_JOURNEY_SESSION_SECRET = randomBytes(32).toString("hex");
process.env.COMPASS_GATEWAY_API_KEY = randomBytes(24).toString("hex");
process.env.JWT_SECRET = randomBytes(32).toString("hex");
process.env.JWT_REFRESH_SECRET = randomBytes(32).toString("hex");
delete process.env.VERCEL;

function delegate(name) {
  return new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === "then") return undefined;
        return async () => {
          if (String(prop).startsWith("findMany")) return [];
          if (String(prop) === "count") return 0;
          if (String(prop).startsWith("find")) return null;
          return { id: `${name}-row` };
        };
      },
    },
  );
}

class IsolatedPrisma {
  constructor() {
    return new Proxy(
      {},
      {
        get(_target, prop) {
          if (prop === "$transaction") {
            return async (work) => (Array.isArray(work) ? Promise.all(work) : work(this));
          }
          if (prop === "$connect" || prop === "$disconnect" || prop === "$on") return async () => undefined;
          if (prop === "$queryRaw" || prop === "$executeRaw") return async () => [];
          if (typeof prop === "symbol") return undefined;
          if (prop === "organization") {
            return { findUnique: async () => ({ id: "org-local", slug: "five-product-local" }) };
          }
          return delegate(String(prop));
        },
      },
    );
  }
}

const { configureBatPrismaClient } = await import("../server/lib/prisma.ts");
configureBatPrismaClient(IsolatedPrisma);
const { configureProductJourneyStore } = await import("../src/lib/product-journey/store.ts");
configureProductJourneyStore("five-product-memory", {
  async read() {
    return null;
  },
  async compareAndSwap() {},
});

const { localUnpublishedJourneysEnabled } = await import(
  "../src/lib/governed-customer-questionnaire/personal-loan-project.ts"
);
const { workingCapitalTurnoverQuestionLabels, WORKING_CAPITAL_EXECUTIVE_MESSAGE } = await import(
  "../src/lib/governed-customer-questionnaire/working-capital-policy.ts"
);
const { NextRequest } = await import("next/server");
const { GET } = await import("../src/app/api/compass/journey/config/route.ts");
const { POST } = await import("../src/app/api/compass/journey/analyze/route.ts");
const { enterpriseOpportunityRepository } = await import(
  "../server/repositories/enterprise-opportunity/enterprise-opportunity.repository.ts"
);
const { issueCompassJourneyToken, compassContactRef } = await import(
  "../server/services/compass-customer-gateway/compass-session.service.ts"
);

function gateway(url, token) {
  return new NextRequest(url, {
    headers: {
      "x-compass-gateway-key": process.env.COMPASS_GATEWAY_API_KEY,
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
  });
}

async function configFor(productCode) {
  const response = await GET(
    gateway(`https://catalyst-one.rupeecatalyst.com/api/compass/journey/config?productCode=${productCode}`),
  );
  const body = await response.json();
  assert.equal(response.status, 200, `${productCode} ${response.status} ${JSON.stringify(body)}`);
  return body.data ?? body;
}

const labels = workingCapitalTurnoverQuestionLabels(new Date());
const products = await Promise.all([
  configFor("personal-loan"),
  configFor("loan-against-property"),
  configFor("business-loan"),
  configFor("education-loan"),
  configFor("working-capital"),
]);
const [personal, lap, business, education, workingCapital] = products;
assert.equal(personal.configVersion, "local-unpublished-personal-loan");
assert.equal(lap.configVersion, "local-unpublished-lap");
assert.equal(business.configVersion, "local-unpublished-unsecured-business-loan");
assert.equal(education.configVersion, "local-unpublished-education-loan");
assert.equal(workingCapital.configVersion, "local-unpublished-working-capital");
for (const dto of products) {
  assert.equal(dto.advantageEnabled, false);
  assert.equal(dto.dtoSource, "local_unpublished_journey");
}

const course = education.fields.find((field) => field.fieldId === "courseType");
assert.equal(course.label, "What type of course would you like to pursue?");
assert.deepEqual(
  course.options.map((option) => option.label),
  [
    "Undergraduate / Bachelor's Degree",
    "Postgraduate / Master's Degree",
    "MBA / Management Programme",
    "Doctorate / PhD",
    "Diploma / Certification",
    "Professional / Vocational Course",
    "Other Course",
  ],
);
const field = education.fields.find((item) => item.fieldId === "fieldOfStudy");
assert.equal(field.label, "What is your field of study?");
assert.equal(field.options.some((option) => option.label === "Other — Specify"), true);
assert.equal(field.options.some((option) => option.value === "other"), true);
const other = education.fields.find((item) => item.fieldId === "fieldOfStudyOther");
assert.equal(other.visibleWhen.fieldId, "fieldOfStudy");
assert.equal(other.visibleWhen.value, "other");
const study = education.fields.find((item) => item.fieldId === "studyLocation");
assert.equal(study.label, "Where would you like to pursue your education?");
assert.deepEqual(study.options.map((option) => option.label), ["India", "Overseas"]);
const collateral = education.fields.find((item) => item.fieldId === "collateralChoice");
assert.deepEqual(collateral.options.map((option) => option.label), [
  "Yes, I would like to offer a property as collateral.",
  "No, I would prefer an unsecured education loan.",
]);
assert.equal(education.fields.find((item) => item.fieldId === "fundingRequirement").min, 100000);
assert.equal(education.fields.find((item) => item.fieldId === "fundingRequirement").max, 30000000);
assert.equal(education.fields.some((item) => /funding intent|funding objective/i.test(item.label)), false);

const turnoverLabels = workingCapital.fields.filter((item) => String(item.fieldId).startsWith("turnover") || item.fieldId === "projectedTurnover").map((item) => item.label);
assert.ok(turnoverLabels.includes(labels.prior));
assert.ok(turnoverLabels.includes(labels.lastCompleted));
assert.ok(turnoverLabels.includes(labels.projected));
assert.equal(workingCapital.fields.find((item) => item.fieldId === "businessVintageYears").label, "How many years have you been in business?");
assert.equal(
  workingCapital.fields.find((item) => item.fieldId === "netProfitStatus").label,
  "What was your net profit in the last completed financial year?",
);
const choice = workingCapital.fields.find((item) => item.fieldId === "collateralChoice");
assert.equal(choice.label, "Would you like to offer any property as collateral for your working capital facility?");
assert.deepEqual(choice.options.map((option) => option.label), [
  "Yes, I can offer property.",
  "No, I require funding without property collateral.",
  "Open to both options.",
]);
const conduct = workingCapital.fields.find((item) => item.fieldId === "bankingConduct");
assert.equal(conduct.label, "How has your existing banking conduct been during the last 12 months?");
assert.equal(conduct.selection, "multiple");
assert.equal(conduct.options.find((option) => option.value === "all_regular").exclusive, true);
assert.equal(conduct.options.find((option) => option.value === "not_sure").exclusive, true);
assert.deepEqual(conduct.options.find((option) => option.value === "lc_devolvement").applicableFacilityTypes, ["letter_of_credit"]);
assert.equal(workingCapital.fields.some((item) => item.fieldId === "renewalMonth"), false);

process.env.GOVERNED_LOCAL_JOURNEY_FIXTURES = "0";
assert.equal(localUnpublishedJourneysEnabled(), false);
const closed = await GET(gateway("https://catalyst-one.rupeecatalyst.com/api/compass/journey/config?productCode=education-loan"));
const closedBody = await closed.json();
const closedDto = closedBody.data ?? closedBody;
assert.notEqual(closedDto.configVersion, "local-unpublished-education-loan");
const publishedRequired = await GET(
  gateway("https://catalyst-one.rupeecatalyst.com/api/compass/journey/config?productCode=education-loan&requirePublished=1"),
);
assert.equal(publishedRequired.status, 404);

process.env.NODE_ENV = "production";
delete process.env.GOVERNED_LOCAL_JOURNEY_FIXTURES;
assert.equal(localUnpublishedJourneysEnabled(), false);
process.env.NODE_ENV = "test";
process.env.GOVERNED_LOCAL_JOURNEY_FIXTURES = "1";
assert.equal(localUnpublishedJourneysEnabled(), true);

const contactId = "contact-edu";
let row = {
  id: "opp-edu",
  opportunityNumber: "OPP-EDU-1",
  organizationId: "org-local",
  productCode: "EDUCATION_LOAN",
  productLabel: "Education Loan",
  lifecycleStatus: "dialogue",
  createdAt: new Date("2026-12-07T00:00:00.000Z"),
  updatedAt: new Date("2026-12-07T00:00:00.000Z"),
  primaryContactId: contactId,
  primaryContactName: "Meera Iyer",
  requestedAmount: 1200000,
  snapshot: {
    compassAnswers: {
      mobile: "9876543210",
      displayName: "Meera Iyer",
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
    },
  },
};
enterpriseOpportunityRepository.findByNumber = async () => row;
enterpriseOpportunityRepository.requireOpportunity = async () => row;

function tokenFor(productCode, opportunityRef) {
  return issueCompassJourneyToken({
    journeyRef: "cjg_five",
    contactRef: compassContactRef(contactId),
    opportunityRef,
    productCode,
  });
}

const missing = await POST(new NextRequest("https://catalyst-one.rupeecatalyst.com/api/compass/journey/analyze", { method: "POST" }));
assert.equal(missing.status, 401);
const educationToken = tokenFor("education-loan", "OPP-EDU-1");
const educationAnalysis = await POST(gateway("https://catalyst-one.rupeecatalyst.com/api/compass/journey/analyze", educationToken));
const educationPayload = await educationAnalysis.json();
assert.equal(educationAnalysis.status, 200, JSON.stringify(educationPayload));
const educationResult = educationPayload.data ?? educationPayload;
assert.equal(educationResult.recommendations.cards.length, 0);
assert.equal(educationResult.recommendations.assistedOffer ?? null, null);
assert.equal(educationResult.recommendations.message, "Education Loan recommendations stay closed until the score-conversion contract is approved.");
assert.equal(JSON.stringify(educationResult).includes("matchPercentage"), false);

row = {
  ...row,
  id: "opp-wc",
  opportunityNumber: "OPP-WC-1",
  productCode: "WORKING_CAPITAL_SECURED",
  productLabel: "Working Capital",
  snapshot: {
    compassAnswers: {
      hasExistingFacilities: "no",
      businessVintageYears: "1",
      fundingPurpose: "stock",
      fundingRequirement: "5000000",
      netProfitStatus: "not_known",
      collateralChoice: "no",
      bankingConduct: "all_regular",
    },
  },
};
const workingToken = tokenFor("working-capital", "OPP-WC-1");
const workingAnalysis = await POST(gateway("https://catalyst-one.rupeecatalyst.com/api/compass/journey/analyze", workingToken));
const workingPayload = await workingAnalysis.json();
assert.equal(workingAnalysis.status, 200, JSON.stringify(workingPayload));
const workingResult = workingPayload.data ?? workingPayload;
assert.equal(workingResult.recommendations.cards.length, 0);
assert.equal(workingResult.recommendations.assistedOffer?.body, WORKING_CAPITAL_EXECUTIVE_MESSAGE);
assert.equal(JSON.stringify(workingResult).includes("matchPercentage"), false);

console.log("FIVE_PRODUCT_HTTP: PASS");
