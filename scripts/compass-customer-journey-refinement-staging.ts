/**
 * Publishes the Founder-approved COMPASS customer journey refinement on isolated staging.
 * Dry run by default. Pass --publish to save, preview and publish.
 */
import { readFileSync } from "node:fs";
import { prisma } from "../server/lib/prisma";
import { resolvePilotOrganizationId } from "../server/repositories/ecm/organization.repository";
import {
  CUSTOMER_JOURNEY_REFINEMENT_SOURCE,
  refineCustomerJourneyFields,
  refineCustomerJourneyStages,
} from "../src/lib/product-journey/customer-journey-refinement";
import {
  previewProductJourney,
  publishProductJourney,
  resolvePublishedJourney,
  saveProductJourneyDraft,
  setProductJourneyPublicEnabled,
  validateJourneyDraft,
  type JourneyDraft,
} from "../src/lib/product-journey/publication";

const PRODUCTS = ["HOME_LOAN", "HOME_LOAN_BT", "LAP", "PERSONAL_LOAN", "BUSINESS_LOAN_UNSECURED"];

function loadEnv(path: string): Record<string, string> {
  const map: Record<string, string> = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    if (!line || line.startsWith("#") || !line.includes("=")) continue;
    const i = line.indexOf("=");
    map[line.slice(0, i)] = line.slice(i + 1);
  }
  return map;
}

function assertStagingDatabase(): void {
  const url = process.env.DATABASE_URL ?? "";
  if (!url.includes("amdmwmqtwqxgjqwkosam") || url.includes("unpjfzvlokovobxgvazo") || url.includes("ojyghxvguglqwysgkztq")) {
    throw new Error("Refusing to republish journeys outside isolated staging.");
  }
}

async function main() {
  const publish = process.argv.includes("--publish");
  const secrets = process.env.C1_STAGING_DB_ENV;
  if (!secrets) throw new Error("Set C1_STAGING_DB_ENV to the staging database environment file.");
  const staging = loadEnv(secrets);
  process.env.DATABASE_URL = staging.DATABASE_URL;
  if (staging.DIRECT_URL) process.env.DIRECT_URL = staging.DIRECT_URL;
  assertStagingDatabase();

  const organizationId = await resolvePilotOrganizationId();
  const actor = await prisma.user.findFirst({
    where: { isActive: true, role: { in: ["SUPER_ADMIN", "ADMIN"] } },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  if (!actor) throw new Error("No active staging administrator is available.");

  const drafts: JourneyDraft[] = [];
  for (const productCode of PRODUCTS) {
    const published = await resolvePublishedJourney(organizationId, productCode, null);
    if (!published) throw new Error(`NO_PUBLISHED_JOURNEY:${productCode}`);
    if (published.sourceReference === CUSTOMER_JOURNEY_REFINEMENT_SOURCE) {
      console.log(JSON.stringify({ productCode, alreadyPublished: published.journeyVersion }));
      continue;
    }
    const draft: JourneyDraft = {
      productCode: published.productCode,
      productLabel: published.productLabel,
      lifecycle: "draft",
      previewed: false,
      publiclyEnabled: true,
      effectiveFrom: published.effectiveFrom,
      advantageEnabled: published.advantageEnabled,
      recommendationBinding: published.recommendationBinding,
      consentVersion: published.consentVersion,
      lodSource: published.lodSource,
      documentCollection: published.documentCollection,
      confirmation: structuredClone(published.confirmation),
      sourceReference: CUSTOMER_JOURNEY_REFINEMENT_SOURCE,
      mobileCapture: published.mobileCapture,
      otpVerification: "off",
      stages: refineCustomerJourneyStages(published.stages),
      fields: refineCustomerJourneyFields(productCode, published.fields),
    };
    const validation = validateJourneyDraft(structuredClone(draft));
    if (!validation.ok) throw new Error(`${productCode}:${validation.errors.join(",")}`);
    console.log(JSON.stringify({
      productCode,
      from: published.journeyVersion,
      stages: draft.stages.map((stage) => stage.stageId),
      fields: draft.fields.map((field) => `${field.stageId}:${field.fieldId}${field.slider ? `[${field.slider.unit}]` : ""}`),
    }));
    drafts.push(draft);
  }
  if (!publish) return;

  for (const draft of drafts) {
    await saveProductJourneyDraft(organizationId, draft, actor.id);
    const preview = await previewProductJourney(organizationId, draft.productCode, {}, actor.id);
    if (!preview.ok) throw new Error(`${draft.productCode}:${(preview.errors ?? []).join(",")}`);
    const result = await publishProductJourney(organizationId, draft.productCode, actor.id);
    if (!result.ok) throw new Error(`${draft.productCode}:${result.errors.join(",")}`);
    await setProductJourneyPublicEnabled(organizationId, draft.productCode, true, actor.id);
    console.log(JSON.stringify({ productCode: draft.productCode, published: result.journey.journeyVersion }));
  }
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
