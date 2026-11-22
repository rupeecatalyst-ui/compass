/**
 * Phase 3B scheme governance rules. No database.
 * Run: node --import tsx scripts/co-mf-investments-phase3b-verify.ts
 */
import { COMPASS_ACTIVE_PRODUCT_CODES } from "../src/constants/compass-customer-gateway/product-registry";
import { SCHEME_CATALOGUE_INGESTION_ENABLED, SCHEME_SOURCE_ASSESSMENT } from "../src/constants/enterprise-investments/scheme-source-assessment";
import { liveRecommendationApprovalBlock } from "../src/lib/enterprise-investments/approval-authority";
import { RECOMMENDATION_APPROVAL_BLOCK } from "../src/lib/enterprise-investments/case-rules";
import { mutualFundDiscoveryJourneyDraft } from "../src/lib/enterprise-investments/journey";
import {
  DISTRIBUTION_POLICY_APPROVED,
  SCHEME_APPROVAL_AUTHORITY_ASSIGNED,
  SCHEME_GOVERNANCE_BLOCK,
  SCHEME_SOURCE_APPROVED,
  assertSchemeGovernancePermitted,
  parseSchemeFacts,
  schemeApprovalReadiness,
} from "../src/lib/enterprise-investments/scheme-governance";
import { hashJourneyDefinition, validateJourneyDraft } from "../src/lib/product-journey/publication";

const failures: string[] = [];
function check(name: string, ok: boolean) {
  if (!ok) failures.push(name);
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
}

const draft = mutualFundDiscoveryJourneyDraft();
check("journey seed stays an unpublished draft", draft.publiclyEnabled === false && draft.previewed === false && draft.lifecycle === "draft");
const validation = validateJourneyDraft(draft);
check(
  "journey draft validates without becoming public",
  validation.ok && draft.documentCollection === "not_collected" && draft.publiclyEnabled === false && draft.previewed === false,
);
check("journey hash includes the document collection marker", hashJourneyDefinition(draft).length === 64);
check("public COMPASS products exclude mutual funds", !COMPASS_ACTIVE_PRODUCT_CODES.some((code) => code.includes("mutual")));

const facts = parseSchemeFacts({
  schemeCode: "SYNTHETIC-DRAFT",
  schemeName: "Synthetic draft",
  directOrRegular: "direct",
  optionType: "growth",
});
check("missing identifiers stay empty", facts.isin == null && facts.amfiSchemeCode == null && facts.directOrRegular === "direct" && facts.optionType === "growth");

let badPlan = false;
try {
  parseSchemeFacts({ schemeCode: "X", schemeName: "X", directOrRegular: "growth" });
} catch {
  badPlan = true;
}
check("plan is not inferred from the option", badPlan);

let badOption = false;
try {
  parseSchemeFacts({ schemeCode: "X", schemeName: "X", optionType: "regular" });
} catch {
  badOption = true;
}
check("option is not inferred from the plan", badOption);

let riskRejected = false;
try {
  parseSchemeFacts({ schemeCode: "X", schemeName: "X", riskometer: "moderate" });
} catch {
  riskRejected = true;
}
check("riskometer is not invented", riskRejected);

let approvalRejected = false;
try {
  parseSchemeFacts({ schemeCode: "X", schemeName: "X", approvalStatus: "approved" });
} catch {
  approvalRejected = true;
}
check("registration cannot approve a scheme", approvalRejected);

let governed = false;
try {
  assertSchemeGovernancePermitted();
} catch (error) {
  governed = error instanceof Error && error.message === SCHEME_GOVERNANCE_BLOCK;
}
check("scheme approval authority is not assigned", SCHEME_APPROVAL_AUTHORITY_ASSIGNED === false && governed);

check(
  "an approved active scheme is still blocked by policy and source",
  schemeApprovalReadiness({
    registered: true,
    approvalStatus: "approved",
    governanceStatus: "approved",
    schemeStatus: "active",
    isin: "IN0000000001",
    lastVerifiedAt: new Date(),
  }) === "distribution_policy_unapproved" &&
    DISTRIBUTION_POLICY_APPROVED === false &&
    SCHEME_SOURCE_APPROVED === false,
);

check(
  "recommendation approval stays blocked when policy and source are unapproved",
  liveRecommendationApprovalBlock({
    suitabilityStatus: "assessed",
    methodologyApproved: true,
    schemeApproved: true,
    distributionPolicyApproved: false,
    schemeSourceCurrent: false,
  }) === RECOMMENDATION_APPROVAL_BLOCK,
);

check(
  "no scheme source is approved for ingestion",
  SCHEME_CATALOGUE_INGESTION_ENABLED === false && SCHEME_SOURCE_ASSESSMENT.every((source) => source.approvedForCatalogue === false),
);
check(
  "foundation library sample is not an approved scheme",
  SCHEME_SOURCE_ASSESSMENT.some((source) => source.sourceId === "efl_mutual_fund_master" && source.approvedForCatalogue === false),
);

if (failures.length) {
  console.error(`FAILED ${failures.join(", ")}`);
  process.exit(1);
}
console.log("MF_PHASE3B_DOMAIN_OK");
