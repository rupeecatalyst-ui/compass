/**
 * Idempotent isolated programme configuration.
 * Writes only management-approved common requirements and the approved
 * Unsecured Business Loan indicative minimum ROI. Does not publish.
 * Refuses every database except the isolated certification cluster.
 */
import { writeFileSync } from "node:fs";
import { prisma } from "../server/lib/prisma";
import { productProgrammeOperationsService } from "../server/services/product-programme-operations/programme.service";
import { evaluateProgrammeCompleteness } from "../src/lib/product-programme-operations/completeness";
import { programRecordToStructuredPayload } from "../src/lib/product-programme-operations/to-registry-input";
import { resolvePilotOrganizationId } from "../server/repositories/ecm/organization.repository";
import { resolveEdieCertifiedChecklist } from "../src/lib/edie-certified/resolve-checklist";
import { tryResolveEdieProductRef } from "../src/lib/edie-certified/resolve-context";
import type { EdieCustomerCategory } from "../src/types/edie-certified-rules";
import type { AdditionalEligibilityFilters } from "../src/lib/product-programme-operations/additional-eligibility-filters/types";

const SOURCE =
  "Management-approved indicative commercial input, 19 December 2026. Not a lender-confirmed sanction rate. Missing lender-specific policy was left blank.";

const UBL_INDICATIVE_ROI: Record<string, string> = {
  HDFC: "13.00",
  FEDERAL: "13.00",
  KOTAK: "13.50",
  ICICI: "14.00",
  AXIS: "14.00",
  LT_FINANCE: "15.00",
  TATA_CAPITAL: "15.00",
  IDFC_FIRST: "15.00",
  POONAWALLA: "15.00",
  INDUSIND: "15.00",
  BAJAJ_FINANCE: "16.00",
  HDB_FINANCIAL: "16.00",
  HERO_FINCORP: "16.00",
};

const UBL_APPROVED_NAMES = [
  "HDFC Bank",
  "Federal Bank",
  "Kotak Mahindra Bank",
  "ICICI Bank",
  "Axis Bank",
  "L&T Finance",
  "Tata Capital",
  "IDFC FIRST Bank",
  "Aditya Birla Capital",
  "Poonawalla Fincorp",
  "IndusInd Bank",
  "Bajaj Finance",
  "HDB Financial Services",
  "Hero FinCorp",
  "U GRO Capital",
  "FlexiLoans",
  "Godrej Capital",
  "Lendingkart",
  "Indifi",
  "NeoGrowth",
];

type Draft = Record<string, unknown>;

function vintageFilter(fieldId: string, months: number): AdditionalEligibilityFilters {
  return {
    version: 1,
    root: {
      kind: "group",
      id: `${fieldId}-root`,
      combinator: "AND",
      children: [{
        kind: "predicate",
        id: `${fieldId}-min`,
        fieldId,
        operator: "GREATER_THAN_OR_EQUAL",
        value: months,
      }],
    },
  };
}

function experienceFilters(): AdditionalEligibilityFilters {
  return {
    version: 1,
    root: {
      kind: "group",
      id: "pl-experience-root",
      combinator: "AND",
      children: [
        {
          kind: "predicate",
          id: "pl-total-experience",
          fieldId: "totalWorkExperienceMonths",
          operator: "GREATER_THAN_OR_EQUAL",
          value: 24,
        },
        {
          kind: "predicate",
          id: "pl-current-organisation",
          fieldId: "currentOrganisationExperienceMonths",
          operator: "GREATER_THAN_OR_EQUAL",
          value: 12,
        },
      ],
    },
  };
}

function educationVintageFilter(): AdditionalEligibilityFilters {
  return {
    version: 1,
    root: {
      kind: "group",
      id: "el-vintage-root",
      combinator: "OR",
      children: [
        {
          kind: "predicate",
          id: "el-salaried",
          fieldId: "employment",
          operator: "EQUALS",
          value: "salaried",
        },
        {
          kind: "predicate",
          id: "el-vintage",
          fieldId: "businessVintageMonths",
          operator: "GREATER_THAN_OR_EQUAL",
          value: 24,
        },
      ],
    },
  };
}

function edieDocumentTypeIds(productCode: string, categories: EdieCustomerCategory[]): string[] {
  const resolved = tryResolveEdieProductRef(productCode);
  if (!resolved.ok) return [];
  const ids = new Set<string>();
  for (const customerCategory of categories) {
    const checklist = resolveEdieCertifiedChecklist({
      productRef: resolved.productRef,
      customerCategory,
      transactionType: "fresh",
      workflowStage: "login",
      constitution: customerCategory === "company" ? "private_limited" : "individual",
    });
    for (const item of checklist.items) {
      if (item.mandatory || item.critical) ids.add(item.typeRef);
    }
  }
  return [...ids];
}

function assertIsolatedDatabase(): void {
  const url = process.env.DATABASE_URL ?? "";
  if (!url.includes("127.0.0.1:51081") || /supabase|pooler|hostinger|rupeecatalyst|amazonaws/i.test(url)) {
    throw new Error("Refusing to configure programmes outside the isolated certification database.");
  }
}

function supports(products: unknown, code: string): boolean {
  return Array.isArray(products) && products.includes(code);
}

function baseDraft(input: {
  lenderId: string;
  productCode: string;
  code: string;
  label: string;
  employmentTypes: string[];
  minLoan: string;
  maxLoan: string;
  minAge: number | null;
  maxAge: number | null;
  minCibil: number | null;
  minTenure: number | null;
  maxTenure: number | null;
  minIncome: string | null;
  incomeMethods: string[];
  maxDbr: string | null;
  maxLtv: string | null;
  minRoi: string | null;
  propertyCategories: string[];
  propertyTypes: string[];
  filters: unknown;
  documents: string[];
}): Draft {
  return {
    lenderId: input.lenderId,
    productCode: input.productCode,
    code: input.code,
    label: input.label,
    employmentTypes: input.employmentTypes,
    legalConstitutions: [],
    residencyEligibility: [],
    propertyTypes: input.propertyTypes,
    propertyCategories: input.propertyCategories,
    constructionStatuses: [],
    transactionTypes: [],
    geographyStates: [],
    geographyCities: [],
    minCibil: input.minCibil,
    minAge: input.minAge,
    maxAge: input.maxAge,
    incomeAssessmentMethods: input.incomeMethods,
    minTenureMonths: input.minTenure,
    maxTenureMonths: input.maxTenure,
    minLoanAmountExact: input.minLoan,
    maxLoanAmountExact: input.maxLoan,
    minIncomeExact: input.minIncome,
    minRoiExact: input.minRoi,
    maxRoiExact: null,
    maxDbrExact: input.maxDbr,
    maxLtvExact: input.maxLtv,
    rateType: null,
    benchmarkCode: null,
    requiredDocumentTypeIds: input.documents,
    policyVersionId: null,
    effectiveFrom: null,
    reviewAt: null,
    remarks: SOURCE,
    additionalEligibilityFilters: input.filters,
  };
}

async function upsertDraft(input: {
  organizationId: string;
  actorUserId: string;
  draft: Draft;
}): Promise<"created" | "updated" | "unchanged" | "skipped-published"> {
  const existing = await prisma.enterpriseLenderProgram.findFirst({
    where: { organizationId: input.organizationId, code: String(input.draft.code), isDeleted: false },
  });
  if (existing?.isLivePublished) return "skipped-published";
  if (!existing) {
    await productProgrammeOperationsService.create({
      organizationId: input.organizationId,
      actorUserId: input.actorUserId,
      actorRole: "ADMIN",
      actorName: "isolated-programme-configuration",
      body: input.draft,
    });
    return "created";
  }
  await productProgrammeOperationsService.update({
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
    actorRole: "ADMIN",
    actorName: "isolated-programme-configuration",
    programId: existing.id,
    body: { ...input.draft, expectedLockVersion: existing.lockVersion },
  });
  return "updated";
}

async function main() {
  assertIsolatedDatabase();
  const organizationId = await resolvePilotOrganizationId();
  const actor = await prisma.user.findFirst({
    where: { isActive: true, role: "ADMIN" },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  if (!actor) throw new Error("No active isolated administrator is available.");

  const lenders = await prisma.enterpriseLender.findMany({
    where: { organizationId, isDeleted: false },
    select: { id: true, code: true, displayName: true, productsSupported: true },
  });

  const counts = { created: 0, updated: 0, unchanged: 0, skippedPublished: 0 };
  const exceptions: string[] = [];

  for (const name of UBL_APPROVED_NAMES) {
    const match = lenders.find((lender) => lender.displayName === name);
    if (!match) exceptions.push(`Unsecured Business Loan lender identity is absent from the isolated lender registry: ${name}.`);
    else if (!supports(match.productsSupported, "BUSINESS_LOAN_UNSECURED")) {
      exceptions.push(`Unsecured Business Loan is not mapped on the existing lender identity: ${name}.`);
    }
  }
  exceptions.push("Kinara Capital is held pending management review and was not configured.");
  exceptions.push("Aditya Birla Capital was matched only if an existing lender display name is exactly that name. Aditya Birla Finance was not substituted.");
  exceptions.push("Godrej Housing Finance was not substituted for Godrej Capital.");

  const jobs: Array<{ lenderId: string; lenderName: string; draft: Draft }> = [];
  for (const lender of lenders) {
    const products = lender.productsSupported;
    if (supports(products, "PERSONAL_LOAN")) {
      jobs.push({
        lenderId: lender.id,
        lenderName: lender.displayName,
        draft: baseDraft({
          lenderId: lender.id,
          productCode: "PERSONAL_LOAN",
          code: `CFG_PL_${lender.code}`,
          label: `${lender.displayName} — Personal Loan`,
          employmentTypes: ["salaried"],
          minLoan: "300000.00",
          maxLoan: "10000000.00",
          minAge: 21,
          maxAge: 60,
          minCibil: 650,
          minTenure: 12,
          maxTenure: 84,
          minIncome: "25000.00",
          incomeMethods: ["salary"],
          maxDbr: "70.00",
          maxLtv: null,
          minRoi: null,
          propertyCategories: [],
          propertyTypes: ["not_applicable"],
          filters: experienceFilters(),
          documents: edieDocumentTypeIds("PERSONAL_LOAN", ["salaried"]),
        }),
      });
    }
    if (supports(products, "LAP")) {
      jobs.push({
        lenderId: lender.id,
        lenderName: lender.displayName,
        draft: baseDraft({
          lenderId: lender.id,
          productCode: "LAP",
          code: `CFG_LAP_${lender.code}`,
          label: `${lender.displayName} — Loan Against Property`,
          employmentTypes: ["self-employed-professional", "self-employed-business"],
          minLoan: "2500000.00",
          maxLoan: "1000000000.00",
          minAge: 21,
          maxAge: 70,
          minCibil: 650,
          minTenure: 36,
          maxTenure: 180,
          minIncome: null,
          incomeMethods: ["turnover"],
          maxDbr: null,
          maxLtv: "75.00",
          minRoi: null,
          propertyCategories: ["residential"],
          propertyTypes: [],
          filters: vintageFilter("businessVintageMonths", 24),
          documents: edieDocumentTypeIds("LAP", ["self_employed"]),
        }),
      });
    }
    if (supports(products, "BUSINESS_LOAN_UNSECURED")) {
      jobs.push({
        lenderId: lender.id,
        lenderName: lender.displayName,
        draft: baseDraft({
          lenderId: lender.id,
          productCode: "BUSINESS_LOAN_UNSECURED",
          code: `CFG_UBL_${lender.code}`,
          label: `${lender.displayName} — Unsecured Business Loan`,
          employmentTypes: ["self-employed-business"],
          minLoan: "500000.00",
          maxLoan: "50000000.00",
          minAge: 21,
          maxAge: 65,
          minCibil: 650,
          minTenure: 12,
          maxTenure: 60,
          minIncome: "2500000.00",
          incomeMethods: ["turnover"],
          maxDbr: null,
          maxLtv: null,
          minRoi: UBL_INDICATIVE_ROI[lender.code] ?? null,
          propertyCategories: [],
          propertyTypes: ["not_applicable"],
          filters: vintageFilter("businessVintageMonths", 36),
          documents: edieDocumentTypeIds("BUSINESS_LOAN_UNSECURED", ["self_employed", "company"]),
        }),
      });
    }
    if (supports(products, "EDUCATION_LOAN")) {
      jobs.push({
        lenderId: lender.id,
        lenderName: lender.displayName,
        draft: baseDraft({
          lenderId: lender.id,
          productCode: "EDUCATION_LOAN",
          code: `CFG_EL_SECURED_${lender.code}`,
          label: `${lender.displayName} — Education Loan — secured`,
          employmentTypes: ["salaried", "self-employed-professional", "self-employed-business"],
          minLoan: "500000.00",
          maxLoan: "30000000.00",
          minAge: 21,
          maxAge: 70,
          minCibil: 650,
          minTenure: null,
          maxTenure: 180,
          minIncome: null,
          incomeMethods: ["salary", "turnover"],
          maxDbr: null,
          maxLtv: "75.00",
          minRoi: null,
          propertyCategories: ["residential"],
          propertyTypes: [],
          filters: educationVintageFilter(),
          documents: edieDocumentTypeIds("EDUCATION_LOAN", ["salaried", "self_employed"]),
        }),
      });
    }
    for (const productCode of ["WORKING_CAPITAL_SECURED", "WORKING_CAPITAL_UNSECURED"] as const) {
      if (!supports(products, productCode)) continue;
      jobs.push({
        lenderId: lender.id,
        lenderName: lender.displayName,
        draft: baseDraft({
          lenderId: lender.id,
          productCode,
          code: `CFG_${productCode}_${lender.code}`,
          label: `${lender.displayName} — ${productCode === "WORKING_CAPITAL_SECURED" ? "Working Capital Secured" : "Working Capital Unsecured"}`,
          employmentTypes: ["self-employed-business"],
          minLoan: "2500000.00",
          maxLoan: "1000000000.00",
          minAge: null,
          maxAge: null,
          minCibil: null,
          minTenure: null,
          maxTenure: null,
          minIncome: null,
          incomeMethods: ["turnover"],
          maxDbr: null,
          maxLtv: null,
          minRoi: null,
          propertyCategories: productCode === "WORKING_CAPITAL_SECURED" ? ["residential"] : [],
          propertyTypes: productCode === "WORKING_CAPITAL_UNSECURED" ? ["not_applicable"] : [],
          filters: vintageFilter("businessVintageMonths", 36),
          documents: [],
        }),
      });
    }
  }

  for (const job of jobs) {
    const result = await upsertDraft({ organizationId, actorUserId: actor.id, draft: job.draft });
    if (result === "created") counts.created += 1;
    else if (result === "updated") counts.updated += 1;
    else if (result === "unchanged") counts.unchanged += 1;
    else counts.skippedPublished += 1;
  }

  const configured = await prisma.enterpriseLenderProgram.findMany({
    where: { organizationId, isDeleted: false, code: { startsWith: "CFG_" } },
    include: { lender: { select: { displayName: true } } },
    orderBy: [{ productCode: "asc" }, { code: "asc" }],
  });

  const incomplete = configured.map((row) => {
    const payload = programRecordToStructuredPayload(row as never);
    const completeness = evaluateProgrammeCompleteness(payload as never);
    return {
      lender: row.lender.displayName,
      product: row.productCode,
      code: row.code,
      roi: row.minRoiExact?.toString() ?? null,
      complete: completeness.complete,
      missing: completeness.errors.map((error) => error.field),
    };
  });

  const byProduct: Record<string, { drafts: number; complete: number; published: number }> = {};
  for (const row of configured) {
    const product = row.productCode ?? "unknown";
    byProduct[product] ??= { drafts: 0, complete: 0, published: 0 };
    byProduct[product].drafts += 1;
    if (row.completenessState === "complete") byProduct[product].complete += 1;
    if (row.isLivePublished) byProduct[product].published += 1;
  }

  const commonMissing = [
    "Legal constitution was not approved as a universal list.",
    "Residency was not approved as a universal list.",
    "Geography was not approved.",
    "Rate type and benchmark were not approved.",
    "A published policy version was not approved for these products.",
    "Required document types were not approved as a lender programme overlay.",
    "Effective date and review date were not approved.",
    "Personal Loan, LAP, Education Loan and Working Capital have no approved minimum ROI.",
    "LAP 80% LTV applies only where a lender permits it. No lender permission was supplied, so 75% was stored.",
    "LAP commercial property is not an accepted programme property category in the existing controlled master.",
    "LAP construction status was not approved.",
    "Education Loan minimum tenure is lender-specific and was left blank.",
    "Education Loan self-employed vintage of 2 years was not stored as a filter, because the same programme also covers salaried applicants.",
    "A second Education Loan programme for the unsecured profile cannot be created for the same lender while the secured programme uses the same employment category. The existing uniqueness rule rejected that second record.",
    "Working Capital age, tenure, CIBIL, turnover, DBR, LTV and ROI are lender-specific and were left blank.",
    "Working Capital secured LTV was not given a universal value.",
    "Personal Loan experience and LAP, Unsecured Business Loan, Education Loan and Working Capital vintage minima are stored as additional eligibility filters on the existing programme records.",
    "Working Capital has no EDIE Phase 1 certified document checklist, so a programme document overlay was not invented.",
    "Published Credit and Risk policy versions exist only for Home Loan. The five newer products have no published policy version to attach.",
    "Active lender recommendation categories exist for 9 lenders. Most five-product lenders have no active category, which publication requires.",
    "Home Loan Balance Transfer minimum ROI differs from the corresponding Home Loan programme for Bank of India, Bank of Maharashtra and HSBC. Those published rates were left unchanged because a balance-transfer difference may be a product-specific condition.",
  ];

  const report = {
    counts,
    configured: configured.length,
    byProduct,
    complete: incomplete.filter((row) => row.complete).length,
    exceptions: [...exceptions, ...commonMissing],
    programmes: incomplete,
  };
  writeFileSync(
    "docs/governed-customer-journey-release/COMMERCIAL-CONFIGURATION-RESULT.json",
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify({ counts, configured: configured.length, byProduct, complete: report.complete, exceptionCount: report.exceptions.length }));
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
