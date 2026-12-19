/**
 * Isolated publication of the five approved customer journeys.
 * Does not publish lender programmes. Refuses non-isolated databases.
 */
import { prisma } from "../server/lib/prisma";
import { resolvePilotOrganizationId } from "../server/repositories/ecm/organization.repository";
import {
  previewProductJourney,
  publishProductJourney,
  saveProductJourneyDraft,
  setProductJourneyPublicEnabled,
} from "../src/lib/product-journey/publication";
import { personalLoanJourneyDraft } from "../src/lib/governed-customer-questionnaire/personal-loan-draft";
import { lapJourneyDraft } from "../src/lib/governed-customer-questionnaire/lap-draft";
import { unsecuredBusinessLoanJourneyDraft } from "../src/lib/governed-customer-questionnaire/unsecured-business-loan-draft";
import { educationLoanJourneyDraft } from "../src/lib/governed-customer-questionnaire/education-loan-draft";
import { workingCapitalJourneyDraft } from "../src/lib/governed-customer-questionnaire/working-capital-draft";

function assertIsolatedDatabase(): void {
  const url = process.env.DATABASE_URL ?? "";
  if (!url.includes("127.0.0.1:51081") || /supabase|pooler|hostinger|rupeecatalyst|amazonaws/i.test(url)) {
    throw new Error("Refusing to publish journeys outside the isolated certification database.");
  }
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

  const drafts = [
    personalLoanJourneyDraft(),
    lapJourneyDraft(),
    unsecuredBusinessLoanJourneyDraft(),
    educationLoanJourneyDraft(),
    workingCapitalJourneyDraft(),
  ];

  const results = [];
  for (const draft of drafts) {
    const saved = { ...draft, publiclyEnabled: true, previewed: false };
    await saveProductJourneyDraft(organizationId, saved, actor.id);
    const preview = await previewProductJourney(organizationId, draft.productCode, {}, actor.id);
    if (!preview.ok) {
      results.push({ product: draft.productCode, published: false, errors: preview.errors });
      continue;
    }
    const published = await publishProductJourney(organizationId, draft.productCode, actor.id);
    if (!published.ok) {
      results.push({ product: draft.productCode, published: false, errors: published.errors });
      continue;
    }
    await setProductJourneyPublicEnabled(organizationId, draft.productCode, true, actor.id);
    results.push({ product: draft.productCode, published: true, version: published.version });
  }
  console.log(JSON.stringify(results));
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
