/**
 * Isolated commercial completion for the remaining launch programmes.
 * Writes only the isolated certification database.
 * Does not publish incomplete programmes or invent unverified terms.
 */
import { writeFileSync } from "node:fs";
import { prisma } from "../server/lib/prisma";
import { productProgrammeOperationsService } from "../server/services/product-programme-operations/programme.service";
import { lenderRegistryService } from "../server/services/lender-registry/lender-registry.service";
import { policyAdminService } from "../server/services/credit-risk-policy/policy-admin.service";
import {
  createLenderCategoryDraft,
  transitionHlMaster,
} from "../server/services/home-loan-recommendation/hl-recommendation-masters.service";
import { evaluateProgrammeCompleteness } from "../src/lib/product-programme-operations/completeness";
import { programRecordToStructuredPayload } from "../src/lib/product-programme-operations/to-registry-input";
import { resolvePilotOrganizationId } from "../server/repositories/ecm/organization.repository";
import type { DurablePolicyStatus } from "../src/constants/product-programme-operations/controlled-masters";
import type { AdditionalEligibilityFilters } from "../src/lib/product-programme-operations/additional-eligibility-filters/types";

const EFFECTIVE = "2026-12-20";
const REVIEW = "2027-12-20";
const SOURCE =
  "Isolated commercial completion, 20 December 2026. Founder-approved indicative rates are management-approved internal starting rates, not lender-verified sanction rates.";

const HL_DOCUMENTS = [
  "doc:pan",
  "doc:aadhaar",
  "doc:salary-slip",
  "doc:form-16",
  "doc:itr-optional",
  "doc:bank-statement",
];

type Overlay = Record<string, unknown>;

function assertIsolatedDatabase(): void {
  const url = process.env.DATABASE_URL ?? "";
  if (!url.includes("127.0.0.1:51081") || /supabase|pooler|hostinger|rupeecatalyst|amazonaws/i.test(url)) {
    throw new Error("Refusing to configure programmes outside the isolated certification database.");
  }
}

function addDays(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function exactDecimal(value: unknown): unknown {
  if (value == null || value === "") return value ?? null;
  if (typeof value === "string") return value;
  if (typeof value === "number" && Number.isFinite(value)) return value.toFixed(2);
  if (typeof value === "object" && value !== null && "toFixed" in value && typeof (value as { toFixed?: unknown }).toFixed === "function") {
    return (value as { toFixed: (digits: number) => string }).toFixed(2);
  }
  return value;
}

function isoDate(value: unknown): unknown {
  if (value == null || value === "") return value ?? null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  return value;
}

function payloadBody(record: unknown, overlay: Overlay, lockVersion: number): Record<string, unknown> {
  const current = programRecordToStructuredPayload(record as never) as unknown as Record<string, unknown>;
  const body: Record<string, unknown> = {
    ...current,
    ...overlay,
    expectedLockVersion: lockVersion,
  };
  for (const key of Object.keys(body)) {
    if (key.endsWith("Exact")) body[key] = exactDecimal(body[key]);
  }
  body.effectiveFrom = isoDate(body.effectiveFrom);
  body.reviewAt = isoDate(body.reviewAt);
  body.effectiveUntil = isoDate(body.effectiveUntil);
  delete body.employmentFamily;
  delete body.eligibleStates;
  delete body.eligibleCities;
  return body;
}

function educationVintageFilter(): AdditionalEligibilityFilters {
  return {
    version: 1,
    root: {
      kind: "group",
      id: "el-vintage-root",
      combinator: "OR",
      children: [
        { kind: "predicate", id: "el-salaried", fieldId: "employment", operator: "EQUALS", value: "salaried" },
        { kind: "predicate", id: "el-vintage", fieldId: "businessVintageMonths", operator: "GREATER_THAN_OR_EQUAL", value: 24 },
      ],
    },
  };
}

async function publishPolicy(input: {
  organizationId: string;
  actorUserId: string;
  lenderId: string;
  productCode: string;
  policyCode: string;
  policyName: string;
}): Promise<string> {
  const existing = await prisma.enterpriseCreditRiskPolicy.findFirst({
    where: { organizationId: input.organizationId, policyCode: input.policyCode, isDeleted: false },
    include: { versions: { orderBy: { versionNumber: "desc" }, take: 1 } },
  });
  if (existing?.versions[0]?.status === "published") return existing.versions[0].id;
  const saved = existing
    ? await policyAdminService.get(input.organizationId, existing.id)
    : await policyAdminService.save(input.organizationId, input.actorUserId, {
      policyCode: input.policyCode,
      policyName: input.policyName,
      description: `${input.policyName}. Internal programme governance effective ${EFFECTIVE}; review ${REVIEW}.`,
      lenderId: input.lenderId,
      lenderName: "",
      productId: input.productCode,
      productName: "",
      priority: 50,
      approvalAuthority: "Enterprise Credit and Risk",
      effectiveFrom: EFFECTIVE,
      effectiveTo: REVIEW,
      ruleRefs: [],
    });
  let current = saved.status as DurablePolicyStatus;
  const order: DurablePolicyStatus[] = ["draft", "validated", "testing", "approved", "published"];
  while (current !== "published") {
    const next = order[order.indexOf(current) + 1];
    if (!next) throw new Error(`Policy cannot advance from ${current}: ${input.policyCode}`);
    const transitioned = await policyAdminService.transition(
      input.organizationId,
      input.actorUserId,
      saved.policyId,
      next,
    );
    current = transitioned.status as DurablePolicyStatus;
  }
  const version = await prisma.enterpriseCreditRiskPolicyVersion.findFirst({
    where: { policyId: saved.policyId, status: "published" },
    orderBy: { versionNumber: "desc" },
    select: { id: true },
  });
  if (!version) throw new Error(`Policy did not publish: ${input.policyCode}`);
  return version.id;
}

async function ensureCategory(input: {
  organizationId: string;
  lenderId: string;
  makerUserId: string;
  checkerUserId: string;
}) {
  const active = await prisma.hlRecommendationLenderCategoryAssignment.findFirst({
    where: {
      organizationId: input.organizationId,
      lenderId: input.lenderId,
      isDeleted: false,
      lifecycleStatus: "active",
    },
    select: { id: true },
  });
  if (active) return;
  const draft = await createLenderCategoryDraft({
    organizationId: input.organizationId,
    lenderId: input.lenderId,
    category: "A",
    makerUserId: input.makerUserId,
    reason: "Launch publication requires an active lender category. Existing published recommendation lenders use category A.",
  });
  await transitionHlMaster({
    organizationId: input.organizationId,
    kind: "category",
    id: draft.id,
    action: "submit_review",
    actorUserId: input.makerUserId,
  });
  await transitionHlMaster({
    organizationId: input.organizationId,
    kind: "category",
    id: draft.id,
    action: "approve",
    actorUserId: input.checkerUserId,
    comment: "Launch category A approved for publication.",
  });
  await transitionHlMaster({
    organizationId: input.organizationId,
    kind: "category",
    id: draft.id,
    action: "activate",
    actorUserId: input.checkerUserId,
  });
}

async function publishIfComplete(input: {
  organizationId: string;
  makerUserId: string;
  checkerUserId: string;
  programId: string;
}): Promise<{ complete: boolean; missing: string[]; published: boolean; publishError: string | null }> {
  const after = await prisma.enterpriseLenderProgram.findUnique({ where: { id: input.programId } });
  if (!after) return { complete: false, missing: ["missing"], published: false, publishError: "missing" };
  const completeness = evaluateProgrammeCompleteness(programRecordToStructuredPayload(after as never) as never);
  if (!completeness.complete) {
    return {
      complete: false,
      missing: completeness.errors.map((error) => error.field),
      published: false,
      publishError: null,
    };
  }
  await productProgrammeOperationsService.submit({
    organizationId: input.organizationId,
    actorUserId: input.makerUserId,
    actorRole: "ADMIN",
    programId: input.programId,
    actorName: "isolated-config-maker",
    expectedVersionNumber: after.versionNumber,
  });
  const submitted = await prisma.enterpriseLenderProgram.findUnique({ where: { id: input.programId } });
  await productProgrammeOperationsService.approve({
    organizationId: input.organizationId,
    actorUserId: input.checkerUserId,
    actorRole: "ADMIN",
    programId: input.programId,
    actorName: "isolated-config-checker",
    approvalReason: "Commercial completion approved after completeness validation.",
    expectedVersionNumber: submitted?.versionNumber,
  });
  try {
    await productProgrammeOperationsService.publish({
      organizationId: input.organizationId,
      actorUserId: input.checkerUserId,
      actorRole: "ADMIN",
      programId: input.programId,
      actorName: "isolated-config-checker",
    });
    return { complete: true, missing: [], published: true, publishError: null };
  } catch (error) {
    return {
      complete: true,
      missing: [],
      published: false,
      publishError: error instanceof Error ? error.message : String(error),
    };
  }
}

async function main() {
  assertIsolatedDatabase();
  if (addDays(EFFECTIVE, 365) !== REVIEW) throw new Error("Review date is not exactly 365 days after activation.");
  const organizationId = await resolvePilotOrganizationId();
  const maker = await prisma.user.findUnique({ where: { email: "isolated-config-maker@example.com" }, select: { id: true } });
  const checker = await prisma.user.findUnique({ where: { email: "isolated-config-checker@example.com" }, select: { id: true } });
  if (!maker || !checker) throw new Error("Isolated maker and checker are required.");

  const bfCentral = await prisma.enterpriseLender.findFirst({
    where: { organizationId, code: "BF_CENTRAL", isDeleted: false },
  });
  if (!bfCentral) throw new Error("Central Bank of India identity BF_CENTRAL is missing.");
  const bfProducts = Array.isArray(bfCentral.productsSupported) ? [...bfCentral.productsSupported] : [];
  if (!bfProducts.includes("HOME_LOAN")) {
    bfProducts.push("HOME_LOAN");
    await lenderRegistryService.updateLender(bfCentral.id, {
      productsSupported: bfProducts,
      modifiedBy: maker.id,
    }, "isolated-programme-configuration");
  }

  const existingCbiHl = await prisma.enterpriseLenderProgram.findFirst({
    where: { organizationId, code: "CFG_HOME_LOAN_BF_CENTRAL", isDeleted: false },
    select: { id: true },
  });
  if (!existingCbiHl) {
    await productProgrammeOperationsService.create({
      organizationId,
      actorUserId: maker.id,
      actorRole: "ADMIN",
      actorName: "isolated-programme-configuration",
      body: {
        lenderId: bfCentral.id,
        productCode: "HOME_LOAN",
        code: "CFG_HOME_LOAN_BF_CENTRAL",
        label: "Central Bank of India — Home Loan",
        employmentTypes: ["salaried"],
        legalConstitutions: ["individual"],
        residencyEligibility: ["resident"],
        propertyCategories: ["residential"],
        constructionStatuses: ["ready", "under_construction"],
        minLoanAmountExact: "2500000.00",
        maxLoanAmountExact: "1000000000.00",
        minCibil: 700,
        minAge: 21,
        maxAge: 75,
        minTenureMonths: 36,
        maxTenureMonths: 360,
        minIncomeExact: "30000.00",
        maxDbrExact: "65.00",
        maxFoirExact: "70.00",
        minRoiExact: "7.95",
        rateType: "floating",
        benchmarkCode: "rblr",
        incomeAssessmentMethods: ["salary"],
        requiredDocumentTypeIds: HL_DOCUMENTS,
        geographyStates: ["PAN_INDIA"],
        effectiveFrom: EFFECTIVE,
        reviewAt: REVIEW,
        remarks: `${SOURCE} Central Bank of India official retail rate card last updated 05.12.2026 states Cent Home 7.95% to 9.50%, RBLR-linked. Published Home Loan Balance Transfer for this institution remains on the same BF_CENTRAL identity at 7.00%.`,
      },
    });
  }

  const credila = await prisma.enterpriseLender.findFirst({
    where: { organizationId, code: "HDFC_CREDILA", isDeleted: false },
    select: { id: true, displayName: true },
  });
  if (!credila) throw new Error("HDFC Credila identity is missing.");
  const existingUnsecured = await prisma.enterpriseLenderProgram.findFirst({
    where: { organizationId, code: "CFG_EL_UNSECURED_HDFC_CREDILA", isDeleted: false },
    select: { id: true },
  });
  if (!existingUnsecured) {
    const secured = await prisma.enterpriseLenderProgram.findFirst({
      where: { organizationId, code: "CFG_EL_SECURED_HDFC_CREDILA", isDeleted: false },
    });
    await productProgrammeOperationsService.create({
      organizationId,
      actorUserId: maker.id,
      actorRole: "ADMIN",
      actorName: "isolated-programme-configuration",
      body: {
        lenderId: credila.id,
        productCode: "EDUCATION_LOAN",
        code: "CFG_EL_UNSECURED_HDFC_CREDILA",
        label: `${credila.displayName} — Education Loan — unsecured`,
        employmentTypes: ["salaried", "self-employed-professional", "self-employed-business"],
        legalConstitutions: ["individual"],
        residencyEligibility: ["resident"],
        propertyTypes: ["not_applicable"],
        propertyCategories: [],
        constructionStatuses: [],
        minLoanAmountExact: "500000.00",
        maxLoanAmountExact: "30000000.00",
        minAge: 21,
        maxAge: 70,
        minCibil: 650,
        minTenureMonths: 12,
        maxTenureMonths: 180,
        minRoiExact: "11.25",
        rateType: "floating",
        benchmarkCode: "cblr",
        incomeAssessmentMethods: ["salary", "itr"],
        requiredDocumentTypeIds: Array.isArray(secured?.requiredDocumentTypeIds) ? secured.requiredDocumentTypeIds : [],
        geographyStates: ["PAN_INDIA"],
        additionalEligibilityFilters: educationVintageFilter(),
        effectiveFrom: EFFECTIVE,
        reviewAt: REVIEW,
        remarks: `${SOURCE} Founder-approved Credila unsecured indicative minimum ROI 11.25%. Official Credila pages distinguish secured and unsecured starting rates. Earning-borrower age remains 21–70. Student age is assessed separately.`,
      },
    });
  }

  const launch: Array<{ code: string; overlay: Overlay; publish: boolean }> = [
    {
      code: "CFG_HOME_LOAN_BF_CENTRAL",
      publish: true,
      overlay: {
        minRoiExact: "7.95",
        maxFoirExact: "70.00",
        rateType: "floating",
        benchmarkCode: "rblr",
        effectiveFrom: EFFECTIVE,
        reviewAt: REVIEW,
        remarks: `${SOURCE} Central Bank of India official retail rate card last updated 05.12.2026 states Cent Home 7.95% to 9.50%, RBLR 9.00%. Home Loan Balance Transfer remains 7.00% on the same identity.`,
      },
    },
    {
      code: "BASE_HDFC_HOME_LOAN",
      publish: true,
      overlay: {
        employmentTypes: ["salaried"],
        legalConstitutions: ["individual"],
        residencyEligibility: ["resident"],
        propertyCategories: ["residential"],
        constructionStatuses: ["ready", "under_construction"],
        minLoanAmountExact: "2500000.00",
        maxLoanAmountExact: "1000000000.00",
        minCibil: 700,
        minAge: 21,
        maxAge: 65,
        minTenureMonths: 36,
        maxTenureMonths: 300,
        minIncomeExact: "30000.00",
        maxDbrExact: "65.00",
        maxFoirExact: "70.00",
        minRoiExact: "8.60",
        rateType: "floating",
        benchmarkCode: "repo",
        incomeAssessmentMethods: ["salary"],
        requiredDocumentTypeIds: HL_DOCUMENTS,
        geographyStates: ["PAN_INDIA"],
        effectiveFrom: EFFECTIVE,
        reviewAt: REVIEW,
        remarks: `${SOURCE} HDFC Bank official Home Loan slab states Policy Repo Rate 6.00% + 2.60% = 8.60% to 14.05%. A banner still prints 8.10%; the slab is the stored starting rate. Home Loan Balance Transfer remains 7.25%.`,
      },
    },
    {
      code: "CFG_LAP_HDFC",
      publish: true,
      overlay: {
        incomeAssessmentMethods: ["itr", "banking"],
        minIncomeExact: null,
        effectiveFrom: EFFECTIVE,
        reviewAt: REVIEW,
        remarks: `${SOURCE} HDFC Bank official LAP pages state floating repo-linked rates from 9.15% and funding up to 65% of market value. No universal rupee minimum income is published. Turnover is not treated as assessed income.`,
      },
    },
    {
      code: "CFG_LAP_ICICI",
      publish: true,
      overlay: {
        incomeAssessmentMethods: ["itr", "banking"],
        minIncomeExact: null,
        effectiveFrom: EFFECTIVE,
        reviewAt: REVIEW,
        remarks: `${SOURCE} ICICI Bank official LAP page states repo-linked rates from 11.35% and LTV up to 75%. No universal rupee minimum income is published. Turnover is not treated as assessed income.`,
      },
    },
    {
      code: "CFG_LAP_AXIS",
      publish: true,
      overlay: {
        incomeAssessmentMethods: ["itr", "banking"],
        minIncomeExact: null,
        effectiveFrom: EFFECTIVE,
        reviewAt: REVIEW,
        remarks: `${SOURCE} Axis Bank official LAP pages state floating repo-linked rates from 9.15%. Lender-published LTV remains 60%. No universal rupee minimum income is published. Turnover is not treated as assessed income.`,
      },
    },
    {
      code: "CFG_LAP_BOI",
      publish: true,
      overlay: {
        incomeAssessmentMethods: ["itr", "banking"],
        minIncomeExact: null,
        effectiveFrom: EFFECTIVE,
        reviewAt: REVIEW,
        remarks: `${SOURCE} Bank of India official product page states LAP from 10.10%. Lender-published LTV remains 75%. No universal rupee minimum income is published. Turnover is not treated as assessed income.`,
      },
    },
    {
      code: "CFG_EL_SECURED_SBI",
      publish: true,
      overlay: {
        minRoiExact: "10.15",
        rateType: "floating",
        benchmarkCode: "eblr",
        minTenureMonths: 12,
        incomeAssessmentMethods: ["salary", "itr"],
        additionalEligibilityFilters: educationVintageFilter(),
        effectiveFrom: EFFECTIVE,
        reviewAt: REVIEW,
        remarks: `${SOURCE} Founder-approved SBI Education Loan indicative minimum ROI 10.15%. Official SBI Student Loan page w.e.f. 15.12.2026 states loans above ₹7.50 lakh at 10.15% for non-girl borrowers and 9.65% for girls, floating on EBR. Minimum tenure 12 months is an internal programme baseline.`,
      },
    },
    {
      code: "CFG_EL_SECURED_BOB",
      publish: true,
      overlay: {
        minRoiExact: "8.90",
        rateType: "floating",
        benchmarkCode: "brllr",
        minTenureMonths: 12,
        incomeAssessmentMethods: ["salary", "itr"],
        additionalEligibilityFilters: educationVintageFilter(),
        effectiveFrom: EFFECTIVE,
        reviewAt: REVIEW,
        remarks: `${SOURCE} Founder-approved Bank of Baroda Education Loan indicative minimum ROI 8.90%. Official reconstruction is BRLLR 8.65% + 0.25. Minimum tenure 12 months is an internal programme baseline.`,
      },
    },
    {
      code: "CFG_EL_SECURED_CANARA",
      publish: true,
      overlay: {
        minRoiExact: "10.35",
        rateType: "floating",
        benchmarkCode: "rllr",
        minTenureMonths: 12,
        incomeAssessmentMethods: ["salary", "itr"],
        additionalEligibilityFilters: educationVintageFilter(),
        effectiveFrom: EFFECTIVE,
        reviewAt: REVIEW,
        remarks: `${SOURCE} Founder-approved Canara Bank Education Loan indicative minimum ROI 10.35%. Official Vidya Sagar page states 10.35% above ₹7.50 lakh. RLLR 8.75% w.e.f. 05.12.2026. Minimum tenure 12 months is an internal programme baseline.`,
      },
    },
    {
      code: "CFG_EL_SECURED_PNB",
      publish: true,
      overlay: {
        minRoiExact: "10.00",
        rateType: "floating",
        benchmarkCode: "rllr",
        minTenureMonths: 12,
        incomeAssessmentMethods: ["salary", "itr"],
        additionalEligibilityFilters: educationVintageFilter(),
        effectiveFrom: EFFECTIVE,
        reviewAt: REVIEW,
        remarks: `${SOURCE} Founder-approved Punjab National Bank Education Loan indicative minimum ROI 10.00%. The stale stored rate 7.10% is replaced. RLLR 8.85% w.e.f. 05.12.2026. Minimum tenure 12 months is an internal programme baseline.`,
      },
    },
    {
      code: "CFG_EL_SECURED_HDFC_CREDILA",
      publish: true,
      overlay: {
        minRoiExact: "9.95",
        rateType: "floating",
        benchmarkCode: "cblr",
        minTenureMonths: 12,
        incomeAssessmentMethods: ["salary", "itr"],
        additionalEligibilityFilters: educationVintageFilter(),
        effectiveFrom: EFFECTIVE,
        reviewAt: REVIEW,
        remarks: `${SOURCE} Founder-approved Credila secured indicative minimum ROI 9.95%. Official Credila pages state secured rates from 9.95%. Minimum tenure 12 months is an internal programme baseline.`,
      },
    },
    {
      code: "CFG_EL_UNSECURED_HDFC_CREDILA",
      publish: true,
      overlay: {
        minRoiExact: "11.25",
        rateType: "floating",
        benchmarkCode: "cblr",
        minTenureMonths: 12,
        propertyTypes: ["not_applicable"],
        propertyCategories: [],
        maxLtvExact: null,
        incomeAssessmentMethods: ["salary", "itr"],
        additionalEligibilityFilters: educationVintageFilter(),
        effectiveFrom: EFFECTIVE,
        reviewAt: REVIEW,
        remarks: `${SOURCE} Founder-approved Credila unsecured indicative minimum ROI 11.25%.`,
      },
    },
    {
      code: "CFG_WORKING_CAPITAL_SECURED_SBI",
      publish: true,
      overlay: {
        minRoiExact: "9.00",
        rateType: "floating",
        benchmarkCode: "eblr",
        incomeAssessmentMethods: ["itr", "banking"],
        geographyStates: ["PAN_INDIA"],
        propertyCategories: ["residential"],
        effectiveFrom: EFFECTIVE,
        reviewAt: REVIEW,
        remarks: `${SOURCE} Founder-approved SBI secured Working Capital indicative minimum ROI 9.00%. Official SBI MSME pages state EBLR-linked pricing. LTV follows SBI collateral policy; no universal LTV is stored. Tenure is facility-specific.`,
      },
    },
    {
      code: "CFG_WORKING_CAPITAL_SECURED_HDFC",
      publish: true,
      overlay: {
        minRoiExact: "9.50",
        rateType: "floating",
        benchmarkCode: "repo",
        incomeAssessmentMethods: ["itr", "banking"],
        geographyStates: ["PAN_INDIA"],
        propertyCategories: ["residential"],
        effectiveFrom: EFFECTIVE,
        reviewAt: REVIEW,
        remarks: `${SOURCE} Founder-approved HDFC Bank secured Working Capital indicative minimum ROI 9.50%. Official HDFC MSME Working Capital pages state floating rates linked to Repo. LTV follows HDFC collateral policy.`,
      },
    },
    {
      code: "CFG_WORKING_CAPITAL_SECURED_ICICI",
      publish: true,
      overlay: {
        minRoiExact: "9.50",
        rateType: "floating",
        benchmarkCode: "base_rate",
        incomeAssessmentMethods: ["itr", "banking"],
        geographyStates: ["PAN_INDIA"],
        propertyCategories: ["residential"],
        effectiveFrom: EFFECTIVE,
        reviewAt: REVIEW,
        remarks: `${SOURCE} Founder-approved ICICI Bank secured Working Capital indicative minimum ROI 9.50%. Official ICICI Working Capital fees page states fund-based pricing linked to Base Rate. LTV follows ICICI collateral policy.`,
      },
    },
    {
      code: "CFG_WORKING_CAPITAL_SECURED_AXIS",
      publish: true,
      overlay: {
        minRoiExact: "9.50",
        rateType: "floating",
        benchmarkCode: "repo",
        incomeAssessmentMethods: ["itr", "banking"],
        geographyStates: ["PAN_INDIA"],
        propertyCategories: ["residential"],
        effectiveFrom: EFFECTIVE,
        reviewAt: REVIEW,
        remarks: `${SOURCE} Founder-approved Axis Bank secured Working Capital indicative minimum ROI 9.50%. Official Axis facility agreement states Cash Credit and Overdraft rates linked to Repo. LTV follows Axis collateral policy.`,
      },
    },
    {
      code: "CFG_WORKING_CAPITAL_SECURED_KOTAK",
      publish: true,
      overlay: {
        minRoiExact: "10.00",
        rateType: "floating",
        benchmarkCode: "repo",
        incomeAssessmentMethods: ["itr", "banking"],
        geographyStates: ["PAN_INDIA"],
        propertyCategories: ["residential"],
        effectiveFrom: EFFECTIVE,
        reviewAt: REVIEW,
        remarks: `${SOURCE} Founder-approved Kotak Mahindra Bank secured Working Capital indicative minimum ROI 10.00%. Kotak official MCLR page states MSE floating loans are linked to the RBI Policy Repo Rate. LTV follows Kotak collateral policy.`,
      },
    },
    {
      code: "CFG_WORKING_CAPITAL_SECURED_BOB",
      publish: true,
      overlay: {
        minRoiExact: "9.50",
        rateType: "floating",
        benchmarkCode: "brllr",
        incomeAssessmentMethods: ["itr", "banking"],
        geographyStates: ["PAN_INDIA"],
        propertyCategories: ["residential"],
        effectiveFrom: EFFECTIVE,
        reviewAt: REVIEW,
        remarks: `${SOURCE} Founder-approved Bank of Baroda secured Working Capital indicative minimum ROI 9.50%. Official BOB MSME rate page prices regulatory MSME facilities on BRLLR. LTV follows BOB collateral policy.`,
      },
    },
  ];

  const results: Array<Record<string, unknown>> = [];
  for (const item of launch) {
    const program = await prisma.enterpriseLenderProgram.findFirst({
      where: { organizationId, code: item.code, isDeleted: false },
      include: { lender: { select: { id: true, displayName: true, code: true } } },
    });
    if (!program) {
      results.push({ code: item.code, status: "missing" });
      continue;
    }
    if (program.isLivePublished) {
      results.push({ code: item.code, status: "already-published" });
      continue;
    }
    try {
      const policyVersionId = await publishPolicy({
        organizationId,
        actorUserId: checker.id,
        lenderId: program.lenderId,
        productCode: program.productCode ?? "",
        policyCode: `ISO_${program.productCode}_${program.lender.code}`.slice(0, 80),
        policyName: `${program.lender.displayName} — ${program.productCode}`,
      });
      await ensureCategory({
        organizationId,
        lenderId: program.lenderId,
        makerUserId: maker.id,
        checkerUserId: checker.id,
      });
      const refreshed = await prisma.enterpriseLenderProgram.findUnique({ where: { id: program.id } });
      if (!refreshed) continue;
      await productProgrammeOperationsService.update({
        organizationId,
        actorUserId: maker.id,
        actorRole: "ADMIN",
        actorName: "isolated-programme-configuration",
        programId: program.id,
        body: payloadBody(refreshed, { ...item.overlay, policyVersionId }, refreshed.lockVersion ?? 1),
      });
      const published = item.publish
        ? await publishIfComplete({
          organizationId,
          makerUserId: maker.id,
          checkerUserId: checker.id,
          programId: program.id,
        })
        : { complete: false, missing: [], published: false, publishError: null };
      results.push({ code: item.code, ...published });
    } catch (error) {
      results.push({ code: item.code, error: error instanceof Error ? error.message : String(error) });
    }
  }

  const summary = {
    effectiveFrom: EFFECTIVE,
    reviewAt: REVIEW,
    results,
    published: results.filter((row) => row.published).map((row) => row.code),
    exceptions: results.filter((row) => !row.published),
  };
  writeFileSync(
    "docs/governed-customer-journey-release/COMMERCIAL-COMPLETION-RESULT.json",
    JSON.stringify(summary, null, 2),
  );
  console.log(JSON.stringify({ published: summary.published, attempted: results.length, exceptions: summary.exceptions }));
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.stack ?? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
