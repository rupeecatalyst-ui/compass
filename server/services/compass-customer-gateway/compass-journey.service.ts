import { createHash, randomUUID } from "node:crypto";
import { compassOtpChallengeAvailable, compassOtpMode } from "@/lib/compass-otp/adapter";
import {
  omitSensitiveResumeAnswers,
  quarantineInapplicableAnswers,
  recommendationReadiness,
  sanitizePublicPayload,
  stableDocumentIdempotencyKey,
  type PublicQuestionField,
} from "@/lib/compass-customer-gateway/public-question-plan";
import {
  HOME_LOAN_AGE_FIELD_ID,
  HOME_LOAN_PROPERTY_CITY_FIELD_ID,
  HOME_LOAN_RESIDENCY_FIELD_ID,
  parseHomeLoanEntryAge,
  parseHomeLoanResidency,
  resolveCityMasterIdentity,
} from "@/lib/compass-customer-gateway/public-programme-match";
import {
  isCompassPlaceholderName,
  parseCompassDisplayName,
  parseCompassOptionalEmail,
  projectAuthenticatedSessionIdentity,
  shouldPersistContactName,
} from "@/lib/compass-customer-gateway/customer-identity";
import { assertCompassCustomerRateLimit } from "./compass-customer-rate-limit";
import { hasOtpVerificationProof } from "./compass-otp.service";
import { persistCompassAdvantageCommitment } from "@server/services/compass-advantage/commit-opportunity-advantage";
import {
  rememberOriginalCompassRecommendation,
  stampCompassCustomerSelection,
} from "@/lib/compass-customer-gateway/recommendation-history";
import { queueCompassApplicationConfirmation } from "./compass-application-confirmation.service";
import { prisma } from "@server/lib/prisma";
import {
  compassReferralSnapshotFields,
  resolveCompassReferralRef,
  sanitizeGovernedReferralRef,
} from "./resolve-compass-referral";
import { resolveCompassGatewayOrganizationId } from "./compass-organization.resolver";
import { ecmContactRepository } from "@server/repositories/ecm/contact.repository";
import { enterpriseOpportunityRepository } from "@server/repositories/enterprise-opportunity/enterprise-opportunity.repository";
import { listPartnerOpportunityDocuments } from "@server/services/partner-gateway/partner-ssot-projections";
import { enterpriseTransactionDocumentService } from "@server/services/enterprise-transaction-documents/enterprise-transaction-document.service";
import { enterpriseActivityService } from "@server/services/enterprise-activity/enterprise-activity.service";
import { EAR_EVENT_KINDS, EAR_SOURCE_SYSTEMS } from "@/constants/enterprise-activity-registry";
import {
  COMPASS_OPERATIONAL_HANDOFF_SNAPSHOT_KEY,
  executeCompassFirstSubmissionHandoff,
  snapshotHasOperationalHandoff,
} from "./compass-operational-handoff.service";
import { toDocumentUploadSource } from "@/constants/document-intake";
import { projectGovernedAnalyzeAnswers } from "@/lib/governed-customer-questionnaire/published-answer-aliases";
import { resolveProductUniquenessKey } from "@/constants/opportunity-active-uniqueness";
import { normalizeEcmMobile } from "@/lib/enterprise-contact-master";
import {
  decideCampaignIdentity,
  knownCampaignEmailMaySkipEntry,
  verifyCampaignRecipientToken,
  type CampaignRecipientClaims,
} from "@/lib/product-journey/campaign-link";
import {
  bindFrozenSnapshotRecipient,
  campaignOpportunityAttributionFields,
  classifyCampaignRecipientRef,
} from "@/lib/product-journey/campaign-recipient-binding";
import {
  mergeFirstTouchAttribution,
  sanitizeDigitalAttribution,
} from "@/lib/compass-customer-gateway/digital-attribution";
import type {
  CompassAnalysisDto,
  CompassJourneyAnswersPatch,
  CompassJourneyConfigDto,
  CompassJourneyStartRequest,
  CompassJourneyStartResponse,
  CompassLodDto,
  CompassProductCode,
  CompassSubmitRequest,
  CompassSubmitResponse,
} from "@/types/compass-customer-gateway";
import { COMPASS_PRODUCT_TO_ENTERPRISE } from "@/types/compass-customer-gateway";
import {
  COMPASS_ACTIVE_PRODUCT_CODES,
  getCompassProductDefinition,
} from "@/constants/compass-customer-gateway/product-registry";
import {
  assertRequestedAmountWithinProductLimit,
  getApprovedMaxRequestedAmountRupees,
  toIntegerRupees,
} from "@/constants/enterprise-product-master";
import {
  projectPublishedPersistenceAliases,
  publishedJourneyAnswerAuthority,
  sanitizeCompassJourneyAnswers,
} from "@/constants/compass-customer-gateway/snapshot-answers";
import { compassAssessmentOutcome } from "@/lib/compass-customer-gateway/assessment-outcome";
import {
  COMPASS_WEBSITE_SOURCE_CODE,
  acceptableEnterpriseCompanyName,
  compassCompanyIdentificationRemainsPending,
  compassPublicSubmitRequiresCompanyName,
} from "@/constants/enterprise-opportunity/company-borrower-create";
import { CompassJourneyError } from "./compass-journey-errors";
import { ecmCompanyRepository } from "@server/repositories/ecm/company.repository";
import {
  formatCompanyDisplayName,
  normalizeCompanyNameKey,
} from "@/lib/enterprise-company-master/name-normalize";
import { buildCompassJourneyConfig, buildPublishedProductJourneyConfig } from "./compass-journey-config.service";
import {
  journeyPublicationState,
  recordMissingJourneyPin,
  resolvePublicRecommendationExecutor,
  resolvePublishedJourney,
} from "@/lib/product-journey/publication";
import { ProductJourneyStoreError } from "@/lib/product-journey/store";
import { computeCompassAdvantage } from "./compass-advantage.service";
import {
  evaluateAndPersistCompassHomeLoanAssessment,
  evaluateCompassHomeLoanAssessment,
} from "./compass-hl-bt-assessment.service";
import { toPublicCibilBand } from "@/lib/governed-customer-questionnaire/cibil-band";
import { executePersonalLoanJourney } from "@/lib/governed-customer-questionnaire/personal-loan-execute";
import {
  experienceMonthsFromYears,
  validatePersonalLoanAnswers,
} from "@/lib/governed-customer-questionnaire/personal-loan-answers";
import {
  customerEnquiryAmountMessage,
  getApprovedCustomerEnquiryAmountRange,
} from "@/constants/enterprise-product-master/requested-amount-limits";
import { executeLapJourney } from "@/lib/governed-customer-questionnaire/lap-execute";
import { validateLapAnswers } from "@/lib/governed-customer-questionnaire/lap-answers";
import { executeUnsecuredBusinessLoanJourney } from "@/lib/governed-customer-questionnaire/unsecured-business-loan-execute";
import { validateUnsecuredBusinessLoanAnswers } from "@/lib/governed-customer-questionnaire/unsecured-business-loan-answers";
import { executeEducationLoanJourney, validateEducationLoanAnswers } from "@/lib/governed-customer-questionnaire/education-loan-execute";
import { classifyWorkingCapitalProduct, executeWorkingCapitalJourney, validateWorkingCapitalFacilities } from "@/lib/governed-customer-questionnaire/working-capital-execute";
import { evaluateWorkingCapitalPreliminaryGate } from "@/lib/governed-customer-questionnaire/working-capital-policy";
import { roiCategoryAuthorityStatement } from "@/lib/lender-category-gate/roi-category-configuration";
import { loadRoiCategoryRows } from "@server/services/roi-category-configuration/roi-category-configuration.service";
import { loadCommercialScoringRows } from "@server/services/commercial-scoring-configuration/commercial-scoring-configuration.service";
import { loadPublishedFoundationProgrammes } from "./compass-published-programmes.service";
import {
  authoritativeAdvantageBase,
  usesHomeLoanRecommendationEngine,
} from "@/lib/home-loan-recommendation/customer-analysis";
import { pinAdvantageOnOpportunity } from "@server/services/compass-advantage/compass-advantage-commercial.service";
import { pinAlreadySet } from "@/lib/compass-advantage/pin";
import {
  answersToSnapshotFields,
  projectCompassOpportunityDetail,
} from "./compass-opportunity-projection";
import { selectReusableDraft } from "@/lib/compass-customer-gateway/draft-reuse";
import { projectCompassLod } from "./compass-lod.service";
import { listCompassGatewayPublishedLenderOptions } from "./compass-lender-options";
import {
  projectHlBtEngineRecommendations,
  projectRegistryProgrammeRecommendations,
} from "./compass-recommendations.service";
import { validatedRequestedAmountRupees } from "@/lib/compass-customer-gateway/public-programme-commercials";
import {
  attachPublicSelectionIdentities,
  compassPreferenceSubmission,
  preferenceAnswers,
  readCompassSelectedLenders,
  resolveAnswerSaveLenderSelection,
  type CompassSelectedLender,
} from "@/lib/compass-customer-gateway/borrower-lender-selection";
import { transferIncumbentReference } from "@/lib/compass-customer-gateway/transfer-incumbent-lender";
import {
  loadTransferIncumbentGuard,
  resolveTransferIncumbentLenderId,
} from "./compass-incumbent-lender.service";
import { lenderRegistryService } from "@server/services/lender-registry/lender-registry.service";
import { isPublishedCommercialProgram } from "@/lib/enterprise-lender-registry/program-architecture";
import {
  compassContactRef,
  issueCompassJourneyToken,
  newJourneyRef,
  sessionOwnsContact,
  verifyCompassJourneyToken,
} from "./compass-session.service";
import {
  assertMalwareScanPolicy,
  CompassUploadRejectedError,
  validateCompassCustomerUpload,
} from "./compass-upload-validation";
import { getFileExtension } from "@/lib/document-registry/file-utils";
import type { CompassJourneySessionClaims } from "@/types/compass-customer-gateway";

const CUSTOMER_PORTAL_UPLOAD_SOURCE = toDocumentUploadSource("DIRECT");
const SUBMITTED_STATUSES = new Set([
  "requirement_captured",
  "in_progress",
  "active",
  "converted_to_deal",
  "on_hold",
]);

function contactRefFromId(contactId: string): string {
  return compassContactRef(contactId);
}

function campaignLinkSecret(): string {
  const secret =
    process.env.COMPASS_JOURNEY_SESSION_SECRET?.trim() ||
    process.env.JWT_SECRET?.trim() ||
    process.env.NEXTAUTH_SECRET?.trim();
  if (!secret) {
    throw new CompassJourneyError(
      "CAMPAIGN_LINK_UNAVAILABLE",
      "Campaign links are not available right now.",
      503,
    );
  }
  return secret;
}

function sameCampaignProduct(left: string, right: string): boolean {
  const normalize = (value: string) => value.trim().toLowerCase().replace(/-/g, "_");
  return normalize(left) === normalize(right);
}

async function resolveCampaignRecipient(organizationId: string, claims: CampaignRecipientClaims): Promise<{
  mobile: string | null;
  contact: Awaited<ReturnType<typeof ecmContactRepository.findById>>;
  snapshotId: string | null;
}> {
  const kind = classifyCampaignRecipientRef(claims.recipientRef);
  if (kind === "rejected") {
    throw new CompassJourneyError("CAMPAIGN_TOKEN_INVALID", "This campaign link is not valid.", 401);
  }
  if (kind === "contact") {
    const contact = await ecmContactRepository.findById(claims.recipientRef);
    return {
      mobile: contact && !contact.isDeleted ? contact.mobilePrimary : null,
      contact,
      snapshotId: null,
    };
  }
  const recipient = await prisma.enterpriseMarketingSnapshotRecipient.findFirst({
    where: { id: claims.recipientRef, organizationId },
    select: { id: true, campaignId: true, snapshotId: true, normalizedMobile: true },
  });
  const snapshot = recipient
    ? await prisma.enterpriseMarketingAudienceSnapshot.findFirst({
        where: { id: recipient.snapshotId, organizationId },
        select: { id: true, campaignId: true, campaignVersionId: true },
      })
    : null;
  const campaign = await prisma.enterpriseMarketingCampaign.findFirst({
    where: { id: claims.campaignId, organizationId },
    select: { approvedSnapshotId: true, activePublishedVersionId: true },
  });
  const approvedSnapshot = campaign?.approvedSnapshotId
    ? await prisma.enterpriseMarketingAudienceSnapshot.findFirst({
        where: { id: campaign.approvedSnapshotId, organizationId },
        select: { id: true, campaignId: true, campaignVersionId: true },
      })
    : null;
  const bound = bindFrozenSnapshotRecipient({
    claims,
    recipient,
    snapshot,
    approvedSnapshot,
    approvedVersionId: campaign?.activePublishedVersionId ?? null,
  });
  if (!bound.ok) {
    throw new CompassJourneyError("CAMPAIGN_TOKEN_INVALID", "This campaign link is not valid.", 401);
  }
  return { mobile: bound.mobile, contact: null, snapshotId: bound.snapshotId };
}

function parseLoanAmount(value: unknown): number {
  return toIntegerRupees(value) ?? 0;
}

function capturedWholeNumber(value: unknown): number | null {
  const raw = String(value ?? "").trim().replace(/,/g, "");
  if (!/^\d+$/.test(raw)) return null;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

/** Persist captured assessment facts on the Opportunity. Missing answers stay absent. */
function capturedOpportunityFacts(mapped: ReturnType<typeof answersToSnapshotFields>) {
  const tenure = capturedWholeNumber(mapped.productFields.requestedTenureMonths);
  const obligations = capturedWholeNumber(mapped.borrowerFields.existingMonthlyObligations);
  const propertyValue = toIntegerRupees(mapped.productFields.propertyValueLabel || mapped.borrowerFields.propertyMarketValue);
  const repayment = mapped.borrowerFields.repaymentTrack;
  const delayed = repayment === "yes" ? 0 : capturedWholeNumber(mapped.borrowerFields.delayedEmiCount);
  return {
    ...(tenure ? { requestedTenureMonths: tenure } : {}),
    ...(obligations != null ? { existingMonthlyObligationsRupees: obligations } : {}),
    ...(propertyValue != null ? { propertyValueRupees: propertyValue } : {}),
    ...(mapped.productFields.propertyCategory ? { propertyCategory: mapped.productFields.propertyCategory } : {}),
    ...(mapped.productFields.constructionStatus ? { constructionStatus: mapped.productFields.constructionStatus } : {}),
    ...(mapped.borrowerFields.residency ? { residency: mapped.borrowerFields.residency } : {}),
    ...(repayment ? { repaymentTrack: repayment, delayedEmiCount: delayed } : {}),
  };
}

function capturedBorrowerAgeYears(value: unknown): number | null {
  const raw = String(value ?? "").trim();
  if (!/^\d{1,3}$/.test(raw)) return null;
  const age = Number(raw);
  if (!Number.isInteger(age) || age < 1 || age > 120) return null;
  return age;
}

async function resolveContactByMobile(input: {
  organizationId: string;
  mobile: string;
  displayName?: string;
  city?: string;
}): Promise<{ id: string; name: string; mobile: string }> {
  const mobile = normalizeEcmMobile(input.mobile);
  if (!mobile || mobile.length < 10) {
    throw new CompassJourneyError("INVALID_MOBILE", "A valid mobile number is required.", 400);
  }

  const existing = await ecmContactRepository.findIdentityByMobile(input.organizationId, mobile);
  if (existing && !existing.isDeleted && existing.status !== "archived") {
    if (input.city?.trim() && !existing.city?.trim()) {
      await ecmContactRepository.update(existing.id, {
        city: input.city.trim(),
        modifiedBy: "compass-customer-gateway",
      });
    }
    return {
      id: existing.id,
      name: existing.name,
      mobile: existing.mobilePrimary,
    };
  }

  if (existing?.isDeleted) {
    await prisma.ecmContact.update({
      where: { id: existing.id },
      data: { isDeleted: false, status: "provisional" },
    });
    return {
      id: existing.id,
      name: existing.name,
      mobile: existing.mobilePrimary,
    };
  }

  try {
    const created = await ecmContactRepository.create({
      organizationId: input.organizationId,
      name: input.displayName?.trim() || "COMPASS Prospect",
      mobilePrimary: mobile,
      city: input.city?.trim(),
      status: "provisional",
      roles: ["customer"],
      primaryRole: "customer",
      additionalRoles: [],
      createdBy: "compass-customer-gateway",
      modifiedBy: "compass-customer-gateway",
    });
    return { id: created.id, name: created.name, mobile: created.mobilePrimary };
  } catch (err) {
    const again = await ecmContactRepository.findByMobile(input.organizationId, mobile);
    if (again) {
      return { id: again.id, name: again.name, mobile: again.mobilePrimary };
    }
    throw err;
  }
}

async function loadOpportunityByRef(organizationId: string, opportunityRef: string) {
  const row = await enterpriseOpportunityRepository.findByNumber(organizationId, opportunityRef);
  if (!row) {
    throw new CompassJourneyError("INVALID_SESSION", "Journey application not found.", 401);
  }
  return row;
}

async function verifySessionClaims(claims: CompassJourneySessionClaims) {
  const organizationId = await resolveCompassGatewayOrganizationId();
  const row = await loadOpportunityByRef(organizationId, claims.opportunityRef);
  if (!sessionOwnsContact(claims.contactRef, row.primaryContactId || "")) {
    throw new CompassJourneyError(
      "CROSS_CUSTOMER",
      "Journey session does not match this customer.",
      403,
    );
  }
  const mappedProduct = COMPASS_PRODUCT_TO_ENTERPRISE[claims.productCode];
  const acceptableProducts = claims.productCode === "working-capital"
    ? ["WORKING_CAPITAL_SECURED", "WORKING_CAPITAL_UNSECURED"]
    : mappedProduct ? [mappedProduct.productCode] : [];
  if (!acceptableProducts.includes(row.productCode ?? "")) {
    throw new CompassJourneyError(
      "PRODUCT_MISMATCH",
      "Journey session does not match this application.",
      403,
    );
  }
  return { organizationId, row };
}

async function findReusableDraft(
  organizationId: string,
  contactId: string,
  productCode: CompassProductCode,
) {
  const enterprise = COMPASS_PRODUCT_TO_ENTERPRISE[productCode];
  const productUniquenessKey = resolveProductUniquenessKey({
    productCode: enterprise.productCode,
    productLabel: enterprise.productLabel,
  });
  const rows = await enterpriseOpportunityRepository.listByContact(organizationId, contactId);
  return selectReusableDraft(rows, enterprise.productCode, productUniquenessKey);
}

async function resolveRelatedCompany(input: {
  organizationId: string;
  contactId: string | null;
  companyName: string;
  constitution?: string;
  annualTurnover?: string;
}) {
  const displayName = acceptableEnterpriseCompanyName(input.companyName);
  if (!displayName) return null;
  const nameKey = normalizeCompanyNameKey(displayName);
  let company = await ecmCompanyRepository.findEnabledByNameKey(input.organizationId, nameKey);
  if (!company) {
    company = await ecmCompanyRepository.create({
      organizationId: input.organizationId,
      companyName: displayName,
      constitution: input.constitution?.trim(),
      annualTurnover: input.annualTurnover?.trim(),
      status: "active",
      companyScore: 20,
      createdBy: "compass-customer-gateway",
      modifiedBy: "compass-customer-gateway",
    });
  }
  if (input.contactId) {
    await ecmCompanyRepository.linkContact({
      organizationId: input.organizationId,
      companyId: company.id,
      contactId: input.contactId,
      relationRole: "authorized_signatory",
      createdBy: "compass-customer-gateway",
    });
  }
  return company;
}

async function loadRegistryRecommendationCards(input: {
  organizationId: string;
  opportunityId: string;
  requestedAmount: unknown;
}) {
  const detail = await buildDetail(input.organizationId, input.opportunityId);
  const lenders = await listCompassGatewayPublishedLenderOptions(input.organizationId);
  const programs: Awaited<ReturnType<typeof lenderRegistryService.queryPrograms>>["items"] = [];
  for (let page = 1; page <= 100; page += 1) {
    const listed = await lenderRegistryService.queryPrograms({
      page,
      pageSize: 200,
      enabled: true,
    });
    programs.push(...listed.items.filter(isPublishedCommercialProgram));
    if (listed.items.length < 200) break;
  }
  return projectRegistryProgrammeRecommendations({
    detail,
    lenders,
    programs,
    requestedAmount: input.requestedAmount,
  });
}

const GOVERNED_SELECTION_PRODUCTS = new Set(["PERSONAL_LOAN", "LAP", "BUSINESS_LOAN_UNSECURED"]);

function usesGovernedSelectionCatalogue(enterpriseProductCode: string): boolean {
  return GOVERNED_SELECTION_PRODUCTS.has(enterpriseProductCode) || usesHomeLoanRecommendationEngine(enterpriseProductCode);
}

function snapshotAnswerFields(
  borrowerFields: Record<string, string>,
  productFields: Record<string, string>,
): Record<string, string | number | undefined> {
  return {
    ...borrowerFields,
    ...productFields,
    loanAmount: parseLoanAmount(productFields.requestedAmountLabel),
    propertyType: productFields.propertyType,
    monthlyIncome: parseLoanAmount(borrowerFields.monthlyIncomeLabel),
    propertyValue: parseLoanAmount(productFields.propertyValueLabel),
    existingEmi: parseLoanAmount(borrowerFields.existingEmiLabel),
  };
}

function analysisAnswers(input: {
  enterpriseProductCode: string;
  storedAnswers: Record<string, string | number | boolean | null>;
  snapshotAnswers: Record<string, string | number | undefined>;
  mobile: string | null | undefined;
  displayName: string | null | undefined;
  fields: Parameters<typeof projectAuthenticatedSessionIdentity>[2];
}) {
  const readinessAnswers = projectAuthenticatedSessionIdentity(
    {
      ...input.storedAnswers,
      ...input.snapshotAnswers,
    },
    {
      mobile: input.mobile,
      displayName: input.displayName,
    },
    input.fields,
  );
  const publishedCibil =
    readinessAnswers.cibilBand ?? readinessAnswers.approxCibilScore ?? input.storedAnswers.approxCibilScore;
  const mappedCibil = toPublicCibilBand(
    publishedCibil == null ? "" : String(publishedCibil),
  );
  if (mappedCibil) {
    readinessAnswers.cibilBand = mappedCibil;
  }
  Object.assign(
    readinessAnswers,
    projectGovernedAnalyzeAnswers(input.enterpriseProductCode, readinessAnswers),
  );
  return readinessAnswers;
}

/** The same governed recommendations the customer is shown, recomputed for preference validation. */
async function loadGovernedSelectionCards(input: {
  organizationId: string;
  productCode: CompassProductCode;
  answers: Record<string, string | number | boolean | null>;
  borrowerFields: Record<string, string>;
  productFields: Record<string, string>;
  mobile: string | null | undefined;
  displayName: string | null | undefined;
  fields: Parameters<typeof projectAuthenticatedSessionIdentity>[2];
}) {
  const { enterpriseProductCode } = getCompassProductDefinition(input.productCode);
  const readinessAnswers = analysisAnswers({
    enterpriseProductCode,
    storedAnswers: input.answers,
    snapshotAnswers: snapshotAnswerFields(input.borrowerFields, input.productFields),
    mobile: input.mobile,
    displayName: input.displayName,
    fields: input.fields,
  });
  if (!recommendationReadiness(input.fields as PublicQuestionField[], readinessAnswers).ready) return [];
  if (usesHomeLoanRecommendationEngine(enterpriseProductCode)) {
    const { result } = await evaluateCompassHomeLoanAssessment({
      organizationId: input.organizationId,
      productCode: input.productCode,
      snapshot: { compassAnswers: input.answers },
    });
    return projectHlBtEngineRecommendations(result).cards;
  }
  const [programmes, roiRows, scoringRows] = await Promise.all([
    loadPublishedFoundationProgrammes(input.organizationId, [enterpriseProductCode]),
    loadRoiCategoryRows(input.organizationId),
    loadCommercialScoringRows(input.organizationId),
  ]);
  const governedInput = { answers: readinessAnswers, programmes, roiRows, scoringRows };
  const governed =
    enterpriseProductCode === "LAP"
      ? executeLapJourney({
          ...governedInput,
          incumbentLenderId: await resolveTransferIncumbentLenderId(input.organizationId, input.productCode, input.answers),
        })
      : enterpriseProductCode === "PERSONAL_LOAN"
        ? executePersonalLoanJourney(governedInput)
        : executeUnsecuredBusinessLoanJourney(governedInput);
  return governed.errors.length > 0 ? [] : governed.recommendations.cards;
}

async function withoutTransferIncumbent(
  organizationId: string,
  productCode: string,
  answers: Record<string, unknown>,
  selections: readonly CompassSelectedLender[],
): Promise<CompassSelectedLender[]> {
  if (selections.length === 0 || !transferIncumbentReference(productCode, answers)) return [...selections];
  const guard = await loadTransferIncumbentGuard(organizationId, productCode, answers);
  return guard ? selections.filter((selection) => !guard.excludes(selection)) : [...selections];
}

async function revalidatedResumeAnswers(
  organizationId: string,
  productCode: string,
  row: { id: string; snapshot: unknown },
  answers: Record<string, unknown>,
) {
  const saved = readCompassSelectedLenders(row.snapshot);
  const kept = await withoutTransferIncumbent(organizationId, productCode, answers, saved);
  if (kept.length === saved.length) return answers;
  const corrected = preferenceAnswers(kept);
  if (!snapshotHasOperationalHandoff(row.snapshot)) {
    const current = row.snapshot as Record<string, unknown>;
    const snapshot = stampCompassCustomerSelection({
      ...current,
      compassAnswers: { ...(current.compassAnswers as Record<string, unknown>), ...corrected },
      compassSelectedLender: kept[0] ?? null,
      compassSelectedLenders: kept,
    }, kept, new Date().toISOString());
    await enterpriseOpportunityRepository.updateOpportunity(organizationId, row.id, {
      snapshot: JSON.parse(JSON.stringify(snapshot)),
      updatedBy: "compass-customer-gateway",
    });
  }
  return { ...answers, ...corrected };
}

async function buildDetail(organizationId: string, opportunityId: string) {
  const row = await enterpriseOpportunityRepository.requireOpportunity(organizationId, opportunityId);
  const documents = await listPartnerOpportunityDocuments({ organizationId, opportunityId });
  return projectCompassOpportunityDetail(row, documents);
}

function pinnedJourneyVersion(snapshot: unknown): number | null {
  if (!snapshot || typeof snapshot !== "object") return null;
  const value = (snapshot as { compassJourneyVersion?: unknown }).compassJourneyVersion;
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : null;
}

async function requirePinnedJourney(
  organizationId: string,
  productCode: string,
  snapshot: unknown,
): Promise<number | null> {
  const journeyCode = (COMPASS_ACTIVE_PRODUCT_CODES as readonly string[]).includes(productCode)
    ? getCompassProductDefinition(productCode as CompassProductCode).enterpriseProductCode
    : productCode;
  const pin = pinnedJourneyVersion(snapshot);
  const state = await journeyPublicationState(organizationId, journeyCode);
  if (pin == null) {
    if (state === "none") return null;
    await recordMissingJourneyPin({
      organizationId,
      productCode: journeyCode,
      pinnedVersion: null,
      actorId: "compass-customer-gateway",
    });
    throw new CompassJourneyError(
      "JOURNEY_PIN_REQUIRED",
      "This application is not pinned to a journey version.",
      409,
    );
  }
  const pinned = await resolvePublishedJourney(organizationId, journeyCode, pin);
  if (!pinned) {
    await recordMissingJourneyPin({
      organizationId,
      productCode: journeyCode,
      pinnedVersion: pin,
      actorId: "compass-customer-gateway",
    });
    throw new CompassJourneyError(
      "JOURNEY_PIN_MISSING",
      "The pinned journey version is not available.",
      404,
    );
  }
  return pin;
}

async function resolveCampaignHandoff(token: string, productCode: string) {
  let claims: CampaignRecipientClaims;
  try {
    claims = verifyCampaignRecipientToken(token, campaignLinkSecret());
  } catch (error) {
    if (error instanceof CompassJourneyError) throw error;
    throw new CompassJourneyError("CAMPAIGN_TOKEN_INVALID", "This campaign link is not valid.", 401);
  }
  let enterpriseProductCode = "";
  try {
    enterpriseProductCode = getCompassProductDefinition(productCode as CompassProductCode).enterpriseProductCode;
  } catch {
    enterpriseProductCode = "";
  }
  if (
    !sameCampaignProduct(claims.productCode, productCode) &&
    !(enterpriseProductCode && sameCampaignProduct(claims.productCode, enterpriseProductCode))
  ) {
    throw new CompassJourneyError(
      "CAMPAIGN_TOKEN_INVALID",
      "This campaign link is not valid for this product.",
      401,
    );
  }
  const bound = await resolveCampaignRecipient(await resolveCompassGatewayOrganizationId(), claims);
  return {
    valid: true as const,
    emailOnFile: Boolean(bound.contact && !bound.contact.isDeleted && bound.contact.personalEmail),
    emailIndependentlyVerified: false as const,
    campaignId: claims.campaignId,
    sourceCode: claims.sourceCode,
    campaignLabel: claims.campaignLabel,
  };
}

async function resolveCampaignForStart(
  token: string | undefined,
  productCode: string,
  enterpriseProductCode: string,
  enteredMobile: string,
): Promise<{
  claims: CampaignRecipientClaims;
  decision: "matched" | "separate";
  emailOnFile: string | null;
  recipientId: string | null;
  recipientName: string | null;
  snapshotId: string | null;
} | null> {
  const trimmed = token?.trim();
  if (!trimmed) return null;
  let claims: CampaignRecipientClaims;
  try {
    claims = verifyCampaignRecipientToken(trimmed, campaignLinkSecret());
  } catch (error) {
    if (error instanceof CompassJourneyError) throw error;
    throw new CompassJourneyError("CAMPAIGN_TOKEN_INVALID", "This campaign link is not valid.", 401);
  }
  if (
    !sameCampaignProduct(claims.productCode, productCode) &&
    !sameCampaignProduct(claims.productCode, enterpriseProductCode)
  ) {
    throw new CompassJourneyError(
      "CAMPAIGN_TOKEN_INVALID",
      "This campaign link is not valid for this product.",
      401,
    );
  }
  const bound = await resolveCampaignRecipient(await resolveCompassGatewayOrganizationId(), claims);
  const recipient = bound.contact;
  const decision = decideCampaignIdentity({
    recipientMobile: bound.mobile,
    enteredMobile,
  });
  if (decision === "conflict") {
    throw new CompassJourneyError(
      "IDENTITY_CONFLICT",
      "This campaign link belongs to a different mobile number. Neither profile was changed.",
      409,
    );
  }
  return {
    claims,
    decision,
    emailOnFile: decision === "matched" && recipient?.personalEmail ? recipient.personalEmail : null,
    recipientId: decision === "matched" && recipient && !recipient.isDeleted ? recipient.id : null,
    recipientName: decision === "matched" && recipient ? recipient.name : null,
    snapshotId: bound.snapshotId,
  };
}

function campaignEmailForResponse(
  campaign: { decision: "matched" | "separate"; emailOnFile: string | null } | null,
): { value: string; independentlyVerified: false } | null {
  if (!campaign) return null;
  const skip = knownCampaignEmailMaySkipEntry({
    decision: campaign.decision,
    emailOnFile: campaign.emailOnFile,
  });
  if (!skip.skip || !campaign.emailOnFile) return null;
  return { value: campaign.emailOnFile, independentlyVerified: false };
}

export const compassJourneyService = {
  async getConfig(
    productCode: string,
    pinnedVersion?: number | null,
    options?: { campaignToken?: string | null; requirePublished?: boolean },
  ): Promise<CompassJourneyConfigDto> {
    const organizationId = await resolveCompassGatewayOrganizationId();
    let dto: CompassJourneyConfigDto | null;
    try {
      dto = (COMPASS_ACTIVE_PRODUCT_CODES as readonly string[]).includes(productCode)
        ? await buildCompassJourneyConfig(organizationId, productCode as CompassProductCode, pinnedVersion)
        : await buildPublishedProductJourneyConfig(organizationId, productCode, pinnedVersion);
    } catch (error) {
      if (error instanceof ProductJourneyStoreError) {
        throw new CompassJourneyError("JOURNEY_UNAVAILABLE", "This product journey is not published.", 404);
      }
      throw error;
    }
    if (!dto || dto.journeyUnavailable || (pinnedVersion != null && !dto.journeyVersion)) {
      throw new CompassJourneyError(
        "JOURNEY_UNAVAILABLE",
        "This product journey is not published.",
        404,
      );
    }
    if (
      !(COMPASS_ACTIVE_PRODUCT_CODES as readonly string[]).includes(productCode) &&
      !dto.journeyVersion
    ) {
      throw new CompassJourneyError(
        "JOURNEY_UNAVAILABLE",
        "This product journey is not published.",
        404,
      );
    }
    if (options?.requirePublished && !dto.journeyVersion) {
      throw new CompassJourneyError(
        "JOURNEY_UNAVAILABLE",
        "This product journey is not published.",
        404,
      );
    }
    const campaignToken = options?.campaignToken?.trim();
    if (campaignToken) {
      dto = {
        ...dto,
        campaignHandoff: await resolveCampaignHandoff(campaignToken, productCode),
      };
    }
    return dto;
  },

  async startJourney(input: CompassJourneyStartRequest): Promise<CompassJourneyStartResponse> {
    assertCompassCustomerRateLimit(input.mobile || "anonymous");
    const organizationIdForJourney = await resolveCompassGatewayOrganizationId();
    const definition = getCompassProductDefinition(input.productCode);
    if ((await journeyPublicationState(organizationIdForJourney, definition.enterpriseProductCode)) === "unavailable") {
      throw new CompassJourneyError(
        "JOURNEY_UNAVAILABLE",
        "This product journey is not published.",
        404,
      );
    }
    const journeyConfig = await buildCompassJourneyConfig(organizationIdForJourney, input.productCode);
    const otpOn = journeyConfig.otpVerification === "on";
    if (otpOn) {
      if (
        !compassOtpChallengeAvailable() ||
        !hasOtpVerificationProof(input.mobile, input.otpVerificationToken)
      ) {
        throw new CompassJourneyError(
          "OTP_UNAVAILABLE",
          "We cannot verify your mobile number yet. Please try again later.",
          503,
        );
      }
    }
    const campaign = await resolveCampaignForStart(input.campaignToken, input.productCode, definition.enterpriseProductCode, input.mobile);
    const organizationId = await resolveCompassGatewayOrganizationId();
    let contact: { id: string; name: string; mobile: string };
    try {
      if (campaign?.decision === "matched" && campaign.recipientId) {
        contact = {
          id: campaign.recipientId,
          name: campaign.recipientName || input.displayName?.trim() || "COMPASS Prospect",
          mobile: normalizeEcmMobile(input.mobile) || input.mobile,
        };
      } else {
        contact = await resolveContactByMobile({
          organizationId,
          mobile: input.mobile,
          displayName: input.displayName,
          city: input.city,
        });
      }
    } catch (error) {
      if (error instanceof CompassJourneyError) throw error;
      throw new CompassJourneyError(
        "CONTACT_CREATE_FAILED",
        "Unable to start your application right now. Please try again shortly.",
        502,
      );
    }
    const productUniquenessKey = resolveProductUniquenessKey({
      productCode: definition.enterpriseProductCode,
      productLabel: definition.productLabel,
    });

    const active = productUniquenessKey
      ? await enterpriseOpportunityRepository.findActiveForContactProduct(
          organizationId,
          contact.id,
          productUniquenessKey,
        )
      : null;
    if (active && SUBMITTED_STATUSES.has(active.lifecycleStatus)) {
      throw new CompassJourneyError(
        "ACTIVE_APPLICATION_EXISTS",
        "An active application already exists for this product. Our team will contact you shortly.",
        409,
      );
    }

    let row =
      (await findReusableDraft(organizationId, contact.id, input.productCode)) ??
      null;
    if (!row) {
      try {
        row = await enterpriseOpportunityRepository.createOpportunity({
        organizationId,
        productFamily: "lending",
        productCode: definition.enterpriseProductCode,
        productLabel: definition.productLabel,
        productUniquenessKey,
        transactionType: definition.transactionType,
        requirementStage: "lead_creation",
        lifecycleStatus: "dialogue",
        primaryBorrowerKind: definition.borrowerKind,
        primaryContactId: contact.id,
        primaryContactName: contact.name,
        primaryContactMobile: contact.mobile,
        cityLabel: input.city?.trim() || null,
        sourceCode: campaign?.claims.sourceCode || COMPASS_WEBSITE_SOURCE_CODE,
        sourceCampaignLabel: campaign?.claims.campaignLabel || "COMPASS Website",
        // Final compass-consent-v1 is written only by submit, after the review declarations.
        snapshot: {
          compassChannel: campaign ? "campaign" : "website",
          ...sanitizeDigitalAttribution(input as unknown as Record<string, unknown>),
          ...(campaign
            ? campaignOpportunityAttributionFields({
                claims: campaign.claims,
                decision: campaign.decision,
                snapshotId: campaign.snapshotId,
              })
            : {}),
          compassMobileVerified: otpOn,
          compassMobileVerification: !otpOn
            ? "unverified"
            : compassOtpMode() === "staging_test"
              ? "simulated"
              : "provider",
          compassProductCode: definition.enterpriseProductCode,
          ...(journeyConfig.dtoSource === "published_product_journey" && journeyConfig.journeyVersion
            ? { compassJourneyVersion: journeyConfig.journeyVersion }
            : {}),
          compassLendingType: definition.isSecured ? "secured" : "unsecured",
          compassBorrowerKind: definition.borrowerKind,
          ...(definition.borrowerKind === "company"
            ? { compassPendingCompanyResolution: true }
            : {}),
        },
        actorUserId: null,
      });
      } catch (error) {
        if (error instanceof CompassJourneyError) throw error;
        throw new CompassJourneyError(
          "OPPORTUNITY_CREATE_FAILED",
          "Unable to create your application right now. Please try again shortly.",
          502,
        );
      }
    }

    if (!row) {
      throw new CompassJourneyError(
        "OPPORTUNITY_CREATE_FAILED",
        "Unable to create your application right now. Please try again shortly.",
        502,
      );
    }

    try {
      const openSession = await prisma.quickCompareSession.findFirst({
        where: {
          organizationId: organizationIdForJourney,
          contactId: contact.id,
          linkedOpportunityId: null,
          status: { not: "redacted" },
        },
        orderBy: { lastInteractionAt: "desc" },
      });
      if (openSession) {
        await prisma.quickCompareSession.update({
          where: { id: openSession.id },
          data: { linkedOpportunityId: row.id },
        });
      }
      const sarthiToken = input.sarthiSessionToken?.trim();
      if (sarthiToken) {
        const hashed = createHash("sha256").update(sarthiToken).digest("hex");
        const sarthiSession = await prisma.quickCompareSession.findUnique({
          where: { publicTokenHash: hashed },
        });
        if (
          sarthiSession &&
          sarthiSession.organizationId === organizationIdForJourney &&
          sarthiSession.status !== "redacted" &&
          (!sarthiSession.linkedOpportunityId || sarthiSession.linkedOpportunityId === row.id) &&
          (!sarthiSession.contactId || sarthiSession.contactId === contact.id)
        ) {
          await prisma.quickCompareSession.update({
            where: { id: sarthiSession.id },
            data: { linkedOpportunityId: row.id, contactId: contact.id },
          });
          const sarthiProfile =
            sarthiSession.profileJson &&
            typeof sarthiSession.profileJson === "object" &&
            !Array.isArray(sarthiSession.profileJson)
              ? (sarthiSession.profileJson as Record<string, unknown>)
              : {};
          const confirmedAmount = validatedRequestedAmountRupees(sarthiProfile.additionalFunding);
          const confirmedCity = typeof sarthiProfile.city === "string" ? sarthiProfile.city.trim() : "";
          const verificationKind =
            sarthiProfile.mobileVerificationKind === "simulated" || sarthiProfile.mobileVerificationKind === "provider"
              ? sarthiProfile.mobileVerificationKind
              : sarthiProfile.mobileVerified === true
                ? compassOtpMode() === "staging_test"
                  ? "simulated"
                  : "provider"
                : "unverified";
          const currentSnapshot =
            row.snapshot && typeof row.snapshot === "object" && !Array.isArray(row.snapshot)
              ? (row.snapshot as Record<string, unknown>)
              : {};
          const attribution =
            sarthiSession.attributionJson &&
            typeof sarthiSession.attributionJson === "object" &&
            !Array.isArray(sarthiSession.attributionJson)
              ? (sarthiSession.attributionJson as Record<string, unknown>)
              : {};
          await enterpriseOpportunityRepository.updateOpportunity(organizationIdForJourney, row.id, {
            ...(row.requestedAmount == null && confirmedAmount != null ? { requestedAmount: confirmedAmount } : {}),
            ...(!row.cityLabel && confirmedCity ? { cityLabel: confirmedCity } : {}),
            snapshot: {
              ...currentSnapshot,
              compassMobileVerified: verificationKind !== "unverified",
              compassMobileVerification: verificationKind,
              compassAnswers: {
                ...((currentSnapshot.compassAnswers &&
                typeof currentSnapshot.compassAnswers === "object" &&
                !Array.isArray(currentSnapshot.compassAnswers)
                  ? currentSnapshot.compassAnswers
                  : {}) as Record<string, unknown>),
                ...(typeof sarthiProfile.fullName === "string" ? { displayName: sarthiProfile.fullName } : {}),
                ...(typeof sarthiProfile.mobile === "string" ? { mobile: sarthiProfile.mobile } : {}),
                ...(typeof sarthiProfile.email === "string" ? { email: sarthiProfile.email, personalEmail: sarthiProfile.email } : {}),
                ...(confirmedCity
                  ? { city: confirmedCity, residenceCity: confirmedCity, businessCity: confirmedCity }
                  : {}),
                ...(confirmedAmount != null
                  ? {
                      loanAmount: confirmedAmount,
                      requestedAmountLabel: String(confirmedAmount),
                      fundingRequirement: String(confirmedAmount),
                      additionalFunding: String(confirmedAmount),
                    }
                  : {}),
                ...(sarthiProfile.employmentType === "salaried" || sarthiProfile.employmentType === "self-employed"
                  ? { employmentTypeCode: sarthiProfile.employmentType }
                  : {}),
              },
              ...(typeof currentSnapshot.utmCampaign !== "string" && typeof attribution.utm_campaign === "string"
                ? { utmCampaign: attribution.utm_campaign }
                : {}),
              ...(typeof currentSnapshot.utm_campaign !== "string" && typeof attribution.utm_campaign === "string"
                ? { utm_campaign: attribution.utm_campaign }
                : {}),
            },
            updatedBy: "compass-customer-gateway",
          });
          if (confirmedCity) {
            const linked = await ecmContactRepository.findIdentityByMobile(
              organizationIdForJourney,
              contact.mobile,
            );
            if (linked && !linked.city?.trim()) {
              await ecmContactRepository.update(linked.id, {
                city: confirmedCity,
                modifiedBy: "compass-customer-gateway",
              });
            }
          }
          const referralRef =
            sanitizeGovernedReferralRef(attribution.referralRef) ??
            sanitizeGovernedReferralRef(input.referralRef);
          if (referralRef) {
            const current: Record<string, unknown> = {
              ...currentSnapshot,
              compassMobileVerified: verificationKind !== "unverified",
              compassMobileVerification: verificationKind,
            };
            if (typeof current.referralRef !== "string") {
              const resolved = await resolveCompassReferralRef(organizationId, referralRef);
              const snapshot = {
                ...current,
                compassMobileVerified: verificationKind !== "unverified",
                compassMobileVerification: verificationKind,
                ...compassReferralSnapshotFields(referralRef, resolved),
              };
              await enterpriseOpportunityRepository.updateOpportunity(organizationId, row.id, {
                snapshot: snapshot as typeof row.snapshot,
                ...(resolved?.kind === "wealth_partner" && !row.sourceWealthPartnerId
                  ? {
                      sourceWealthPartnerId: resolved.partnerId,
                      sourceContactId: resolved.contactId,
                      sourceContactName: resolved.displayName,
                    }
                  : {}),
                ...(resolved?.kind === "employee" && !row.sourceContactId
                  ? {
                      sourceContactId: resolved.contactId,
                      sourceContactName: resolved.displayName,
                    }
                  : {}),
                updatedBy: "compass-customer-gateway",
              });
            }
          }
        }
      }
    } catch {
      /* Linking a Saarathi session must not block COMPASS journey start. */
    }

    const journeyReferralRef = sanitizeGovernedReferralRef(input.referralRef);
    if (journeyReferralRef) {
      const current =
        row.snapshot && typeof row.snapshot === "object" && !Array.isArray(row.snapshot)
          ? (row.snapshot as Record<string, unknown>)
          : {};
      if (typeof current.referralRef !== "string") {
        try {
          const resolved = await resolveCompassReferralRef(organizationId, journeyReferralRef);
          const snapshot = { ...current, ...compassReferralSnapshotFields(journeyReferralRef, resolved) };
          await enterpriseOpportunityRepository.updateOpportunity(organizationId, row.id, {
            snapshot: snapshot as typeof row.snapshot,
            ...(resolved?.kind === "wealth_partner" && !row.sourceWealthPartnerId
              ? {
                  sourceWealthPartnerId: resolved.partnerId,
                  sourceContactId: resolved.contactId,
                  sourceContactName: resolved.displayName,
                }
              : {}),
            ...(resolved?.kind === "employee" && !row.sourceContactId
              ? {
                  sourceContactId: resolved.contactId,
                  sourceContactName: resolved.displayName,
                }
              : {}),
            updatedBy: "compass-customer-gateway",
          });
          row = { ...row, snapshot: snapshot as typeof row.snapshot };
        } catch {
          /* Referral resolution must not block journey start. */
        }
      }
    }

    const incomingAttribution = sanitizeDigitalAttribution(input as unknown as Record<string, unknown>);
    if (Object.keys(incomingAttribution).length) {
      const current = row.snapshot && typeof row.snapshot === "object" && !Array.isArray(row.snapshot)
        ? (row.snapshot as Record<string, unknown>)
        : {};
      const merged = mergeFirstTouchAttribution({ current, incoming: incomingAttribution });
      if (merged.wroteFirstTouch || merged.wroteSubsequent) {
        try {
          const snapshotJson = JSON.parse(JSON.stringify(merged.snapshot)) as typeof row.snapshot;
          await enterpriseOpportunityRepository.updateOpportunity(organizationId, row.id, {
            snapshot: snapshotJson,
            updatedBy: "compass-customer-gateway",
          });
          row = { ...row, snapshot: snapshotJson };
        } catch {
          /* Attribution persistence must not block journey start. */
        }
      } else {
        row = { ...row, snapshot: merged.snapshot as typeof row.snapshot };
      }
    }

    if (!pinAlreadySet(row.snapshot)) {
      try {
        const { snapshot: pinnedSnapshot } = await pinAdvantageOnOpportunity({
          organizationId,
          opportunityId: row.id,
          productCode: definition.enterpriseProductCode,
          caseReceivedAt: row.createdAt,
          snapshot: row.snapshot,
        });
        const snapshotJson = JSON.parse(JSON.stringify(pinnedSnapshot)) as typeof row.snapshot;
        await enterpriseOpportunityRepository.updateOpportunity(organizationId, row.id, {
          snapshot: snapshotJson,
          updatedBy: "compass-customer-gateway",
        });
        row = { ...row, snapshot: snapshotJson };
      } catch {
        /* Missing Advantage tables must not block journey start. */
      }
    }

    const journeyRef = newJourneyRef();
    const contactRef = contactRefFromId(contact.id);
    const journeySessionToken = issueCompassJourneyToken({
      journeyRef,
      contactRef,
      opportunityRef: row.opportunityNumber,
      productCode: input.productCode,
    });

    return {
      journeySessionToken,
      journeyRef,
      contactRef,
      opportunityRef: row.opportunityNumber,
      otpRequired: otpOn,
      mobileVerified: otpOn,
      campaignEmail: campaignEmailForResponse(campaign),
      dtoSource: "enterprise_compass_journey",
    };
  },

  async patchAnswers(token: string, patch: CompassJourneyAnswersPatch) {
    const claims = verifyCompassJourneyToken(token);
    const { organizationId, row } = await verifySessionClaims(claims);
    const definition = getCompassProductDefinition(claims.productCode);
    const pin = await requirePinnedJourney(organizationId, claims.productCode, row.snapshot);
    const config = await buildCompassJourneyConfig(organizationId, claims.productCode, pin);
    const configuredIds = config.fields.map((field) => field.fieldId);
    const storedAnswers =
      row.snapshot && typeof row.snapshot === "object" && "compassAnswers" in row.snapshot
        ? ((row.snapshot as { compassAnswers?: Record<string, string | number | boolean | null> })
            .compassAnswers ?? {})
        : {};
    const sanitizedAnswers: Record<string, string | number | boolean | null> = {
      ...quarantineInapplicableAnswers(
        config.fields as PublicQuestionField[],
        sanitizeCompassJourneyAnswers(
          claims.productCode,
          projectPublishedPersistenceAliases({ ...storedAnswers, ...patch.answers }, configuredIds),
          configuredIds,
          publishedJourneyAnswerAuthority(config),
        ),
      ).answers,
    };
    for (const key of ["requestedAmountLabel", "loanAmount", "fundingRequirement", "freshFunding", "additionalFunding"] as const) {
      if (sanitizedAnswers[key] == null) continue;
      const limit = assertRequestedAmountWithinProductLimit({
        enterpriseProductCode: definition.enterpriseProductCode,
        amountRupees: sanitizedAnswers[key],
      });
      if (!limit.ok) {
        throw new CompassJourneyError(limit.code, limit.message, 400);
      }
      sanitizedAnswers[key] = key === "loanAmount" ? limit.amount : String(limit.amount);
    }
    for (const field of config.fields) {
      if (!field.slider) continue;
      const raw = sanitizedAnswers[field.fieldId];
      if (raw == null) continue;
      const value = field.slider.unit === "years_months"
        ? experienceMonthsFromYears(String(raw).trim())
        : capturedWholeNumber(raw);
      const numeric = field.slider.unit === "years_months" && value != null ? value / 12 : value;
      if (numeric == null || (field.min != null && numeric < field.min) || (field.max != null && numeric > field.max)) {
        const enquiry = getApprovedCustomerEnquiryAmountRange(definition.enterpriseProductCode);
        const isEnquiry = field.slider.unit === "currency" && enquiry && field.min === enquiry.min && field.max === enquiry.max;
        throw new CompassJourneyError(
          "ANSWER_OUT_OF_RANGE",
          isEnquiry ? customerEnquiryAmountMessage(enquiry) : "Please check the value you entered.",
          400,
        );
      }
    }
    if (
      sanitizedAnswers[HOME_LOAN_AGE_FIELD_ID] != null &&
      String(sanitizedAnswers[HOME_LOAN_AGE_FIELD_ID]).trim() !== ""
    ) {
      const age = parseHomeLoanEntryAge(sanitizedAnswers[HOME_LOAN_AGE_FIELD_ID]);
      if (age == null) {
        throw new CompassJourneyError(
          "INVALID_AGE",
          "Enter your age as a whole number from 18 to 80.",
          400,
        );
      }
      sanitizedAnswers[HOME_LOAN_AGE_FIELD_ID] = String(age);
    }
    if (
      sanitizedAnswers[HOME_LOAN_RESIDENCY_FIELD_ID] != null &&
      String(sanitizedAnswers[HOME_LOAN_RESIDENCY_FIELD_ID]).trim() !== ""
    ) {
      const residency = parseHomeLoanResidency(sanitizedAnswers[HOME_LOAN_RESIDENCY_FIELD_ID]);
      if (!residency) {
        throw new CompassJourneyError("INVALID_RESIDENCY", "Select a residency status.", 400);
      }
      sanitizedAnswers[HOME_LOAN_RESIDENCY_FIELD_ID] = residency;
    }
    if (
      sanitizedAnswers[HOME_LOAN_PROPERTY_CITY_FIELD_ID] != null &&
      String(sanitizedAnswers[HOME_LOAN_PROPERTY_CITY_FIELD_ID]).trim() !== ""
    ) {
      const city = resolveCityMasterIdentity(String(sanitizedAnswers[HOME_LOAN_PROPERTY_CITY_FIELD_ID]));
      if (!city) {
        throw new CompassJourneyError(
          "INVALID_PROPERTY_CITY",
          "Select a property city from the city list.",
          400,
        );
      }
      sanitizedAnswers[HOME_LOAN_PROPERTY_CITY_FIELD_ID] = city.id;
    }
    const governedAnswers = projectGovernedAnalyzeAnswers(definition.enterpriseProductCode, sanitizedAnswers);
    if (definition.enterpriseProductCode === "PERSONAL_LOAN") {
      const checked = validatePersonalLoanAnswers(governedAnswers, "partial");
      if (!checked.ok) {
        throw new CompassJourneyError(checked.errors[0] ?? "INVALID_ANSWER", "Those answers cannot be saved together.", 400);
      }
    }
    if (definition.enterpriseProductCode === "LAP") {
      const checked = validateLapAnswers(governedAnswers, "partial");
      if (!checked.ok) {
        throw new CompassJourneyError(checked.errors[0] ?? "INVALID_ANSWER", "Those answers cannot be saved together.", 400);
      }
    }
    if (definition.enterpriseProductCode === "BUSINESS_LOAN_UNSECURED") {
      const checked = validateUnsecuredBusinessLoanAnswers(governedAnswers, "partial");
      if (!checked.ok) {
        throw new CompassJourneyError(checked.errors[0] ?? "INVALID_ANSWER", "Those answers cannot be saved together.", 400);
      }
    }
    if (definition.enterpriseProductCode === "EDUCATION_LOAN") {
      const checked = validateEducationLoanAnswers(sanitizedAnswers, "partial");
      if (!checked.ok) {
        throw new CompassJourneyError(checked.errors[0] ?? "INVALID_ANSWER", "Those answers cannot be saved together.", 400);
      }
    }
    if (definition.enterpriseProductCode === "WORKING_CAPITAL_SECURED" || definition.enterpriseProductCode === "WORKING_CAPITAL_UNSECURED") {
      if (sanitizedAnswers.hasExistingFacilities === "yes" && sanitizedAnswers.existingFacilities) {
        const checked = validateWorkingCapitalFacilities(sanitizedAnswers.existingFacilities);
        if (!checked.ok) {
          throw new CompassJourneyError(checked.errors[0] ?? "INVALID_ANSWER", "Those facility answers cannot be saved.", 400);
        }
      }
    }
    const sessionAnswers = {
      ...projectAuthenticatedSessionIdentity(
        sanitizedAnswers,
        {
          mobile: row.primaryContactMobile,
          displayName: row.primaryContactName,
        },
        config.fields,
      ),
    };
    for (const key of Object.keys(sanitizedAnswers)) delete sanitizedAnswers[key];
    Object.assign(sanitizedAnswers, sessionAnswers);

    const mapped = answersToSnapshotFields(sanitizedAnswers);
    if (
      definition.enterpriseProductCode === "BUSINESS_LOAN_UNSECURED" &&
      !mapped.borrowerFields.employmentTypeCode &&
      mapped.borrowerFields.constitution === "individual"
    ) {
      mapped.borrowerFields.employmentTypeCode = "self-employed-professional";
    }
    if (definition.enterpriseProductCode === "LAP") {
      const checked = validateLapAnswers(
        projectGovernedAnalyzeAnswers(definition.enterpriseProductCode, sanitizedAnswers),
        "partial",
      );
      if (checked.ok && checked.transaction) mapped.productFields.transactionType = checked.transaction;
    }
    mapped.productFields.lendingType = definition.isSecured ? "secured" : "unsecured";
    mapped.productFields.transactionType = definition.transactionType;

    let companyId: string | undefined;
    let companyName: string | undefined;
    if (definition.hasBusinessFields) {
      const resolvedName = acceptableEnterpriseCompanyName(mapped.borrowerFields.companyName);
      if (resolvedName) {
        try {
          const company = await resolveRelatedCompany({
            organizationId,
            contactId: row.primaryContactId,
            companyName: resolvedName,
            constitution: mapped.borrowerFields.constitution,
            annualTurnover: mapped.borrowerFields.annualTurnoverLabel || mapped.borrowerFields.annualTurnover,
          });
          companyId = company?.id;
          companyName = company?.companyName || resolvedName;
        } catch {
          throw new CompassJourneyError(
            "COMPANY_CREATE_FAILED",
            "Unable to save business details right now. Please try again shortly.",
            502,
          );
        }
      }
    }

    const preferenceSubmission = compassPreferenceSubmission(patch.answers);
    const resolvedLenders = await resolveAnswerSaveLenderSelection({
      snapshot: row.snapshot,
      submitted: patch.answers,
      loadEligible: async () => {
        if (usesGovernedSelectionCatalogue(definition.enterpriseProductCode)) {
          if (String(patch.answers.selectedLenderPreferences ?? "").trim() === "[]") return [];
          return loadGovernedSelectionCards({
            organizationId,
            productCode: claims.productCode,
            answers: sanitizedAnswers,
            borrowerFields: mapped.borrowerFields,
            productFields: mapped.productFields,
            mobile: row.primaryContactMobile,
            displayName: row.primaryContactName,
            fields: config.fields,
          });
        }
        const requestedForSelection =
          validatedRequestedAmountRupees(sanitizedAnswers.loanAmount) ??
          validatedRequestedAmountRupees(sanitizedAnswers.requestedAmountLabel) ??
          validatedRequestedAmountRupees(sanitizedAnswers.fundingRequirement) ??
          validatedRequestedAmountRupees(sanitizedAnswers.freshFunding) ??
          validatedRequestedAmountRupees(sanitizedAnswers.additionalFunding) ??
          validatedRequestedAmountRupees(row.requestedAmount);
        const eligible = await loadRegistryRecommendationCards({
          organizationId,
          opportunityId: row.id,
          requestedAmount: requestedForSelection,
        });
        return eligible.cards;
      },
    });
    const selectedLenders = await withoutTransferIncumbent(
      organizationId,
      claims.productCode,
      sanitizedAnswers,
      resolvedLenders,
    );
    if (preferenceSubmission !== "absent" || selectedLenders.length > 0 || resolvedLenders.length > 0) {
      Object.assign(sanitizedAnswers, preferenceAnswers(selectedLenders));
    }
    const selectedLender = selectedLenders[0] ?? null;

    const snapshot = stampCompassCustomerSelection({
      ...(typeof row.snapshot === "object" && row.snapshot ? row.snapshot : {}),
      compassBorrowerFields: mapped.borrowerFields,
      compassProductFields: mapped.productFields,
      compassAnswers: sanitizedAnswers,
      compassSelectedLender: selectedLender,
      compassSelectedLenders: selectedLenders,
      compassUpdatedAt: new Date().toISOString(),
      ...(companyId ? { compassPendingCompanyResolution: false } : {}),
    }, selectedLenders, new Date().toISOString());

    const displayName = parseCompassDisplayName(
      typeof sanitizedAnswers.displayName === "string" ? sanitizedAnswers.displayName : undefined,
    );
    const personalEmail = parseCompassOptionalEmail(
      typeof sanitizedAnswers.personalEmail === "string" ? sanitizedAnswers.personalEmail : undefined,
    );
    if (!personalEmail.ok) {
      throw new CompassJourneyError("INVALID_EMAIL", personalEmail.message, 400);
    }
    const persistName = displayName.ok && shouldPersistContactName(row.primaryContactName, displayName.value);
    if (row.primaryContactId && (persistName || (personalEmail.ok && personalEmail.value) || mapped.city)) {
      await ecmContactRepository.update(row.primaryContactId, {
        ...(persistName ? { name: displayName.value } : {}),
        ...(personalEmail.ok && personalEmail.value ? { personalEmail: personalEmail.value } : {}),
        ...(mapped.city ? { city: mapped.city } : {}),
        modifiedBy: "compass-customer-gateway",
      });
    }

    await enterpriseOpportunityRepository.updateOpportunity(organizationId, row.id, {
      snapshot: JSON.parse(JSON.stringify(snapshot)),
      requestedAmount: mapped.requestedAmount ?? row.requestedAmount,
      ...(mapped.city ? { cityLabel: mapped.city } : {}),
      ...(capturedBorrowerAgeYears(mapped.borrowerFields.ageYears) != null
        ? { borrowerAgeYears: capturedBorrowerAgeYears(mapped.borrowerFields.ageYears) }
        : {}),
      ...(toIntegerRupees(mapped.borrowerFields.monthlyIncomeLabel) != null
        ? { monthlyIncomeRupees: toIntegerRupees(mapped.borrowerFields.monthlyIncomeLabel) }
        : {}),
      ...capturedOpportunityFacts(mapped),
      ...(storedAnswers.monthlyIncomeLabel != null && sanitizedAnswers.monthlyIncomeLabel == null
        ? { monthlyIncomeRupees: null }
        : {}),
      ...(storedAnswers.businessConstitution != null && sanitizedAnswers.businessConstitution == null
        ? { borrowerLegalConstitution: null }
        : {}),
      primaryBorrowerKind: definition.borrowerKind,
      employmentTypeCode: mapped.borrowerFields.employmentTypeCode || row.employmentTypeCode,
      ...(persistName ? { primaryContactName: displayName.value } : {}),
      ...(personalEmail.ok && personalEmail.value ? { primaryContactEmail: personalEmail.value } : {}),
      ...(companyId ? { companyId, companyName } : {}),
      ...(mapped.borrowerFields.constitution
        ? { borrowerLegalConstitution: mapped.borrowerFields.constitution }
        : {}),
      updatedBy: "compass-customer-gateway",
    });

    return { saved: true, opportunityRef: row.opportunityNumber };
  },

  async resume(token: string, attribution?: Record<string, unknown>) {
    const claims = verifyCompassJourneyToken(token);
    const { organizationId, row } = await verifySessionClaims(claims);
    const incomingAttribution = sanitizeDigitalAttribution(attribution ?? {});
    if (Object.keys(incomingAttribution).length) {
      const current = row.snapshot && typeof row.snapshot === "object" && !Array.isArray(row.snapshot)
        ? (row.snapshot as Record<string, unknown>)
        : {};
      const merged = mergeFirstTouchAttribution({ current, incoming: incomingAttribution });
      if (merged.wroteFirstTouch || merged.wroteSubsequent) {
        try {
          const snapshotJson = JSON.parse(JSON.stringify(merged.snapshot)) as typeof row.snapshot;
          await enterpriseOpportunityRepository.updateOpportunity(organizationId, row.id, {
            snapshot: snapshotJson,
            updatedBy: "compass-customer-gateway",
          });
          row.snapshot = snapshotJson;
        } catch {
          /* Attribution persistence must not block journey resume. */
        }
      }
    }
    await requirePinnedJourney(organizationId, claims.productCode, row.snapshot);
    const stored =
      row.snapshot && typeof row.snapshot === "object" && "compassAnswers" in row.snapshot
        ? ((row.snapshot as { compassAnswers?: Record<string, unknown> }).compassAnswers ?? {})
        : {};
    const answers = await revalidatedResumeAnswers(
      organizationId,
      claims.productCode,
      row,
      omitSensitiveResumeAnswers(stored),
    );
    const name = isCompassPlaceholderName(row.primaryContactName) ? null : row.primaryContactName;
    return sanitizePublicPayload({
      opportunityRef: row.opportunityNumber,
      mobileVerified: row.snapshot &&
        typeof row.snapshot === "object" &&
        (row.snapshot as { compassMobileVerified?: boolean }).compassMobileVerified === true,
      displayName: name,
      personalEmail: row.primaryContactEmail,
      answers,
      journeyVersion: pinnedJourneyVersion(row.snapshot),
      dtoSource: "enterprise_compass_resume",
    });
  },

  async analyze(token: string): Promise<CompassAnalysisDto> {
    const claims = verifyCompassJourneyToken(token);
    const { organizationId, row } = await verifySessionClaims(claims);
    const detail = await buildDetail(organizationId, row.id);
    const snapshotAnswers: Record<string, string | number | undefined> =
      detail.productFields && detail.borrowerFields
        ? snapshotAnswerFields(detail.borrowerFields, detail.productFields)
        : {};

    const definition = getCompassProductDefinition(claims.productCode);
    const pin = await requirePinnedJourney(organizationId, claims.productCode, row.snapshot);
    const config = await buildCompassJourneyConfig(organizationId, claims.productCode, pin);
    const storedAnswers =
      row.snapshot && typeof row.snapshot === "object" && "compassAnswers" in row.snapshot
        ? ((row.snapshot as { compassAnswers?: Record<string, string | number | boolean | null> })
            .compassAnswers ?? {})
        : {};
    const readinessAnswers = analysisAnswers({
      enterpriseProductCode: definition.enterpriseProductCode,
      storedAnswers,
      snapshotAnswers,
      mobile: row.primaryContactMobile,
      displayName: row.primaryContactName,
      fields: config.fields,
    });
    const readiness = recommendationReadiness(config.fields as PublicQuestionField[], readinessAnswers);
    if (
      definition.enterpriseProductCode === "WORKING_CAPITAL_SECURED" ||
      definition.enterpriseProductCode === "WORKING_CAPITAL_UNSECURED"
    ) {
      const vintage = readinessAnswers.businessVintageYears;
      const preliminary = evaluateWorkingCapitalPreliminaryGate({
        vintageYears: vintage == null ? undefined : String(vintage),
        historicalTurnover: [
          readinessAnswers.turnoverTwoYearsPrior == null ? undefined : String(readinessAnswers.turnoverTwoYearsPrior),
          readinessAnswers.turnoverLastCompletedYear == null ? undefined : String(readinessAnswers.turnoverLastCompletedYear),
        ],
      });
      if (preliminary.status === "executive_follow_up") readiness.ready = true;
    }
    const cityAnswer = readinessAnswers[HOME_LOAN_PROPERTY_CITY_FIELD_ID];
    if (
      config.fields.some((field) => field.fieldId === HOME_LOAN_PROPERTY_CITY_FIELD_ID && field.required) &&
      cityAnswer != null &&
      String(cityAnswer).trim() !== "" &&
      !resolveCityMasterIdentity(String(cityAnswer)) &&
      !readiness.missingPublicFieldKeys.includes(HOME_LOAN_PROPERTY_CITY_FIELD_ID)
    ) {
      readiness.missingPublicFieldKeys.push(HOME_LOAN_PROPERTY_CITY_FIELD_ID);
      readiness.ready = false;
    }
    const requestedAmount =
      parseLoanAmount(snapshotAnswers.loanAmount) ||
      parseLoanAmount(readinessAnswers.fundingRequirement) ||
      parseLoanAmount(readinessAnswers.freshFunding) ||
      parseLoanAmount(readinessAnswers.additionalFunding) ||
      parseLoanAmount(readinessAnswers.requestedAmountLabel) ||
      parseLoanAmount(row.requestedAmount) ||
      null;
    const requestedAmountMax = getApprovedMaxRequestedAmountRupees(definition.enterpriseProductCode);
    if (!readiness.ready) {
      return sanitizePublicPayload({
        recommendations: {
          status: "pending" as const,
          message: "A few details are still needed before we can prepare guidance.",
          cards: [],
          dtoSource: "enterprise_compass_recommendations" as const,
        },
        advantage: null,
        sarathiMessages: [],
        requestedAmount,
        requestedAmountMax,
        missingPublicFieldKeys: readiness.missingPublicFieldKeys,
        dtoSource: "enterprise_compass_analysis" as const,
        assessmentOutcome: compassAssessmentOutcome({
          status: "pending",
          cards: [],
          assistedOffer: null,
        }),
      });
    }

    let advantage: Awaited<ReturnType<typeof computeCompassAdvantage>> | null = null;
    let recommendations: CompassAnalysisDto["recommendations"];
    let roiCategoryStatement: string | null = null;
    const roiCategoryRows = await loadRoiCategoryRows(organizationId);
    const scoringRows = await loadCommercialScoringRows(organizationId);
    const published =
      pin == null
        ? null
        : await resolvePublishedJourney(organizationId, definition.enterpriseProductCode, pin);
    if (definition.enterpriseProductCode === "PERSONAL_LOAN") {
      const programmes = await loadPublishedFoundationProgrammes(organizationId, ["PERSONAL_LOAN"]);
      const governed = executePersonalLoanJourney({ answers: readinessAnswers, programmes, roiRows: roiCategoryRows, scoringRows });
      if (governed.errors.length > 0) {
        throw new CompassJourneyError(
          governed.errors[0] ?? "INVALID_ANSWER",
          "Those answers cannot be assessed together.",
          400,
        );
      }
      recommendations = governed.recommendations;
      advantage = null;
    } else if (definition.enterpriseProductCode === "LAP") {
      const programmes = await loadPublishedFoundationProgrammes(organizationId, ["LAP"]);
      const governed = executeLapJourney({
        answers: readinessAnswers,
        programmes,
        roiRows: roiCategoryRows,
        scoringRows,
        incumbentLenderId: await resolveTransferIncumbentLenderId(organizationId, claims.productCode, storedAnswers),
      });
      if (governed.errors.length > 0) {
        throw new CompassJourneyError(
          governed.errors[0] ?? "INVALID_ANSWER",
          "Those answers cannot be assessed together.",
          400,
        );
      }
      recommendations = governed.recommendations;
      advantage = null;
    } else if (definition.enterpriseProductCode === "BUSINESS_LOAN_UNSECURED") {
      const programmes = await loadPublishedFoundationProgrammes(organizationId, ["BUSINESS_LOAN_UNSECURED"]);
      const governed = executeUnsecuredBusinessLoanJourney({ answers: readinessAnswers, programmes, roiRows: roiCategoryRows, scoringRows });
      if (governed.errors.length > 0) {
        throw new CompassJourneyError(governed.errors[0] ?? "INVALID_ANSWER", "Those answers cannot be assessed together.", 400);
      }
      recommendations = governed.recommendations;
      advantage = null;
    } else if (definition.enterpriseProductCode === "EDUCATION_LOAN") {
      const published = await loadPublishedFoundationProgrammes(organizationId, ["EDUCATION_LOAN"]);
      const governed = executeEducationLoanJourney({
        answers: readinessAnswers,
        programmes: published.map((row) => ({ ...row.programme, label: row.lenderName })),
        roiCategoryRows,
        scoringRows,
      });
      roiCategoryStatement = roiCategoryAuthorityStatement(governed.roiCategoryConfiguration);
      if (governed.errors.length > 0) {
        throw new CompassJourneyError(governed.errors[0] ?? "INVALID_ANSWER", "Those answers cannot be assessed together.", 400);
      }
      recommendations = governed.recommendations;
      advantage = null;
    } else if (definition.enterpriseProductCode === "WORKING_CAPITAL_SECURED" || definition.enterpriseProductCode === "WORKING_CAPITAL_UNSECURED") {
      const published = await loadPublishedFoundationProgrammes(organizationId, [
        "WORKING_CAPITAL_SECURED",
        "WORKING_CAPITAL_UNSECURED",
      ]);
      const governed = executeWorkingCapitalJourney({
        answers: readinessAnswers,
        programmes: published.map((row) => ({
          programmeId: row.programme.code,
          productCode: row.programme.productCode ?? "",
          lenderId: row.programme.lenderId,
          lenderName: row.lenderName,
          minRoiExact: row.programme.minRoiExact,
          maxLoanAmountExact: row.programme.maxLoanAmountExact,
          maxLtvExact: row.programme.maxLtvExact,
          maxDbrExact: row.programme.maxDbrExact,
          minIncomeExact: row.programme.minIncomeExact,
        })),
        bureauAssessment:
          row.snapshot && typeof row.snapshot === "object" && "workingCapitalBureauAssessment" in row.snapshot
            ? String((row.snapshot as { workingCapitalBureauAssessment?: { band?: string } }).workingCapitalBureauAssessment?.band ?? "") || null
            : null,
        roiCategoryRows,
        scoringRows,
        productCode: classifyWorkingCapitalProduct(String(readinessAnswers.collateralChoice ?? "")) ?? definition.enterpriseProductCode,
      });
      roiCategoryStatement = roiCategoryAuthorityStatement(governed.roiCategoryConfiguration);
      if (governed.errors.length > 0 && governed.gate === "invalid") {
        throw new CompassJourneyError(governed.errors[0] ?? "INVALID_ANSWER", "Those answers cannot be assessed together.", 400);
      }
      recommendations = governed.recommendations;
      advantage = null;
    } else if (usesHomeLoanRecommendationEngine(definition.enterpriseProductCode)) {
      try {
        const assessed = await evaluateAndPersistCompassHomeLoanAssessment({
          organizationId,
          opportunityId: row.id,
          productCode: claims.productCode,
          snapshot: row.snapshot,
          journeySessionRef: row.id,
        });
        recommendations = projectHlBtEngineRecommendations(assessed.result);
        const storedLenderRef =
          typeof storedAnswers.selectedLenderRef === "string" ? storedAnswers.selectedLenderRef : null;
        const selectedLenderRef =
          storedLenderRef &&
          transferIncumbentReference(claims.productCode, storedAnswers) &&
          !assessed.result.cards.some((card) => `lender:${card.lenderId}` === storedLenderRef)
            ? null
            : storedLenderRef;
        const base = authoritativeAdvantageBase({
          result: assessed.result,
          selectedLenderRef,
        });
        const selectedCard =
          base.kind === "tentative_offer"
            ? assessed.result.cards.find((card) => `lender:${card.lenderId}` === base.lenderRef)
            : undefined;
        const engineRequested =
          selectedCard?.requiredAmountRupees ??
          assessed.result.assisted?.requestedAmountRupees ??
          requestedAmount;
        if (base.kind === "tentative_offer") {
          try {
            advantage = await computeCompassAdvantage({
              organizationId,
              opportunityId: row.id,
              opportunityReference: row.opportunityNumber,
              productCode: claims.productCode,
              loanAmount: engineRequested ?? undefined,
              calculationBaseAmount: base.amountRupees,
              calculationBaseKind: "tentative_offer",
              caseReceivedAt: row.createdAt,
              snapshot: row.snapshot,
              persist: true,
            });
            await persistCompassAdvantageCommitment({
              organizationId,
              opportunityId: row.id,
              productCode: definition.enterpriseProductCode,
              advantage,
            });
          } catch {
            advantage = null;
          }
        }
      } catch {
        recommendations = {
          status: "unavailable",
          message: "Published lender programmes are temporarily unavailable.",
          cards: [],
          dtoSource: "enterprise_compass_recommendations",
        };
        advantage = null;
      }
    } else {
      advantage = await computeCompassAdvantage({
        organizationId,
        opportunityId: row.id,
        opportunityReference: row.opportunityNumber,
        productCode: claims.productCode,
        loanAmount: requestedAmount ?? undefined,
        caseReceivedAt: row.createdAt,
        snapshot: row.snapshot,
        persist: true,
      });
      await persistCompassAdvantageCommitment({
        organizationId,
        opportunityId: row.id,
        productCode: definition.enterpriseProductCode,
        advantage,
      });
      const executor = resolvePublicRecommendationExecutor(
        pin == null ? null : (published?.recommendationBinding ?? "unavailable"),
      );
      if (executor === "none") {
        recommendations = {
          status: "unavailable",
          message: "Published programme guidance is not configured for this application.",
          cards: [],
          dtoSource: "enterprise_compass_recommendations",
        };
      } else {
        try {
          recommendations = await loadRegistryRecommendationCards({
            organizationId,
            opportunityId: row.id,
            requestedAmount:
              validatedRequestedAmountRupees(requestedAmount) ??
              validatedRequestedAmountRupees(row.requestedAmount),
          });
        } catch {
          recommendations = {
            status: "unavailable",
            message: "Published lender programmes are temporarily unavailable.",
            cards: [],
            dtoSource: "enterprise_compass_recommendations",
          };
        }
      }
    }

    const sanitized = sanitizePublicPayload({
      recommendations,
      assessmentOutcome: compassAssessmentOutcome(recommendations),
      advantage,
      sarathiMessages: [],
      requestedAmount,
      requestedAmountMax,
      missingPublicFieldKeys: [],
      roiCategoryStatement,
      dtoSource: "enterprise_compass_analysis" as const,
    });
    if (recommendations.status === "ready") {
      sanitized.recommendations = {
        ...sanitized.recommendations,
        cards: attachPublicSelectionIdentities(sanitized.recommendations.cards, recommendations.cards),
      };
    }
    try {
      const current = await enterpriseOpportunityRepository.requireOpportunity(organizationId, row.id);
      const remembered = rememberOriginalCompassRecommendation(current.snapshot, {
        recordedAt: new Date().toISOString(),
        journeyVersion: pinnedJourneyVersion(current.snapshot),
        recommendationBinding: published?.recommendationBinding ?? null,
        cards: sanitized.recommendations.cards,
        answers: readinessAnswers,
        status: recommendations.status,
      });
      if (remembered.changed) {
        await enterpriseOpportunityRepository.updateOpportunity(organizationId, row.id, {
          snapshot: JSON.parse(JSON.stringify(remembered.snapshot)),
          updatedBy: "compass-customer-gateway",
        });
      }
    } catch {
      // The customer response is already computed. History storage must not fail the journey.
    }
    return sanitized;
  },

  async getLod(token: string): Promise<CompassLodDto> {
    const claims = verifyCompassJourneyToken(token);
    const { organizationId, row } = await verifySessionClaims(claims);
    const detail = await buildDetail(organizationId, row.id);
    const { generateAndPersistOpportunityLod, loadPersistedOpportunityLod } = await import(
      "@server/services/document-requests/opportunity-lod.service"
    );
    const { loadAuthoritativeLoanDocumentMaster } = await import(
      "@server/services/enterprise-document-master/document-master.service"
    );
    let generateError: string | null = null;
    try {
      await generateAndPersistOpportunityLod({
        organizationId,
        opportunityId: row.id,
        actorUserId: "compass-customer-gateway",
      });
    } catch (error) {
      if (!(error instanceof Error) || error.name !== "EdieLodCertificationError") {
        throw error;
      }
      generateError = error.message;
    }
    const persisted = await loadPersistedOpportunityLod({
      organizationId,
      opportunityId: row.id,
    });
    if (!persisted?.items.length && generateError) {
      return {
        items: [],
        completionPercent: 0,
        mandatoryPending: 0,
        dtoSource: "enterprise_compass_lod",
        warning: generateError,
      };
    }
    const masterRecords = await loadAuthoritativeLoanDocumentMaster(organizationId);
    return projectCompassLod(detail, {
      masterRecords,
      persistedItems: persisted?.items,
    });
  },

  async uploadDocuments(
    token: string,
    files: Array<{
      file: File;
      typeRef?: string | null;
      relativePath?: string | null;
    }>,
  ) {
    const claims = verifyCompassJourneyToken(token);
    const { organizationId, row } = await verifySessionClaims(claims);

    const prepared: Array<{
      entry: (typeof files)[number];
      bytes: Buffer;
      mimeType: string;
    }> = [];

    for (const entry of files) {
      const bytes = Buffer.from(await entry.file.arrayBuffer());
      const validation = validateCompassCustomerUpload({
        fileName: entry.file.name,
        mimeType: entry.file.type || "",
        sizeBytes: bytes.byteLength,
      });
      if (!validation.ok) {
        await enterpriseActivityService.emitBestEffort({
          eventKind: EAR_EVENT_KINDS.DOCUMENTS,
          sourceSystem: EAR_SOURCE_SYSTEMS.DOCUMENT,
          sourceEventId: `compass-upload-rejected:${row.id}:${randomUUID()}`,
          title: "rejected an unsupported COMPASS upload",
          summary: `Unsupported upload attempt for opportunity ${row.opportunityNumber}.`,
          payload: {
            channel: "website_compass",
            reasonCode: validation.code,
            fileExtension: getFileExtension(entry.file.name) || null,
            mimeType: entry.file.type?.trim() || null,
            rejectionCategory: "policy_violation",
          },
          opportunityId: row.id,
          contactId: row.primaryContactId,
          actorName: "COMPASS Customer",
        });
        throw new CompassUploadRejectedError({
          code: validation.code,
          message: validation.message,
          httpStatus: validation.httpStatus,
        });
      }
      prepared.push({
        entry,
        bytes,
        mimeType: validation.mimeType,
      });
    }

    const uploaded: string[] = [];

    for (const { entry, bytes, mimeType } of prepared) {
      assertMalwareScanPolicy();
      const typeRef = entry.typeRef?.trim() || "doc:other:unclassified";
      const displayName = entry.relativePath?.trim() || entry.file.name;
      const contentSha256 = createHash("sha256").update(bytes).digest("hex");
      const persisted = await enterpriseTransactionDocumentService.upsertForOrganization(organizationId, {
        opportunityId: row.id,
        opportunityNumber: row.opportunityNumber,
        clientRecordId: stableDocumentIdempotencyKey({
          opportunityId: row.id,
          typeRef,
          contentSha256,
        }),
        contactId: row.primaryContactId,
        customerId: row.primaryContactId,
        typeRef,
        categoryLabel: entry.relativePath?.includes("/")
          ? entry.relativePath.split("/")[0] || "COMPASS Upload"
          : "COMPASS Upload",
        originalFilename: entry.file.name,
        displayName,
        mimeType,
        fileSizeBytes: bytes.byteLength,
        status: "active",
        uploadSource: CUSTOMER_PORTAL_UPLOAD_SOURCE,
        uploadedBy: "compass-customer",
        contentBase64: bytes.toString("base64"),
      });
      uploaded.push(displayName);

      await enterpriseActivityService.emitBestEffort({
        eventKind: EAR_EVENT_KINDS.DOCUMENTS,
        sourceSystem: EAR_SOURCE_SYSTEMS.DOCUMENT,
        sourceEventId: `compass-doc:${persisted.id}:uploaded`,
        title: "uploaded a document via COMPASS",
        summary: `Customer uploaded ${displayName} for opportunity ${row.opportunityNumber}.`,
        payload: {
          channel: "website_compass",
          typeRef,
          relativePath: entry.relativePath?.trim() || null,
          uploadSource: CUSTOMER_PORTAL_UPLOAD_SOURCE,
        },
        opportunityId: row.id,
        contactId: row.primaryContactId,
        documentId: persisted.id,
        actorName: "COMPASS Customer",
      });
    }

    return {
      uploadedCount: uploaded.length,
      uploaded,
      lod: await this.getLod(token),
    };
  },

  async submit(token: string, input: CompassSubmitRequest): Promise<CompassSubmitResponse> {
    if (!input.consentAccepted || !input.lenderShareAccepted || !input.declarationsAccepted) {
      throw new CompassJourneyError(
        "CONSENT_REQUIRED",
        "Privacy, lender share, and declarations are required to submit.",
        400,
      );
    }
    const claims = verifyCompassJourneyToken(token);
    const { organizationId, row } = await verifySessionClaims(claims);
    const definition = getCompassProductDefinition(claims.productCode);

    if (SUBMITTED_STATUSES.has(row.lifecycleStatus) && snapshotHasOperationalHandoff(row.snapshot)) {
      const lod = await this.getLod(token);
      const submittedAt =
        row.snapshot &&
        typeof row.snapshot === "object" &&
        typeof (row.snapshot as { compassSubmittedAt?: unknown }).compassSubmittedAt === "string"
          ? (row.snapshot as { compassSubmittedAt: string }).compassSubmittedAt
          : "";
      if (submittedAt) {
        await queueCompassApplicationConfirmation({
          organizationId,
          opportunity: row,
          lod,
          submittedAt,
        }).catch(() => undefined);
      }
      return {
        submitted: true,
        reference: row.opportunityNumber,
        message: "Your application has already been submitted. We will contact you with next steps.",
        pendingItems:
          lod.mandatoryPending > 0
            ? [`${lod.mandatoryPending} mandatory document(s) still pending`]
            : [],
        dtoSource: "enterprise_compass_submission",
      };
    }

    if (isCompassPlaceholderName(row.primaryContactName)) {
      throw new CompassJourneyError(
        "NAME_REQUIRED",
        "Please enter your full name before submitting.",
        400,
      );
    }

    const storedAnswers =
      ((row.snapshot as Record<string, unknown> | null)?.compassAnswers as Record<
        string,
        string | number | boolean | null
      >) || {};
    if (transferIncumbentReference(claims.productCode, storedAnswers)) {
      const incumbent = await loadTransferIncumbentGuard(organizationId, claims.productCode, storedAnswers);
      const destinations = [
        ...readCompassSelectedLenders(row.snapshot),
        {
          lenderRef: String(storedAnswers.selectedLenderRef ?? ""),
          programmeRef: String(storedAnswers.selectedProgrammeRef ?? ""),
        },
      ];
      if (incumbent && destinations.some((destination) => incumbent.excludes(destination))) {
        throw new CompassJourneyError(
          "INCUMBENT_LENDER_NOT_TRANSFER_DESTINATION",
          "Your existing lender cannot be a transfer destination. Please choose another lender.",
          409,
        );
      }
    }
    const pin = pinnedJourneyVersion(row.snapshot);
    const pinnedConfig =
      pin == null
        ? null
        : await buildCompassJourneyConfig(organizationId, claims.productCode, pin);
    if (pin != null) await requirePinnedJourney(organizationId, claims.productCode, row.snapshot);
    const mapped = answersToSnapshotFields(
      sanitizeCompassJourneyAnswers(
        claims.productCode,
        projectPublishedPersistenceAliases(
          storedAnswers,
          pinnedConfig?.fields.map((field) => field.fieldId),
        ),
        pinnedConfig?.fields.map((field) => field.fieldId),
        publishedJourneyAnswerAuthority(pinnedConfig),
      ),
    );

    let linkedCompanyId = row.companyId;
    let linkedCompanyName = row.companyName;
    if (
      compassPublicSubmitRequiresCompanyName({
        enterpriseProductCode: definition.enterpriseProductCode,
        primaryBorrowerKind: definition.borrowerKind,
        companyId: linkedCompanyId,
      })
    ) {
      const companyName = acceptableEnterpriseCompanyName(mapped.borrowerFields.companyName);
      const company = companyName
        ? await resolveRelatedCompany({
            organizationId,
            contactId: row.primaryContactId,
            companyName,
            constitution: mapped.borrowerFields.constitution,
            annualTurnover:
              mapped.borrowerFields.annualTurnoverLabel || mapped.borrowerFields.annualTurnover,
          })
        : null;
      if (company?.id) {
        linkedCompanyId = company.id;
        linkedCompanyName = company.companyName || companyName;
      }
    }
    if (
      compassPublicSubmitRequiresCompanyName({
        enterpriseProductCode: definition.enterpriseProductCode,
        primaryBorrowerKind: definition.borrowerKind,
        companyId: linkedCompanyId,
      })
    ) {
      throw new CompassJourneyError(
        "COMPANY_REQUIRED",
        "Please provide your business name before submitting.",
        400,
      );
    }

    const previousLifecycle = row.lifecycleStatus;
    const alreadyHandedOff = snapshotHasOperationalHandoff(row.snapshot);
    const acceptedAt = new Date().toISOString();
    const collateralChoice = String(storedAnswers.collateralChoice ?? "");
    const workingCapitalJourney =
      definition.enterpriseProductCode === "WORKING_CAPITAL_SECURED" ||
      definition.enterpriseProductCode === "WORKING_CAPITAL_UNSECURED";
    const classifiedWorkingCapital = workingCapitalJourney ? classifyWorkingCapitalProduct(collateralChoice) : null;
    const workingCapitalClassification = classifiedWorkingCapital
      ?? (workingCapitalJourney && collateralChoice === "either" ? "either" : null);
    const nextSnapshot = {
      ...(typeof row.snapshot === "object" && row.snapshot ? row.snapshot : {}),
      compassSubmittedAt: acceptedAt,
      compassSubmissionConsent: true,
      compassConsentVersion: "compass-consent-v1",
      compassConsentAt: acceptedAt,
      compassPendingCompanyResolution: compassCompanyIdentificationRemainsPending({
        enterpriseProductCode: classifiedWorkingCapital ?? definition.enterpriseProductCode,
        primaryBorrowerKind: definition.borrowerKind,
        companyId: linkedCompanyId,
      }),
      ...(workingCapitalClassification
        ? { compassWorkingCapitalClassification: workingCapitalClassification }
        : {}),
      ...(classifiedWorkingCapital ? { compassProductCode: classifiedWorkingCapital } : {}),
    };
    const updated = await enterpriseOpportunityRepository.updateOpportunity(organizationId, row.id, {
      lifecycleStatus: "requirement_captured",
      requirementStage: "requirement_captured",
      requestedAmount: mapped.requestedAmount ?? undefined,
      cityLabel: mapped.city ?? undefined,
      ...capturedOpportunityFacts(mapped),
      ...(capturedBorrowerAgeYears(mapped.borrowerFields.ageYears) != null
        ? { borrowerAgeYears: capturedBorrowerAgeYears(mapped.borrowerFields.ageYears) }
        : {}),
      ...(toIntegerRupees(mapped.borrowerFields.monthlyIncomeLabel) != null
        ? { monthlyIncomeRupees: toIntegerRupees(mapped.borrowerFields.monthlyIncomeLabel) }
        : {}),
      ...(classifiedWorkingCapital
        ? {
            productCode: classifiedWorkingCapital,
            productUniquenessKey: resolveProductUniquenessKey({
              productCode: classifiedWorkingCapital,
              productLabel: definition.productLabel,
            }),
          }
        : {}),
      ...(linkedCompanyId && linkedCompanyId !== row.companyId
        ? { companyId: linkedCompanyId, companyName: linkedCompanyName }
        : {}),
      ...(mapped.borrowerFields.constitution
        ? { borrowerLegalConstitution: mapped.borrowerFields.constitution }
        : {}),
      snapshot: nextSnapshot,
      updatedBy: "compass-customer-gateway",
    });

    if (!alreadyHandedOff) {
      await executeCompassFirstSubmissionHandoff({
        organizationId,
        opportunity: {
          id: updated.id,
          opportunityNumber: updated.opportunityNumber,
          primaryContactId: updated.primaryContactId ?? null,
          primaryContactName: updated.primaryContactName ?? null,
          productCode: updated.productCode ?? null,
          productLabel: updated.productLabel ?? null,
          city: updated.cityLabel ?? null,
          requestedAmount: updated.requestedAmount,
        },
        previousLifecycle,
        actorUserId: null,
        skipLifecycleEar: true,
      });
      const handedOffAt = new Date().toISOString();
      const latest = await enterpriseOpportunityRepository.findById(organizationId, updated.id);
      const currentSnapshot =
        latest?.snapshot && typeof latest.snapshot === "object" && !Array.isArray(latest.snapshot)
          ? latest.snapshot
          : typeof updated.snapshot === "object" && updated.snapshot
            ? updated.snapshot
            : {};
      await enterpriseOpportunityRepository.updateOpportunity(organizationId, updated.id, {
        snapshot: {
          ...currentSnapshot,
          [COMPASS_OPERATIONAL_HANDOFF_SNAPSHOT_KEY]: handedOffAt,
        },
        updatedBy: "compass-customer-gateway",
      });
    }

    const lod = await this.getLod(token);
    const { issueCompassFirstCutLodEmail } = await import(
      "@server/services/document-requests/first-cut-lod-email.service"
    );
    await issueCompassFirstCutLodEmail({
      organizationId,
      opportunityId: updated.id,
    });
    await queueCompassApplicationConfirmation({
      organizationId,
      opportunity: updated,
      lod,
      submittedAt: acceptedAt,
    }).catch(() => undefined);
    const pendingItems =
      lod.mandatoryPending > 0
        ? [`${lod.mandatoryPending} mandatory document(s) still pending`]
        : [];

    return {
      submitted: true,
      reference: row.opportunityNumber,
      message:
        "Thank you. Your application has been received by Rupee Catalyst. Our team will review your details and contact you with next steps.",
      pendingItems,
      dtoSource: "enterprise_compass_submission",
    };
  },

  async talkToExpert(token: string) {
    const claims = verifyCompassJourneyToken(token);
    const { organizationId, row } = await verifySessionClaims(claims);
    const { requestTalkToExpert } = await import("./compass-expert-sla.service");
    return requestTalkToExpert({
      organizationId,
      opportunityId: row.id,
    });
  },
};
