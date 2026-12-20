/**
 * Isolated seven-product launch activation.
 * Writes only the isolated certification database.
 * Does not publish incomplete programmes.
 */
import { writeFileSync } from "node:fs";
import { prisma } from "../server/lib/prisma";
import { productProgrammeOperationsService } from "../server/services/product-programme-operations/programme.service";
import { productRegistryService } from "../server/services/product-registry/product-registry.service";
import { lenderRegistryService } from "../server/services/lender-registry/lender-registry.service";
import { policyAdminService } from "../server/services/credit-risk-policy/policy-admin.service";
import {
  createLenderCategoryDraft,
  transitionHlMaster,
} from "../server/services/home-loan-recommendation/hl-recommendation-masters.service";
import { evaluateProgrammeCompleteness } from "../src/lib/product-programme-operations/completeness";
import { programRecordToStructuredPayload } from "../src/lib/product-programme-operations/to-registry-input";
import { resolvePilotOrganizationId } from "../server/repositories/ecm/organization.repository";
import { CANONICAL_PRODUCT_MASTER_SEED } from "../src/constants/enterprise-product-master";
import { DEFAULT_PRODUCT_GROUPS } from "../src/data/catalyst-one/product-library/product-groups-seed";
import type { DurablePolicyStatus } from "../src/constants/product-programme-operations/controlled-masters";

const EFFECTIVE = "2026-12-19";
const REVIEW = "2027-12-19";
const SOURCE =
  "Isolated launch configuration, 19 December 2026. Founder-approved UBL ROI is management-approved indicative pricing. Other stored ROI values are reconstructed public indicative rates and are not lender-verified sanction rates.";

const PRODUCT_CODES = [
  "PERSONAL_LOAN",
  "LAP",
  "BUSINESS_LOAN_UNSECURED",
  "EDUCATION_LOAN",
  "WORKING_CAPITAL_SECURED",
  "WORKING_CAPITAL_UNSECURED",
] as const;

const UBL_ROI: Record<string, string> = {
  "HDFC Bank": "13.00",
  "Federal Bank": "13.00",
  "Kotak Mahindra Bank": "13.50",
  "ICICI Bank": "14.00",
  "Axis Bank": "14.00",
  "L&T Finance": "15.00",
  "Tata Capital": "15.00",
  "IDFC FIRST Bank": "15.00",
  "Aditya Birla Capital": "15.00",
  "Poonawalla Fincorp": "15.00",
  "IndusInd Bank": "15.00",
  "Bajaj Finance": "16.00",
  "HDB Financial Services": "16.00",
  "Hero FinCorp": "16.00",
  "U GRO Capital": "16.00",
  FlexiLoans: "17.00",
  "Godrej Capital": "17.00",
  Lendingkart: "18.00",
  Indifi: "18.00",
  NeoGrowth: "19.00",
};

const BUSINESS_CONSTITUTIONS = ["proprietorship", "partnership", "llp", "opc", "private_limited"];
const LAP_CONSTITUTIONS = ["individual", "proprietorship", "partnership", "llp", "private_limited"];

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

async function ensureGroups(actorUserId: string, categoryId: string) {
  const needed = ["SECURED_LOANS", "UNSECURED_LOANS", "MSME_LOANS"];
  for (const code of needed) {
    const existing = await prisma.enterpriseProductGroup.findFirst({
      where: { code, isDeleted: false },
      select: { id: true },
    });
    if (existing) continue;
    const seed = DEFAULT_PRODUCT_GROUPS.find((group) => group.groupCode === code);
    if (!seed) throw new Error(`Product group seed is missing: ${code}`);
    await productRegistryService.createGroup({
      categoryId,
      code,
      label: seed.groupName,
      description: seed.description,
      sortOrder: seed.sortOrder,
      enabled: true,
      createdBy: actorUserId,
    }, "isolated-programme-configuration");
  }
}

async function ensureProducts(actorUserId: string, categoryId: string) {
  const groups = await prisma.enterpriseProductGroup.findMany({
    where: { isDeleted: false },
    select: { id: true, code: true },
  });
  const groupId = new Map(groups.map((group) => [group.code, group.id]));
  for (const code of PRODUCT_CODES) {
    const existing = await prisma.enterpriseProduct.findFirst({
      where: { code, isDeleted: false },
      select: { id: true },
    });
    if (existing) continue;
    const seed = CANONICAL_PRODUCT_MASTER_SEED.find((entry) => entry.code === code);
    const group = seed ? groupId.get(seed.groupCode) : undefined;
    if (!seed || !group) throw new Error(`Product seed is missing: ${code}`);
    await productRegistryService.createProduct({
      categoryId,
      groupId: group,
      code: seed.code,
      label: seed.label,
      description: seed.description,
      shortDescription: seed.description,
      lifecycleStatus: "published",
      operationalStatus: "active",
      sortOrder: seed.sortOrder,
      isSecured: seed.isSecured,
      customerSegment: seed.customerSegment,
      enabled: true,
      createdBy: actorUserId,
    }, "isolated-programme-configuration");
  }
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

async function main() {
  assertIsolatedDatabase();
  if (addDays(EFFECTIVE, 365) !== REVIEW) throw new Error("Review date is not exactly 365 days after activation.");
  const organizationId = await resolvePilotOrganizationId();
  const maker = await prisma.user.findUnique({ where: { email: "isolated-config-maker@example.com" }, select: { id: true } });
  const checker = await prisma.user.findUnique({ where: { email: "isolated-config-checker@example.com" }, select: { id: true } });
  if (!maker || !checker) throw new Error("Isolated maker and checker are required.");

  const category = await prisma.enterpriseProductCategory.findFirst({
    where: { code: "LOAN_PRODUCTS", isDeleted: false },
    select: { id: true },
  });
  const nbfc = await prisma.enterpriseLenderCategory.findFirst({
    where: { code: "NBFC", isDeleted: false },
    select: { id: true },
  });
  if (!category || !nbfc) throw new Error("Product or lender category master is missing.");

  await ensureGroups(maker.id, category.id);
  await ensureProducts(maker.id, category.id);

  const abfl = await prisma.enterpriseLender.findFirst({
    where: { code: "ADITYA_BIRLA_FINANCE", isDeleted: false },
  });
  if (abfl) {
    await lenderRegistryService.updateLender(abfl.id, {
      label: "Aditya Birla Capital",
      displayName: "Aditya Birla Capital",
      legalName: "Aditya Birla Capital Limited",
      shortName: "ABCL",
      aliases: ["Aditya Birla Finance", "Aditya Birla Finance Limited", "ABFL", "ABCL"],
      website: "https://www.adityabirlacapital.com",
      remarks: "Reconciled after the 1 April 2025 amalgamation of Aditya Birla Finance Limited into Aditya Birla Capital Limited. Same lender identity retained.",
      modifiedBy: maker.id,
    }, "isolated-programme-configuration");
    await prisma.enterpriseLender.update({
      where: { id: abfl.id },
      data: {
        displayName: "Aditya Birla Capital",
        legalName: "Aditya Birla Capital Limited",
        shortName: "ABCL",
        aliases: ["Aditya Birla Finance", "Aditya Birla Finance Limited", "ABFL", "ABCL"],
        modifiedBy: maker.id,
      },
    });
  }

  const newLenders = [
    {
      code: "UGRO_CAPITAL",
      label: "U GRO Capital",
      legalName: "UGRO Capital Limited",
      website: "https://www.ugrocapital.com",
      rbi: "13.00325",
    },
    {
      code: "EPIMONEY",
      label: "FlexiLoans",
      legalName: "Epimoney Private Limited",
      website: "https://flexiloans.com",
      rbi: "NBFC registered 28 October 2000",
    },
    {
      code: "GODREJ_FINANCE",
      label: "Godrej Capital",
      legalName: "Godrej Finance Limited",
      website: "https://finance.godrejcapital.com",
      rbi: "N-13-00368",
    },
    {
      code: "LENDINGKART_FINANCE",
      label: "Lendingkart",
      legalName: "Lendingkart Finance Limited",
      website: "https://www.lendingkart.com",
      rbi: "B-13.02085",
    },
    {
      code: "INDIFI_CAPITAL",
      label: "Indifi",
      legalName: "Indifi Capital Private Limited",
      website: "https://indificapital.com",
      rbi: "B-14.03389",
    },
    {
      code: "NEOGROWTH_CREDIT",
      label: "NeoGrowth",
      legalName: "NeoGrowth Credit Private Limited",
      website: "https://www.neogrowth.in",
      rbi: "B-13.02077",
    },
  ];
  for (const lender of newLenders) {
    const existing = await prisma.enterpriseLender.findFirst({
      where: { isDeleted: false, OR: [{ code: lender.code }, { displayName: lender.label }, { legalName: lender.legalName }] },
      select: { id: true },
    });
    if (existing) continue;
    await lenderRegistryService.createLender({
      categoryId: nbfc.id,
      code: lender.code,
      label: lender.label,
      displayName: lender.label,
      legalName: lender.legalName,
      shortName: lender.label,
      institutionCategory: "nbfc",
      classification: "nbfc",
      website: lender.website,
      rbiRegistrationNumber: lender.rbi,
      rbiRegulated: true,
      productsSupported: ["BUSINESS_LOAN_UNSECURED"],
      headquartersLabel: "India",
      createdBy: maker.id,
      remarks: "Created from the verified RBI lending legal entity. Not a duplicate of an existing isolated identity.",
    }, "isolated-programme-configuration");
  }

  const educationLenders = ["SBI", "BOB", "CANARA", "UNION", "PNB", "HDFC_CREDILA", "BOI", "INDIAN_BANK"];
  for (const code of educationLenders) {
    const lender = await prisma.enterpriseLender.findFirst({
      where: { code, isDeleted: false },
      select: { id: true, productsSupported: true },
    });
    if (!lender) continue;
    const products = Array.isArray(lender.productsSupported) ? [...lender.productsSupported] : [];
    if (products.includes("EDUCATION_LOAN")) continue;
    products.push("EDUCATION_LOAN");
    await lenderRegistryService.updateLender(lender.id, {
      productsSupported: products,
      modifiedBy: maker.id,
    }, "isolated-programme-configuration");
  }

  const launch: Array<{ code: string; overlay: Overlay }> = [
    { code: "CFG_PL_HDFC", overlay: { legalConstitutions: ["individual"], residencyEligibility: ["resident"], geographyStates: ["PAN_INDIA"], rateType: "fixed", benchmarkCode: "not_applicable", minRoiExact: "10.50", effectiveFrom: EFFECTIVE, reviewAt: REVIEW, remarks: `${SOURCE} HDFC Bank official Personal Loan page states fixed rates starting at 10.50%.` } },
    { code: "CFG_PL_ICICI", overlay: { legalConstitutions: ["individual"], residencyEligibility: ["resident"], geographyStates: ["PAN_INDIA"], rateType: "fixed", benchmarkCode: "not_applicable", minRoiExact: "10.25", effectiveFrom: EFFECTIVE, reviewAt: REVIEW, remarks: `${SOURCE} ICICI Bank official Personal Loan page states fixed rates starting at 10.25%.` } },
    { code: "CFG_PL_AXIS", overlay: { legalConstitutions: ["individual"], residencyEligibility: ["resident"], geographyStates: ["PAN_INDIA"], rateType: "fixed", benchmarkCode: "not_applicable", minRoiExact: "9.99", effectiveFrom: EFFECTIVE, reviewAt: REVIEW, remarks: `${SOURCE} Axis Bank official Personal Loan page states fixed rates starting at 9.99%.` } },
    { code: "CFG_PL_SBI", overlay: { legalConstitutions: ["individual"], residencyEligibility: ["resident"], geographyStates: ["PAN_INDIA"], rateType: "fixed", benchmarkCode: "not_applicable", minRoiExact: "10.00", effectiveFrom: EFFECTIVE, reviewAt: REVIEW, remarks: `${SOURCE} SBI official Personal Loan page states rates starting at 10.00% and fixed for the tenure.` } },
    { code: "CFG_PL_KOTAK", overlay: { legalConstitutions: ["individual"], residencyEligibility: ["resident"], geographyStates: ["PAN_INDIA"], rateType: "fixed", benchmarkCode: "not_applicable", minRoiExact: "9.99", effectiveFrom: EFFECTIVE, reviewAt: REVIEW, remarks: `${SOURCE} Kotak official rates table states salaried Personal Loan 9.99%–30% fixed.` } },
    { code: "CFG_PL_BAJAJ_FINANCE", overlay: { legalConstitutions: ["individual"], residencyEligibility: ["resident"], geographyStates: ["PAN_INDIA"], rateType: "fixed", benchmarkCode: "not_applicable", minRoiExact: "10.00", effectiveFrom: EFFECTIVE, reviewAt: REVIEW, remarks: `${SOURCE} Bajaj Finance official Personal Loan page states fixed rates starting at 10%.` } },
    { code: "CFG_PL_FEDERAL", overlay: { legalConstitutions: ["individual"], residencyEligibility: ["resident"], geographyStates: ["PAN_INDIA"], rateType: "fixed", benchmarkCode: "not_applicable", minRoiExact: "11.75", effectiveFrom: EFFECTIVE, reviewAt: REVIEW, remarks: `${SOURCE} Federal Bank official retail fixed-rate table states Personal Loan from 11.75%.` } },
    { code: "CFG_LAP_HDFC", overlay: { legalConstitutions: LAP_CONSTITUTIONS, residencyEligibility: ["resident"], geographyStates: ["PAN_INDIA"], rateType: "floating", benchmarkCode: "repo", minRoiExact: "9.15", maxLtvExact: "65.00", propertyCategories: ["residential", "commercial"], constructionStatuses: ["ready"], effectiveFrom: EFFECTIVE, reviewAt: REVIEW, remarks: `${SOURCE} HDFC Bank official LAP pages state floating repo-linked rates from 9.15%, funding up to 65% of market value, and residential or commercial property. A rupee minimum income is not published.` } },
    { code: "CFG_LAP_ICICI", overlay: { legalConstitutions: LAP_CONSTITUTIONS, residencyEligibility: ["resident"], geographyStates: ["PAN_INDIA"], rateType: "floating", benchmarkCode: "repo", minRoiExact: "11.35", maxLtvExact: "75.00", minCibil: 700, propertyCategories: ["residential", "commercial"], constructionStatuses: ["ready"], effectiveFrom: EFFECTIVE, reviewAt: REVIEW, remarks: `${SOURCE} ICICI Bank official LAP page states repo-linked rates from 11.35%, LTV up to 75%, residential and commercial property. A rupee minimum income is not published on the Bank page.` } },
    { code: "CFG_LAP_AXIS", overlay: { legalConstitutions: LAP_CONSTITUTIONS, residencyEligibility: ["resident"], geographyStates: ["PAN_INDIA"], rateType: "floating", benchmarkCode: "repo", minRoiExact: "9.15", maxLtvExact: "60.00", propertyCategories: ["residential", "commercial"], constructionStatuses: ["ready"], effectiveFrom: EFFECTIVE, reviewAt: REVIEW, remarks: `${SOURCE} Axis Bank official LAP pages state floating repo-linked rates from 9.15%, 40%–55% margin, and residential or commercial property. A rupee minimum income is not published.` } },
    { code: "CFG_LAP_SBI", overlay: { legalConstitutions: LAP_CONSTITUTIONS, residencyEligibility: ["resident"], geographyStates: ["PAN_INDIA"], rateType: "floating", benchmarkCode: "mclr", minRoiExact: "9.20", maxLtvExact: "65.00", minIncomeExact: "25000.00", propertyCategories: ["residential", "commercial"], constructionStatuses: ["ready"], minTenureMonths: 60, effectiveFrom: EFFECTIVE, reviewAt: REVIEW, remarks: `${SOURCE} SBI official LAP page states floating rates from 9.20%, LTV 65% up to ₹1 crore, minimum net monthly income ₹25,000, tenure 5–15 years.` } },
    { code: "CFG_LAP_BOI", overlay: { legalConstitutions: LAP_CONSTITUTIONS, residencyEligibility: ["resident"], geographyStates: ["PAN_INDIA"], rateType: "floating", benchmarkCode: "repo", minRoiExact: "10.10", propertyCategories: ["residential", "commercial"], constructionStatuses: ["ready"], effectiveFrom: EFFECTIVE, reviewAt: REVIEW, remarks: `${SOURCE} Bank of India official product page states LAP from 10.10%. A rupee minimum income is not published.` } },
    { code: "CFG_LAP_BOM", overlay: { legalConstitutions: LAP_CONSTITUTIONS, residencyEligibility: ["resident"], geographyStates: ["PAN_INDIA"], rateType: "floating", benchmarkCode: "repo", minRoiExact: "10.45", maxLtvExact: "60.00", minIncomeExact: "500000.00", incomeAssessmentMethods: ["turnover"], propertyCategories: ["residential", "commercial"], constructionStatuses: ["ready"], effectiveFrom: EFFECTIVE, reviewAt: REVIEW, remarks: `${SOURCE} Bank of Maharashtra official retail rate card states LAP from 10.45% for CIBIL 750+, 40% margin, minimum annual income ₹5 lakh, residential and commercial property.` } },
    { code: "CFG_LAP_KOTAK", overlay: { legalConstitutions: LAP_CONSTITUTIONS, residencyEligibility: ["resident"], geographyStates: ["PAN_INDIA"], rateType: "floating", benchmarkCode: "repo", minRoiExact: "9.15", maxLtvExact: "80.00", minIncomeExact: "180000.00", incomeAssessmentMethods: ["turnover"], propertyCategories: ["residential", "commercial"], constructionStatuses: ["ready"], effectiveFrom: EFFECTIVE, reviewAt: REVIEW, remarks: `${SOURCE} Kotak official pages state LAP from 9.15% floating on repo, LTV up to 80%, self-employed income above ₹1.8 lakh per annum, residential, commercial and industrial property.` } },
  ];

  const lenders = await prisma.enterpriseLender.findMany({
    where: { organizationId, isDeleted: false },
    select: { id: true, code: true, displayName: true, productsSupported: true },
  });
  const byName = new Map<string, (typeof lenders)[number]>();
  for (const lender of lenders) {
    byName.set(lender.displayName, lender);
  }
  const labelled = await prisma.enterpriseLender.findMany({
    where: { organizationId, isDeleted: false },
    select: { id: true, code: true, displayName: true, label: true, productsSupported: true },
  });
  for (const lender of labelled) {
    if (!byName.has(lender.label)) byName.set(lender.label, lender);
    if (!byName.has(lender.displayName)) byName.set(lender.displayName, lender);
  }

  for (const [name, roi] of Object.entries(UBL_ROI)) {
    const lender = byName.get(name);
    if (!lender) continue;
    const code = `CFG_UBL_${lender.code}`;
    const existing = await prisma.enterpriseLenderProgram.findFirst({
      where: { organizationId, code, isDeleted: false },
      select: { id: true },
    });
    if (existing) {
      launch.push({
        code,
        overlay: {
          legalConstitutions: BUSINESS_CONSTITUTIONS,
          residencyEligibility: ["resident"],
          geographyStates: ["PAN_INDIA"],
          minRoiExact: roi,
          effectiveFrom: EFFECTIVE,
          reviewAt: REVIEW,
          remarks: `${SOURCE} Founder-approved indicative minimum ROI ${roi}. Rate type remains blank where the lender programme does not state fixed or floating.`,
        },
      });
    } else if (Array.isArray(lender.productsSupported) && lender.productsSupported.includes("BUSINESS_LOAN_UNSECURED")) {
      await productProgrammeOperationsService.create({
        organizationId,
        actorUserId: maker.id,
        actorRole: "ADMIN",
        actorName: "isolated-programme-configuration",
        body: {
          lenderId: lender.id,
          productCode: "BUSINESS_LOAN_UNSECURED",
          code,
          label: `${name} — Unsecured Business Loan`,
          employmentTypes: ["self-employed-business"],
          legalConstitutions: BUSINESS_CONSTITUTIONS,
          residencyEligibility: ["resident"],
          propertyTypes: ["not_applicable"],
          minLoanAmountExact: "500000.00",
          maxLoanAmountExact: "50000000.00",
          minAge: 21,
          maxAge: 65,
          minCibil: 650,
          minTenureMonths: 12,
          maxTenureMonths: 60,
          minIncomeExact: "2500000.00",
          incomeAssessmentMethods: ["turnover"],
          minRoiExact: roi,
          geographyStates: ["PAN_INDIA"],
          effectiveFrom: EFFECTIVE,
          reviewAt: REVIEW,
          remarks: `${SOURCE} Founder-approved indicative minimum ROI ${roi}.`,
        },
      });
      launch.push({ code, overlay: {} });
    }
  }

  const ublRateTypes: Record<string, Overlay> = {
    CFG_UBL_HDFC: { rateType: "fixed", benchmarkCode: "not_applicable" },
    CFG_UBL_ICICI: { rateType: "fixed", benchmarkCode: "not_applicable" },
    CFG_UBL_KOTAK: { rateType: "fixed", benchmarkCode: "not_applicable" },
    CFG_UBL_AXIS: { rateType: "fixed", benchmarkCode: "not_applicable" },
    CFG_UBL_BAJAJ_FINANCE: { rateType: "fixed", benchmarkCode: "not_applicable" },
    CFG_UBL_IDFC_FIRST: { rateType: "fixed", benchmarkCode: "not_applicable" },
    CFG_UBL_INDUSIND: { rateType: "fixed", benchmarkCode: "not_applicable" },
  };
  for (const item of launch) Object.assign(item.overlay, ublRateTypes[item.code] ?? {});

  const publishCodes = new Set([
    "CFG_PL_HDFC", "CFG_PL_ICICI", "CFG_PL_AXIS", "CFG_PL_SBI", "CFG_PL_KOTAK", "CFG_PL_BAJAJ_FINANCE", "CFG_PL_FEDERAL",
    "CFG_LAP_SBI", "CFG_LAP_BOM", "CFG_LAP_KOTAK",
    "CFG_UBL_HDFC", "CFG_UBL_ICICI", "CFG_UBL_KOTAK", "CFG_UBL_AXIS", "CFG_UBL_BAJAJ_FINANCE", "CFG_UBL_IDFC_FIRST", "CFG_UBL_INDUSIND",
  ]);

  const policyIds = new Map<string, string>();
  const results: Array<Record<string, unknown>> = [];
  for (const item of launch) {
    const program = await prisma.enterpriseLenderProgram.findFirst({
      where: { organizationId, code: item.code, isDeleted: false },
      include: { lender: { select: { id: true, displayName: true, code: true } } },
    });
    if (!program || program.isLivePublished) {
      results.push({ code: item.code, status: program ? "already-published" : "missing" });
      continue;
    }
    try {
      const policyKey = `${program.lenderId}:${program.productCode}`;
      let policyVersionId = policyIds.get(policyKey);
      if (!policyVersionId && program.productCode) {
        policyVersionId = await publishPolicy({
          organizationId,
          actorUserId: checker.id,
          lenderId: program.lenderId,
          productCode: program.productCode,
          policyCode: `ISO_${program.productCode}_${program.lender.code}`.slice(0, 80),
          policyName: `${program.lender.displayName} — ${program.productCode}`,
        });
        policyIds.set(policyKey, policyVersionId);
      }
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
      const after = await prisma.enterpriseLenderProgram.findUnique({ where: { id: program.id } });
      const completeness = evaluateProgrammeCompleteness(programRecordToStructuredPayload(after as never) as never);
      let published = false;
      let publishError: string | null = null;
      if (publishCodes.has(item.code) && completeness.complete && after) {
        await productProgrammeOperationsService.submit({
          organizationId,
          actorUserId: maker.id,
          actorRole: "ADMIN",
          programId: program.id,
          actorName: "isolated-config-maker",
          expectedVersionNumber: after.versionNumber,
        });
        const submitted = await prisma.enterpriseLenderProgram.findUnique({ where: { id: program.id } });
        await productProgrammeOperationsService.approve({
          organizationId,
          actorUserId: checker.id,
          actorRole: "ADMIN",
          programId: program.id,
          actorName: "isolated-config-checker",
          approvalReason: "Launch programme approved after completeness validation.",
          expectedVersionNumber: submitted?.versionNumber,
        });
        try {
          await productProgrammeOperationsService.publish({
            organizationId,
            actorUserId: checker.id,
            actorRole: "ADMIN",
            programId: program.id,
            actorName: "isolated-config-checker",
          });
          published = true;
        } catch (error) {
          publishError = error instanceof Error ? error.message : String(error);
        }
      }
      results.push({
        code: item.code,
        complete: completeness.complete,
        missing: completeness.errors.map((error) => error.field),
        published,
        publishError,
      });
    } catch (error) {
      results.push({ code: item.code, error: error instanceof Error ? error.message : String(error) });
    }
  }

  const remaining = await prisma.enterpriseLenderProgram.findMany({
    where: {
      organizationId,
      isDeleted: false,
      isLivePublished: false,
      productCode: { in: [...PRODUCT_CODES] },
      code: { startsWith: "CFG_" },
    },
  });
  const remainingResults: Array<Record<string, unknown>> = [];
  for (const program of remaining) {
    if (launch.some((item) => item.code === program.code)) continue;
    const constitutions =
      program.productCode === "PERSONAL_LOAN" || program.productCode === "EDUCATION_LOAN"
        ? ["individual"]
        : program.productCode === "LAP"
          ? LAP_CONSTITUTIONS
          : BUSINESS_CONSTITUTIONS;
    const residency = Array.isArray(program.residencyEligibility) && program.residencyEligibility.length > 0
      ? program.residencyEligibility
      : ["resident"];
    try {
      await productProgrammeOperationsService.update({
        organizationId,
        actorUserId: maker.id,
        actorRole: "ADMIN",
        actorName: "isolated-programme-configuration",
        programId: program.id,
        body: payloadBody(program, {
          legalConstitutions: Array.isArray(program.legalConstitutions) && program.legalConstitutions.length > 0
            ? program.legalConstitutions
            : constitutions,
          residencyEligibility: residency,
          geographyStates: Array.isArray(program.eligibleStates) ? program.eligibleStates : [],
          effectiveFrom: program.effectiveFrom
            ? new Date(program.effectiveFrom).toISOString().slice(0, 10)
            : EFFECTIVE,
          reviewAt: program.reviewAt
            ? new Date(program.reviewAt).toISOString().slice(0, 10)
            : REVIEW,
        }, program.lockVersion ?? 1),
      });
      remainingResults.push({ code: program.code, status: "draft-governance-applied" });
    } catch (error) {
      remainingResults.push({ code: program.code, error: error instanceof Error ? error.message : String(error) });
    }
  }

  const summary = {
    reviewDateCheck: addDays(EFFECTIVE, 365),
    results,
    remainingDrafts: remainingResults.length,
    remainingErrors: remainingResults.filter((row) => row.error),
    published: results.filter((row) => row.published).map((row) => row.code),
    exceptions: results.filter((row) => !row.published),
  };
  writeFileSync(
    "docs/governed-customer-journey-release/LAUNCH-ACTIVATION-RESULT.json",
    JSON.stringify(summary, null, 2),
  );
  console.log(JSON.stringify({ published: summary.published, attempted: results.length }));
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.stack ?? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
