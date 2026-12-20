/**
 * Isolated Education Loan draft expansion.
 * Creates unpublished drafts only. Does not invent minimum tenure or income.
 */
import { prisma } from "../server/lib/prisma";
import { productProgrammeOperationsService } from "../server/services/product-programme-operations/programme.service";
import { resolvePilotOrganizationId } from "../server/repositories/ecm/organization.repository";
import { resolveEdieCertifiedChecklist } from "../src/lib/edie-certified/resolve-checklist";
import { tryResolveEdieProductRef } from "../src/lib/edie-certified/resolve-context";

const EFFECTIVE = "2026-12-19";
const REVIEW = "2027-12-19";

const DRAFTS: Array<{
  code: string;
  roi: string | null;
  rateType: string | null;
  benchmark: string | null;
  remark: string;
}> = [
  { code: "SBI", roi: "9.65", rateType: "floating", benchmark: "eblr", remark: "SBI official Student Loan page states secured rates from 9.65% for loans above ₹7.50 lakh, floating on EBR. Minimum tenure and minimum income are not published." },
  { code: "BOB", roi: "8.90", rateType: "floating", benchmark: null, remark: "Bank of Baroda official study-in-India starting rate reconstructed as BRLLR+0.25. BRLLR is not a controlled programme benchmark, so benchmark was left blank. Minimum tenure and minimum income are not published." },
  { code: "CANARA", roi: "10.35", rateType: "floating", benchmark: null, remark: "Canara Bank official Vidya Sagar page states rates from 10.35% above ₹7.50 lakh. RLLR is not a controlled programme benchmark, so benchmark was left blank. Minimum tenure and minimum income are not published." },
  { code: "PNB", roi: "7.10", rateType: null, benchmark: null, remark: "PNB official Digital Education Loan page states ROI starting 7.10. Rate type, minimum tenure and minimum income are not published." },
  { code: "HDFC_CREDILA", roi: "9.95", rateType: "floating", benchmark: null, remark: "Credila official page states secured floating rates from 9.95%. CBLR is not a controlled programme benchmark, so benchmark was left blank. Unsecured Credila cannot coexist under current employment-family uniqueness. Minimum tenure and minimum income are not published." },
  { code: "UNION", roi: null, rateType: null, benchmark: null, remark: "Union Bank of India Education Loan coverage expanded. A clean official minimum ROI was not captured, so ROI was left blank." },
  { code: "BOI", roi: null, rateType: null, benchmark: null, remark: "Bank of India Education Loan coverage expanded. Institution ROI was not stored without a confirmed official minimum." },
  { code: "INDIAN_BANK", roi: null, rateType: null, benchmark: null, remark: "Indian Bank Education Loan coverage expanded. Institution ROI was not stored without a confirmed official minimum." },
];

function documents(): string[] {
  const resolved = tryResolveEdieProductRef("EDUCATION_LOAN");
  if (!resolved.ok) return [];
  const ids = new Set<string>();
  for (const customerCategory of ["salaried", "self_employed"] as const) {
    const checklist = resolveEdieCertifiedChecklist({
      productRef: resolved.productRef,
      customerCategory,
      transactionType: "fresh",
      workflowStage: "login",
      constitution: "individual",
    });
    for (const item of checklist.items) {
      if (item.mandatory || item.critical) ids.add(item.typeRef);
    }
  }
  return [...ids];
}

async function main() {
  const url = process.env.DATABASE_URL ?? "";
  if (!url.includes("127.0.0.1:51081") || /supabase|pooler|hostinger|rupeecatalyst|amazonaws/i.test(url)) {
    throw new Error("Refusing to configure programmes outside the isolated certification database.");
  }
  const organizationId = await resolvePilotOrganizationId();
  const maker = await prisma.user.findUnique({
    where: { email: "isolated-config-maker@example.com" },
    select: { id: true },
  });
  if (!maker) throw new Error("Isolated maker is required.");
  const docs = documents();
  const created: string[] = [];
  for (const draft of DRAFTS) {
    const lender = await prisma.enterpriseLender.findFirst({
      where: { organizationId, code: draft.code, isDeleted: false },
      select: { id: true, displayName: true },
    });
    if (!lender) continue;
    const code = `CFG_EL_SECURED_${draft.code}`;
    const existing = await prisma.enterpriseLenderProgram.findFirst({
      where: { organizationId, code, isDeleted: false },
      select: { id: true },
    });
    if (existing) continue;
    await productProgrammeOperationsService.create({
      organizationId,
      actorUserId: maker.id,
      actorRole: "ADMIN",
      actorName: "isolated-programme-configuration",
      body: {
        lenderId: lender.id,
        productCode: "EDUCATION_LOAN",
        code,
        label: `${lender.displayName} — Education Loan — secured`,
        employmentTypes: ["salaried", "self-employed-professional", "self-employed-business"],
        legalConstitutions: ["individual"],
        residencyEligibility: ["resident"],
        propertyCategories: ["residential"],
        constructionStatuses: ["ready"],
        minLoanAmountExact: "500000.00",
        maxLoanAmountExact: "30000000.00",
        minAge: 21,
        maxAge: 70,
        minCibil: 650,
        maxTenureMonths: 180,
        maxLtvExact: "75.00",
        minRoiExact: draft.roi,
        rateType: draft.rateType,
        benchmarkCode: draft.benchmark,
        incomeAssessmentMethods: ["salary", "turnover"],
        requiredDocumentTypeIds: docs,
        geographyStates: ["PAN_INDIA"],
        effectiveFrom: EFFECTIVE,
        reviewAt: REVIEW,
        remarks: `${draft.remark} Draft only. Not published.`,
      },
    });
    created.push(code);
  }
  console.log(JSON.stringify({ created, documents: docs.length }));
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.stack ?? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
