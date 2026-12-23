/**
 * Isolated Mandate 02 synthetic masters for the five launch products.
 * Refuses any database other than local c1_journey_cert.
 */
import { prisma } from "../server/lib/prisma";
import { resolvePilotOrganizationId } from "../server/repositories/ecm/organization.repository";
import { buildIdcJourneyDraft } from "../server/services/compass-customer-gateway/compass-journey-config.service";
import {
  previewProductJourney,
  publishProductJourney,
  saveProductJourneyDraft,
  setProductJourneyPublicEnabled,
} from "../src/lib/product-journey/publication";

const LAUNCH_PRODUCTS = [
  { code: "HOME_LOAN", label: "Home Loan", secured: true, roi: 8.45, tenure: 240 },
  { code: "HOME_LOAN_BT", label: "Home Loan Balance Transfer", secured: true, roi: 8.35, tenure: 240 },
  { code: "PERSONAL_LOAN", label: "Personal Loan", secured: false, roi: 11.25, tenure: 60 },
  { code: "LAP", label: "Loan Against Property", secured: true, roi: 9.15, tenure: 180 },
  { code: "BUSINESS_LOAN_UNSECURED", label: "Unsecured Business Loan", secured: false, roi: 14.5, tenure: 48 },
] as const;

function assertIsolatedDatabase(): void {
  const url = process.env.DATABASE_URL ?? "";
  if (!url.includes("127.0.0.1:51081") || /supabase|pooler|hostinger|rupeecatalyst|amazonaws/i.test(url)) {
    throw new Error("Refusing to seed outside the isolated certification database.");
  }
}

async function main() {
  assertIsolatedDatabase();
  const organizationId = await resolvePilotOrganizationId();
  const actor = "mandate-02-isolated-seed";

  const category = await prisma.enterpriseProductCategory.upsert({
    where: { organizationId_code: { organizationId, code: "M02_LOANS" } },
    update: { status: "active", enabled: true, modifiedBy: actor },
    create: {
      organizationId,
      code: "M02_LOANS",
      label: "Mandate 02 Loans",
      status: "active",
      enabled: true,
      createdBy: actor,
      modifiedBy: actor,
    },
  });
  const group = await prisma.enterpriseProductGroup.upsert({
    where: { organizationId_code: { organizationId, code: "M02_RETAIL" } },
    update: { status: "active", enabled: true, categoryId: category.id, modifiedBy: actor },
    create: {
      organizationId,
      categoryId: category.id,
      code: "M02_RETAIL",
      label: "Mandate 02 Retail",
      status: "active",
      enabled: true,
      createdBy: actor,
      modifiedBy: actor,
    },
  });

  const products = [];
  for (const product of LAUNCH_PRODUCTS) {
    const row = await prisma.enterpriseProduct.upsert({
      where: { organizationId_code: { organizationId, code: product.code } },
      update: {
        label: product.label,
        status: "active",
        enabled: true,
        lifecycleStatus: "published",
        operationalStatus: "active",
        isSecured: product.secured,
        modifiedBy: actor,
      },
      create: {
        organizationId,
        categoryId: category.id,
        groupId: group.id,
        code: product.code,
        label: product.label,
        status: "active",
        enabled: true,
        lifecycleStatus: "published",
        operationalStatus: "active",
        isSecured: product.secured,
        createdBy: actor,
        modifiedBy: actor,
      },
    });
    products.push(row);
  }

  const lenderCategory = await prisma.enterpriseLenderCategory.upsert({
    where: { organizationId_code: { organizationId, code: "M02_BANK" } },
    update: { status: "active", enabled: true, modifiedBy: actor },
    create: {
      organizationId,
      code: "M02_BANK",
      label: "Mandate 02 Bank",
      status: "active",
      enabled: true,
      createdBy: actor,
      modifiedBy: actor,
    },
  });

  const lender = await prisma.enterpriseLender.upsert({
    where: { organizationId_code: { organizationId, code: "M02LND001" } },
    update: {
      label: "Cert Synthetic Bank",
      displayName: "Cert Synthetic Bank",
      status: "active",
      enabled: true,
      lifecycleStatus: "active",
      operationalStatus: "active",
      modifiedBy: actor,
    },
    create: {
      organizationId,
      categoryId: lenderCategory.id,
      code: "M02LND001",
      label: "Cert Synthetic Bank",
      displayName: "Cert Synthetic Bank",
      legalName: "Cert Synthetic Bank Limited",
      institutionCategory: "bank",
      classification: "private_sector_bank",
      status: "active",
      enabled: true,
      lifecycleStatus: "active",
      operationalStatus: "active",
      panIndia: true,
      createdBy: actor,
      modifiedBy: actor,
    },
  });

  for (const product of LAUNCH_PRODUCTS) {
    const productRow = products.find((row) => row.code === product.code);
    const lineageId = `m02-${product.code.toLowerCase()}`;
    const existing = await prisma.enterpriseLenderProgram.findFirst({
      where: { organizationId, lineageId, versionNumber: 1 },
    });
    const data = {
      organizationId,
      lenderId: lender.id,
      productId: productRow?.id,
      productCode: product.code,
      code: `M02-${product.code}`,
      label: `${product.label} Cert Programme`,
      roiPercent: product.roi,
      minRoiPercent: product.roi,
      maxTenureMonths: product.tenure,
      minIncomeAmount: 25000,
      minCibil: null,
      maxFoirPercent: 55,
      lifecycleStatus: "active" as const,
      status: "active" as const,
      enabled: true,
      lineageId,
      versionNumber: 1,
      completenessState: "complete" as const,
      publicationState: "published" as const,
      isLivePublished: true,
      employmentTypes: ["salaried", "self-employed"],
      createdBy: actor,
      modifiedBy: actor,
    };
    if (existing) {
      await prisma.enterpriseLenderProgram.update({ where: { id: existing.id }, data });
    } else {
      await prisma.enterpriseLenderProgram.create({ data });
    }
  }

  const journeyResults = [];
  for (const product of LAUNCH_PRODUCTS) {
    const draft = await buildIdcJourneyDraft(product.code, organizationId);
    await saveProductJourneyDraft(organizationId, { ...draft, publiclyEnabled: true, previewed: false }, actor);
    const preview = await previewProductJourney(organizationId, product.code, {}, actor);
    if (!preview.ok) {
      journeyResults.push({ product: product.code, published: false, errors: preview.errors });
      continue;
    }
    const published = await publishProductJourney(organizationId, product.code, actor);
    if (!published.ok) {
      journeyResults.push({ product: product.code, published: false, errors: published.errors });
      continue;
    }
    await setProductJourneyPublicEnabled(organizationId, product.code, true, actor);
    journeyResults.push({ product: product.code, published: true, version: published.version });
  }

  const inventory = {
    products: await prisma.enterpriseProduct.count({ where: { organizationId, isDeleted: false } }),
    lenders: await prisma.enterpriseLender.count({ where: { organizationId, isDeleted: false } }),
    programs: await prisma.enterpriseLenderProgram.count({
      where: { organizationId, isDeleted: false, isLivePublished: true },
    }),
    journeys: journeyResults,
  };
  console.log(JSON.stringify(inventory));
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
