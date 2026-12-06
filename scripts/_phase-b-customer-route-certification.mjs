/**
 * Local Phase B customer-path certification.
 * Uses an in-memory Prisma stand-in. Refuses to run when DATABASE_URL is remote.
 */
import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";

const databaseUrl = process.env.DATABASE_URL ?? "";
if (databaseUrl && !/127\.0\.0\.1|localhost/i.test(databaseUrl)) {
  console.error("Remote DATABASE_URL is present. Phase B certification stopped before any database call.");
  process.exit(2);
}

process.env.NODE_ENV = "test";
process.env.CATALYST_BAT_ISOLATED_PRISMA = "1";
process.env.COMPASS_E2E_ORG_SLUG = "phase-b-local";
process.env.COMPASS_JOURNEY_SESSION_SECRET = randomBytes(32).toString("hex");
process.env.COMPASS_GATEWAY_API_KEY = randomBytes(24).toString("hex");
process.env.JWT_SECRET = randomBytes(32).toString("hex");
process.env.JWT_REFRESH_SECRET = randomBytes(32).toString("hex");
delete process.env.VERCEL;

const calls = [];
let programmeInventory = null;
const assessments = new Map();
const advantageSnapshots = new Map();
let opportunityWrites = 0;

function record(model, method, args) {
  calls.push({ model, method, args });
}

function delegate(name, impl) {
  return new Proxy(impl, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (prop === "then") return undefined;
      return async (args) => {
        record(name, String(prop), args);
        if (String(prop).startsWith("findMany")) return [];
        if (String(prop) === "count") return 0;
        if (String(prop).startsWith("find")) return null;
        return { id: "memory-row", count: 0 };
      };
    },
  });
}

const programmeRow = {
  id: "programme-1",
  lenderId: "lender-1",
  code: "HLBT-30",
  label: "Thirty lakh cap",
  versionNumber: 1,
  isDeleted: false,
  enabled: true,
  isLivePublished: true,
  publicationState: "published",
  completenessState: "complete",
  approvalStatus: "approved",
  lifecycleStatus: "active",
  status: "active",
  effectiveFrom: new Date("2026-01-01T00:00:00.000Z"),
  effectiveUntil: null,
  maxTenureMonths: 240,
  maxAge: 65,
  maxLtvPercent: 90,
  maxLtvExact: null,
  maxFoirPercent: 70,
  maxFoirExact: null,
  minRoiExact: null,
  roiPercent: null,
  minRoiPercent: 8.5,
  maxRoiPercent: 9.5,
  maxLoanAmountExact: "3000000",
  maxFundingAmount: 3000000,
  productCode: "HOME_LOAN_BT",
  policyAssessmentJson: {},
  lender: { displayName: "Example Lender", label: "Example Lender", code: "EX" },
};

const scheduleRow = {
  id: "sched-1",
  organizationId: "org-local",
  productCode: "HOME_LOAN_BT",
  versionNumber: 1,
  status: "published",
  advantageActive: true,
  effectiveFrom: new Date("2026-01-01T00:00:00.000Z"),
  effectiveTo: null,
  changeReason: "local certification",
  ranges: [
    {
      id: "range-1",
      rangeFromRupees: "0",
      rangeToRupees: "20000000",
      noUpperLimit: false,
      percentageRate: "0.003",
      customerDescription: null,
      internalNote: null,
      active: true,
      displayOrder: 1,
      fixedBenefits: [],
    },
  ],
};

const models = {
  organization: delegate("organization", {
    async findUnique() {
      return { id: "org-local", slug: "phase-b-local" };
    },
  }),
  enterpriseLenderProgram: delegate("enterpriseLenderProgram", {
    async findMany(args) {
      record("enterpriseLenderProgram", "findMany", args);
      const wanted = args?.where?.lifecycleStatus;
      const rows = programmeInventory ?? [programmeRow];
      return rows.filter((item) => !wanted || item.lifecycleStatus === wanted);
    },
  }),
  hlRecommendationLenderCategoryAssignment: delegate("hlRecommendationLenderCategoryAssignment", {
    async findMany() {
      return [{ lenderId: "lender-1", category: "A" }];
    },
  }),
  hlRecommendationOverride: delegate("hlRecommendationOverride", {
    async findMany() {
      return [];
    },
  }),
  hlCibilCategoryRule: delegate("hlCibilCategoryRule", {
    async findFirst() {
      return null;
    },
  }),
  productJourneyDefinition: delegate("productJourneyDefinition", {
    async findMany() {
      return [];
    },
  }),
  compassHomeLoanAssessment: delegate("compassHomeLoanAssessment", {
    async findUnique(args) {
      return assessments.get(args.where.opportunityId) ?? null;
    },
    async upsert(args) {
      record("compassHomeLoanAssessment", "upsert", args);
      const key = args.where.opportunityId;
      const existing = assessments.get(key);
      const next = existing ? { ...existing, ...args.update, id: existing.id } : { id: "assessment-1", ...args.create };
      assessments.set(key, next);
      return next;
    },
  }),
  compassAdvantageSnapshot: delegate("compassAdvantageSnapshot", {
    async findUnique(args) {
      return advantageSnapshots.get(args.where.opportunityId) ?? null;
    },
    async create(args) {
      record("compassAdvantageSnapshot", "create", args);
      const row = { id: "advantage-1", ...args.data };
      advantageSnapshots.set(args.data.opportunityId, row);
      return row;
    },
    async update(args) {
      record("compassAdvantageSnapshot", "update", args);
      const current = advantageSnapshots.get(args.where.opportunityId) ?? { id: "advantage-1" };
      const next = { ...current, ...args.data };
      advantageSnapshots.set(args.where.opportunityId, next);
      return next;
    },
  }),
  compassAdvantageSchedule: delegate("compassAdvantageSchedule", {
    async findFirst(args) {
      return args?.where?.id === "sched-1" ? scheduleRow : null;
    },
    async findMany() {
      return [scheduleRow];
    },
  }),
  compassAdvantageAudit: delegate("compassAdvantageAudit", {
    async create() {
      return { id: "audit-1" };
    },
  }),
  enterpriseOpportunity: delegate("enterpriseOpportunity", {
    async findUnique(args) {
      return {
        id: args.where.id,
        lendingExtension: {},
        advantageCommittedAmount: null,
        advantageCommitmentVersion: 0,
      };
    },
    async findFirst(args) {
      return {
        id: args.where.id,
        advantageCommittedAmount: null,
        advantageCommitmentVersion: 0,
      };
    },
    async update() {
      opportunityWrites += 1;
      return { id: "opp-1" };
    },
  }),
};

class IsolatedPrisma {
  constructor() {
    const client = new Proxy(
      {},
      {
        get(_target, prop) {
          if (prop === "$transaction") {
            return async (work) => (Array.isArray(work) ? Promise.all(work) : work(client));
          }
          if (prop === "$queryRaw" || prop === "$executeRaw") {
            return async () => [{ id: "opp-1" }];
          }
          if (prop === "$connect" || prop === "$disconnect" || prop === "$on") return async () => undefined;
          if (typeof prop === "symbol") return undefined;
          const model = models[prop];
          if (!model) return delegate(String(prop), {});
          return model;
        },
      },
    );
    return client;
  }
}

const { configureBatPrismaClient } = await import("../server/lib/prisma.ts");
configureBatPrismaClient(IsolatedPrisma);

const { configureProductJourneyStore } = await import("../src/lib/product-journey/store.ts");
const books = new Map();
configureProductJourneyStore("phase-b-memory", {
  async read(_organizationId, productCode) {
    return books.get(productCode) ?? null;
  },
  async compareAndSwap(_organizationId, productCode, _expected, next) {
    books.set(productCode, next);
  },
});

function publishedBook(productCode, version) {
  return {
    organizationId: "org-local",
    productCode,
    bookRevision: 1,
    draft: null,
    effectiveVersion: version,
    publiclyEnabled: true,
    audits: [],
    versions: [
      {
        productCode,
        productLabel: productCode === "HOME_LOAN" ? "Home Loan" : "Home Loan Balance Transfer",
        journeyVersion: version,
        lifecycle: "published",
        publishedAt: "2026-01-01T00:00:00.000Z",
        effectiveFrom: "2026-01-01T00:00:00.000Z",
        publiclyEnabled: true,
        advantageEnabled: true,
        recommendationBinding: "governed_chanakya",
        consentVersion: "compass-consent-v1",
        lodSource: "opportunity_lod",
        documentCollection: "opportunity_documents",
        confirmation: { title: "Received", body: "Received" },
        mobileCapture: "required",
        otpVerification: "off",
        stages: [
          { stageId: "welcome", kind: "system", label: "Welcome", sequence: 1 },
          { stageId: "mobile", kind: "identity", label: "Mobile", sequence: 2 },
          { stageId: "recommendation", kind: "recommendation", label: "Recommendation", sequence: 3 },
        ],
        fields: [
          {
            fieldId: "existingMonthlyObligations",
            stageId: "recommendation",
            label: "Other monthly EMIs",
            fieldType: "currency",
            required: true,
            sequence: 1,
            purpose: "recommendation",
          },
          {
            fieldId: "assessment:borrower.ageYears",
            stageId: "recommendation",
            label: "Age",
            fieldType: "number",
            required: false,
            sequence: 2,
            purpose: "recommendation",
          },
        ],
      },
    ],
  };
}

books.set("home_loan_bt", publishedBook("HOME_LOAN_BT", 1));
books.set("home_loan", publishedBook("HOME_LOAN", 2));

const { evaluateAndPersistCompassHomeLoanAssessment } = await import(
  "../server/services/compass-customer-gateway/compass-hl-bt-assessment.service.ts"
);
const { compassJourneyService } = await import(
  "../server/services/compass-customer-gateway/compass-journey.service.ts"
);
const { enterpriseOpportunityRepository } = await import(
  "../server/repositories/enterprise-opportunity/enterprise-opportunity.repository.ts"
);
const { ecmContactRepository } = await import("../server/repositories/ecm/contact.repository.ts");
const {
  issueCompassJourneyToken,
  verifyCompassJourneyToken,
  sessionOwnsContact,
  compassContactRef,
} = await import("../server/services/compass-customer-gateway/compass-session.service.ts");
const { selectReusableDraft } = await import("../src/lib/compass-customer-gateway/draft-reuse.ts");
const { CompassJourneyError } = await import(
  "../server/services/compass-customer-gateway/compass-journey-errors.ts"
);

const answers = {
  employmentTypeCode: "salaried",
  monthlyIncomeLabel: "200000",
  existingMonthlyObligations: "0",
  outstandingLoanAmountLabel: "5000000",
  propertyValueLabel: "10000000",
  propertyCity: "city-master-pune",
  ageYears: "35",
  residency: "resident",
  approxCibilScore: "750",
};

const snapshot = {
  compassJourneyVersion: 1,
  compassProductCode: "HOME_LOAN_BT",
  compassAnswers: answers,
  compassAdvantagePin: {
    scheduleId: "sched-1",
    versionNumber: 1,
    productCode: "HOME_LOAN_BT",
    caseReceivedAt: "2026-01-01T00:00:00.000Z",
    pinnedAt: "2026-01-01T00:00:00.000Z",
    noScheduleAtCreate: false,
  },
};

const firstAssessment = await evaluateAndPersistCompassHomeLoanAssessment({
  organizationId: "org-local",
  opportunityId: "opp-1",
  productCode: "home-loan-balance-transfer",
  snapshot,
  journeySessionRef: "opp-1",
});
const inventory = calls.find((call) => call.model === "enterpriseLenderProgram" && call.method === "findMany");
assert.equal(inventory.args.where.lifecycleStatus, "active");
assert.equal(inventory.args.where.enabled, true);
assert.equal(inventory.args.where.isDeleted, false);
assert.equal(firstAssessment.result.outcome, "lender_offers");
assert.equal(firstAssessment.result.cards[0].tentativeOfferRupees, 3000000);

snapshot.compassAnswers = { ...answers, monthlyIncomeLabel: "210000" };
const secondAssessment = await evaluateAndPersistCompassHomeLoanAssessment({
  organizationId: "org-local",
  opportunityId: "opp-1",
  productCode: "home-loan-balance-transfer",
  snapshot,
  journeySessionRef: "opp-1",
});
assert.equal(assessments.size, 1);
assert.equal(secondAssessment.assessment.id, firstAssessment.assessment.id);
const stored = assessments.get("opp-1");
assert.equal(stored.normalisedAnswersJson.originalDeclared.monthlyIncomeLabel, "200000");
assert.equal(stored.normalisedAnswersJson.customer.monthlyIncomeRupees, 210000);

programmeInventory = [];
const assisted = await evaluateAndPersistCompassHomeLoanAssessment({
  organizationId: "org-local",
  opportunityId: "opp-assisted",
  productCode: "home-loan-balance-transfer",
  snapshot: {
    compassAnswers: {
      employmentTypeCode: "self-employed-business",
      annualTurnoverLabel: "6000000",
      outstandingLoanAmountLabel: "5000000",
      existingMonthlyObligations: "0",
    },
  },
  journeySessionRef: "opp-assisted",
});
programmeInventory = [programmeRow];
programmeRow.lifecycleStatus = "inactive";
const hidden = await evaluateAndPersistCompassHomeLoanAssessment({
  organizationId: "org-local",
  opportunityId: "opp-hidden",
  productCode: "home-loan-balance-transfer",
  snapshot,
  journeySessionRef: "opp-hidden",
});
programmeRow.lifecycleStatus = "active";
programmeInventory = null;
assert.equal(assisted.result.outcome, "assisted_offer");
assert.equal(hidden.result.cards.length, 0);

const contactId = "contact-1";
const contactRef = compassContactRef(contactId);
assert.equal(sessionOwnsContact(contactRef, contactId), true);
assert.equal(sessionOwnsContact(contactRef, "contact-2"), false);
const token = issueCompassJourneyToken({
  journeyRef: "cjg_local",
  contactRef,
  opportunityRef: "OPP-LOCAL-1",
  productCode: "home-loan-balance-transfer",
});
const claims = verifyCompassJourneyToken(token);
assert.equal(claims.opportunityRef, "OPP-LOCAL-1");
assert.equal(claims.productCode, "home-loan-balance-transfer");
await assert.rejects(
  async () => verifyCompassJourneyToken(token + "x"),
  (error) => error?.code === "INVALID_SESSION",
);
const expiredBody = Buffer.from(
  JSON.stringify({ ...claims, exp: Math.floor(Date.now() / 1000) - 10 }),
).toString("base64url");
const expiredSig = createHmac("sha256", process.env.COMPASS_JOURNEY_SESSION_SECRET)
  .update(expiredBody)
  .digest("base64url");
await assert.rejects(
  async () => verifyCompassJourneyToken(`${expiredBody}.${expiredSig}`),
  (error) => error?.code === "SESSION_EXPIRED",
);

const now = new Date("2026-06-01T00:00:00.000Z");
let row = {
  id: "opp-1",
  opportunityNumber: "OPP-LOCAL-1",
  organizationId: "org-local",
  productCode: "HOME_LOAN_BT",
  productLabel: "Home Loan Balance Transfer",
  lifecycleStatus: "dialogue",
  requirementStage: "lead_creation",
  primaryBorrowerKind: "individual",
  primaryContactId: contactId,
  primaryContactName: "Local Customer",
  primaryContactEmail: null,
  companyId: null,
  companyName: null,
  requestedAmount: 5000000,
  createdAt: now,
  updatedAt: now,
  snapshot,
};
const updates = [];
enterpriseOpportunityRepository.findByNumber = async () => row;
enterpriseOpportunityRepository.requireOpportunity = async () => row;
enterpriseOpportunityRepository.updateOpportunity = async (_org, _id, patch) => {
  updates.push(patch);
  row = {
    ...row,
    ...patch,
    snapshot: patch.snapshot ?? row.snapshot,
    updatedAt: new Date(),
  };
  return row;
};
enterpriseOpportunityRepository.createOpportunity = async () => {
  throw new Error("duplicate opportunity create");
};
enterpriseOpportunityRepository.listByContact = async () => [row];
enterpriseOpportunityRepository.findActiveForContactProduct = async () => null;
ecmContactRepository.findByMobile = async () => ({
  id: contactId,
  name: "Local Customer",
  mobilePrimary: "9999999999",
});
ecmContactRepository.create = async () => {
  throw new Error("duplicate contact create");
};
ecmContactRepository.update = async () => ({ id: contactId, personalEmail: "local.customer@example.com" });

const analysis = await compassJourneyService.analyze(token);
assert.equal(analysis.dtoSource, "enterprise_compass_analysis");
assert.equal(analysis.recommendations.status, "ready");
assert.equal(analysis.recommendations.cards[0].tentativeOfferRupees, 3000000);
assert.equal(analysis.advantage.percentageBenefitAmount, "9000");
assert.notEqual(analysis.advantage.percentageBenefitAmount, "15000");
const advantageWrite = calls.find((call) => call.model === "compassAdvantageSnapshot" && call.method === "create");
assert.equal(String(advantageWrite.args.data.percentageBenefitAmount), "9000");
const persistedRequestedLoanAmount = String(advantageWrite.args.data.requestedLoanAmount);

row.snapshot = {
  ...row.snapshot,
  compassAnswers: { ...row.snapshot.compassAnswers, selectedLenderRef: "lender:lender-1" },
};
const selected = await compassJourneyService.analyze(token);
assert.equal(selected.advantage.percentageBenefitAmount, "9000");
assert.equal(advantageSnapshots.size, 1);

const otherToken = issueCompassJourneyToken({
  journeyRef: "cjg_other",
  contactRef: compassContactRef("contact-2"),
  opportunityRef: "OPP-LOCAL-1",
  productCode: "home-loan-balance-transfer",
});
await assert.rejects(
  () => compassJourneyService.analyze(otherToken),
  (error) => error?.code === "CROSS_CUSTOMER",
);

const mismatchToken = issueCompassJourneyToken({
  journeyRef: "cjg_mismatch",
  contactRef,
  opportunityRef: "OPP-LOCAL-1",
  productCode: "personal-loan",
});
await assert.rejects(
  () => compassJourneyService.analyze(mismatchToken),
  (error) => error?.code === "PRODUCT_MISMATCH",
);

const unpinned = {
  ...row,
  id: "opp-old",
  opportunityNumber: "OPP-OLD-1",
  productCode: "PERSONAL_LOAN",
  productLabel: "Personal Loan",
  snapshot: { compassAnswers: { existingMonthlyObligations: "0" } },
};
enterpriseOpportunityRepository.findByNumber = async (_org, reference) =>
  reference === "OPP-OLD-1" ? unpinned : row;
enterpriseOpportunityRepository.requireOpportunity = async (_org, id) => (id === "opp-old" ? unpinned : row);
const oldToken = issueCompassJourneyToken({
  journeyRef: "cjg_old",
  contactRef,
  opportunityRef: "OPP-OLD-1",
  productCode: "personal-loan",
});
const oldAnalysis = await compassJourneyService.analyze(oldToken);
assert.equal(oldAnalysis.dtoSource, "enterprise_compass_analysis");
assert.notEqual(oldAnalysis.recommendations.dtoSource, "home_loan_recommendation_engine");

const draft = selectReusableDraft(
  [
    { id: "submitted", productCode: "HOME_LOAN_BT", lifecycleStatus: "requirement_captured" },
    { id: "other", productCode: "HOME_LOAN", lifecycleStatus: "dialogue" },
    row,
  ],
  "HOME_LOAN_BT",
  "home-loan-bt",
);
assert.equal(draft.id, "opp-1");

const started = await compassJourneyService.startJourney({
  productCode: "home-loan-balance-transfer",
  mobile: "9999999999",
  displayName: "Local Customer",
});
assert.equal(started.opportunityRef, "OPP-LOCAL-1");

const updatesBeforeSubmit = updates.length;
row.lifecycleStatus = "requirement_captured";
row.snapshot = { ...row.snapshot, compassSubmittedAt: "2026-06-01T00:00:00.000Z" };
const submitted = await compassJourneyService.submit(token, {
  consentAccepted: true,
  lenderShareAccepted: true,
  declarationsAccepted: true,
});
assert.equal(submitted.submitted, true);
assert.equal(submitted.reference, "OPP-LOCAL-1");
const resubmitWrites = updates.slice(updatesBeforeSubmit);
assert.equal(resubmitWrites.filter((patch) => "lifecycleStatus" in patch).length, 0);
assert.equal(row.lifecycleStatus, "requirement_captured");
assert.equal(row.opportunityNumber, "OPP-LOCAL-1");
const afterConfirmation = updates.length;
const repeated = await compassJourneyService.submit(token, {
  consentAccepted: true,
  lenderShareAccepted: true,
  declarationsAccepted: true,
});
assert.equal(repeated.reference, "OPP-LOCAL-1");
assert.equal(repeated.submitted, true);
assert.equal(updates.length, afterConfirmation);
assert.equal(row.lifecycleStatus, "requirement_captured");

await assert.rejects(
  () => compassJourneyService.patchAnswers(token, { answers: { personalEmail: "not-an-email" } }),
  (error) => error?.code === "INVALID_EMAIL",
);
await assert.rejects(
  () => compassJourneyService.patchAnswers(token, { answers: { "assessment:borrower.ageYears": "17" } }),
  (error) => error?.code === "INVALID_AGE",
);
const saved = await compassJourneyService.patchAnswers(token, {
  answers: { existingMonthlyObligations: "0", personalEmail: "local.customer@example.com" },
});
assert.equal(saved.saved, true);
assert.equal(row.snapshot.compassAnswers.existingMonthlyObligations, "0");
const { validateCompassCustomerUpload } = await import(
  "../server/services/compass-customer-gateway/compass-upload-validation.ts"
);
const rejectedUpload = validateCompassCustomerUpload({
  fileName: "payload.exe",
  mimeType: "application/octet-stream",
  sizeBytes: 20,
});
assert.equal(rejectedUpload.ok, false);
const acceptedUpload = validateCompassCustomerUpload({
  fileName: "statement.pdf",
  mimeType: "application/pdf",
  sizeBytes: 20,
});
assert.equal(acceptedUpload.ok, true);
const lod = await compassJourneyService.getLod(token);
assert.equal(typeof lod.mandatoryPending, "number");

const { POST } = await import("../src/app/api/compass/journey/analyze/route.ts");
const { NextRequest } = await import("next/server");
const missing = await POST(
  new NextRequest("https://catalyst-one.rupeecatalyst.com/api/compass/journey/analyze", { method: "POST" }),
);
assert.equal(missing.status, 401);
const unauthorised = await POST(
  new NextRequest("https://catalyst-one.rupeecatalyst.com/api/compass/journey/analyze", {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "x-compass-gateway-key": "wrong-local-key",
    },
  }),
);
assert.equal(unauthorised.status, 401);
const authorised = await POST(
  new NextRequest("https://catalyst-one.rupeecatalyst.com/api/compass/journey/analyze", {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "x-compass-gateway-key": process.env.COMPASS_GATEWAY_API_KEY,
    },
  }),
);
assert.equal(authorised.status, 200);
const body = await authorised.json();
assert.equal(body.data?.recommendations?.cards?.[0]?.tentativeOfferRupees ?? body.recommendations?.cards?.[0]?.tentativeOfferRupees, 3000000);

console.log(JSON.stringify({
  assessmentRows: assessments.size,
  advantageRows: advantageSnapshots.size,
  opportunityPrismaWrites: opportunityWrites,
  repositoryUpdates: updates.length,
  resubmitWrites: resubmitWrites.map((patch) => Object.keys(patch)),
  assisted: assisted.result.outcome,
  hiddenCards: hidden.result.cards.length,
  routeStatus: authorised.status,
  persistedRequestedLoanAmount,
  customerFacingBenefit: analysis.advantage.percentageBenefitAmount,
}));
if (persistedRequestedLoanAmount !== "5000000") {
  console.error("BLOCKER: Advantage snapshot requestedLoanAmount is " + persistedRequestedLoanAmount + "; the customer requested 5000000.");
  process.exit(3);
}
console.log("phase-b-customer-route-certification: ok");
