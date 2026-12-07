import assert from "node:assert/strict";
import { selectReusableDraft } from "@/lib/compass-customer-gateway/draft-reuse";
import { lapJourneyDraft } from "@/lib/governed-customer-questionnaire/lap-draft";
import { localUnpublishedJourneysEnabled } from "@/lib/governed-customer-questionnaire/personal-loan-project";
import { personalLoanJourneyDraft } from "@/lib/governed-customer-questionnaire/personal-loan-draft";
import {
  previewProductJourney,
  saveProductJourneyDraft,
  validateJourneyDraft,
  validateProductJourneyDraft,
} from "@/lib/product-journey/publication";
import {
  configureProductJourneyStore,
  ProductJourneyStoreError,
  type JourneyBook,
} from "@/lib/product-journey/store";

const books = new Map<string, JourneyBook>();
configureProductJourneyStore("local-journey-certification", {
  async read(organizationId, productCode) {
    return books.get(`${organizationId}:${productCode}`) ?? null;
  },
  async compareAndSwap(organizationId, productCode, expectedRevision, next) {
    const current = books.get(`${organizationId}:${productCode}`);
    if ((current?.bookRevision ?? 0) !== expectedRevision) {
      throw new ProductJourneyStoreError("JOURNEY_CONFLICT", "The journey book changed.");
    }
    books.set(`${organizationId}:${productCode}`, structuredClone(next));
  },
});

async function main(): Promise<void> {
const saved = await saveProductJourneyDraft("local-org", personalLoanJourneyDraft(), "local-certifier");
assert.equal(saved.lifecycle, "draft");
assert.equal(saved.publiclyEnabled, false);
const validated = await validateProductJourneyDraft("local-org", "PERSONAL_LOAN", "local-certifier");
assert.equal(validated.ok, true, validated.errors.join(","));
const preview = await previewProductJourney("local-org", "PERSONAL_LOAN", {}, "local-certifier");
assert.equal(preview.ok, true);
assert.ok(preview.visibleFieldIds.includes("fundingRequirement"));
assert.equal(books.size, 1);

const occupancy = lapJourneyDraft();
assert.equal(occupancy.fields.find((field) => field.fieldId === "propertyOccupancy")?.visibleWhen, undefined);
const governed = structuredClone(occupancy);
const occupancyField = governed.fields.find((field) => field.fieldId === "propertyOccupancy");
assert.ok(occupancyField);
occupancyField.visibleWhen = { op: "equals", fieldId: "propertyType", value: "commercial" };
assert.equal(validateJourneyDraft(governed).ok, true);

const env = process.env as { NODE_ENV?: string; GOVERNED_LOCAL_JOURNEY_FIXTURES?: string };
const previousNodeEnv = env.NODE_ENV;
const previousFixtures = env.GOVERNED_LOCAL_JOURNEY_FIXTURES;
env.NODE_ENV = "production";
env.GOVERNED_LOCAL_JOURNEY_FIXTURES = "0";
assert.equal(localUnpublishedJourneysEnabled(), false);
env.NODE_ENV = previousNodeEnv;
if (previousFixtures == null) delete env.GOVERNED_LOCAL_JOURNEY_FIXTURES;
else env.GOVERNED_LOCAL_JOURNEY_FIXTURES = previousFixtures;

const draft = {
  id: "opp-1",
  productCode: "PERSONAL_LOAN",
  productUniquenessKey: "contact:personal-loan",
  lifecycleStatus: "draft",
  isDeleted: false,
  archived: false,
};
assert.equal(selectReusableDraft([draft], "PERSONAL_LOAN", null)?.id, "opp-1");
assert.equal(selectReusableDraft([draft], "LAP", "other"), null);
assert.equal(selectReusableDraft([{ ...draft, lifecycleStatus: "active" }], "PERSONAL_LOAN", null), null);

console.log("JOURNEY_GOVERNANCE: PASS");
}

void main();
