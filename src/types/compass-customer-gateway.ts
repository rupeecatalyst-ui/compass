/**
 * COMPASS Customer Gateway — public-safe DTO contracts.
 * Catalyst One is the sole authority; COMPASS renders these DTOs only.
 */

import type { CompassBorrowerKind, CompassProductCode } from "@/constants/compass-customer-gateway/product-registry";

export type { CompassProductCode } from "@/constants/compass-customer-gateway/product-registry";
export { COMPASS_PRODUCT_TO_ENTERPRISE } from "@/constants/compass-customer-gateway/product-registry";

export type CompassJourneyFieldType =
  | "text"
  | "tel"
  | "number"
  | "currency"
  | "select"
  | "city"
  | "repeatable";

export type CompassJourneySliderDef = {
  unit: "currency" | "months" | "years" | "years_months" | "count";
  min: number;
  max: number;
  responsiveTo?: { fieldIds: string[]; multiplier: number };
  combinedWith?: { fieldId: string; min: number; max: number };
  notAbove?: { fieldId: string; message: string };
};

export type CompassJourneyFieldDef = {
  fieldId: string;
  label: string;
  helpText?: string;
  fieldType: CompassJourneyFieldType;
  required: boolean;
  options?: { value: string; label: string; parentId?: string; exclusive?: boolean; applicableFacilityTypes?: string[] }[];
  selection?: "single" | "multiple";
  visibleWhen?: { op: string; fieldId?: string; value?: string | number | boolean; conditions?: unknown[] };
  requiredWhen?: { op: string; fieldId?: string; value?: string | number | boolean; conditions?: unknown[] };
  children?: Array<{
    fieldId: string;
    label: string;
    fieldType: CompassJourneyFieldType | "searchable_master";
    options?: { value: string; label: string }[];
    visibleWhen?: { op: string; fieldId?: string; value?: string | number | boolean; conditions?: unknown[] };
    requiredWhen?: { op: string; fieldId?: string; value?: string | number | boolean; conditions?: unknown[] };
    min?: number;
    max?: number;
    slider?: CompassJourneySliderDef;
  }>;
  min?: number;
  max?: number;
  slider?: CompassJourneySliderDef;
  profileVariants?: Array<{
    when: { op: string; fieldId?: string; value?: string | number | boolean; conditions?: unknown[] };
    label?: string;
    helpText?: string;
    options?: { value: string; label?: string }[];
  }>;
  sequence: number;
  groupId: string;
  visibleWhenField?: string;
  visibleWhenValues?: string[];
  requiredWhenField?: string;
  requiredWhenValues?: string[];
  notRequiredWhenFilled?: string[];
  maxWhenField?: string;
  maxWhenMap?: Record<string, number>;
  capture?: boolean;
  mandatoryForRecommendation?: boolean;
  applicability?: "all" | "salaried" | "self_employed";
  captureStepId?: string | null;
  purpose?: "identity" | "recommendation" | "application" | "document" | "enrichment";
  purposeSource?: "configured" | "legacy_key";
  stageId?: string;
};

export type CompassJourneyConfigDto = {
  productCode: string;
  enterpriseProductCode: string;
  productLabel: string;
  transactionType: "fresh" | "balance_transfer";
  isSecured: boolean;
  borrowerKind: CompassBorrowerKind;
  configVersion: string;
  fields: CompassJourneyFieldDef[];
  stages: string[];
  journeyVersion?: number;
  journeyUnavailable?: boolean;
  journeyStages?: { stageId: string; kind: string; label: string; sequence: number }[];
  advantageEnabled?: boolean;
  consentVersion?: string;
  confirmation?: { title: string; body: string };
  mobileCapture?: "required" | "optional" | "off";
  otpVerification?: "on" | "off";
  /** True only when the published journey requires OTP and a provider can send it. */
  otpEnabled: boolean;
  otpMode?: "off" | "staging_test" | "live";
  otpDigitLength?: 4 | 6;
  otpSimulated?: boolean;
  campaignHandoff?: {
    valid: boolean;
    emailOnFile: boolean;
    emailIndependentlyVerified: false;
    campaignId?: string;
    sourceCode?: string;
    campaignLabel?: string;
  };
  /** Approved maximum requested amount in integer rupees. Null when no ceiling is approved. */
  requestedAmountMax: number | null;
  /** Customer-facing “up to” copy from Product Library. Null when no ceiling is approved. */
  requestedAmountMaxLabel: string | null;
  /** Approved minimum customer enquiry amount in integer rupees. */
  requestedAmountMin?: number | null;
  /** Approved customer enquiry tenure bounds in months. */
  requestedTenureRange?: { min: number; max: number } | null;
  dtoSource: "enterprise_initial_data_collection" | "published_product_journey" | "local_unpublished_journey";
};

export type CompassJourneyStartRequest = {
  productCode: CompassProductCode;
  mobile: string;
  displayName?: string;
  city?: string;
  /** Submission consent is collected on review, not at session start. */
  consentAccepted?: boolean;
  otpVerificationToken?: string;
  campaignToken?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  utmTerm?: string;
  gclid?: string;
  fbclid?: string;
  landingPath?: string;
  entryPath?: string;
  sarthiSessionToken?: string;
  referralRef?: string;
};

export type CompassJourneyStartResponse = {
  journeySessionToken: string;
  journeyRef: string;
  contactRef: string;
  opportunityRef: string;
  otpRequired: boolean;
  mobileVerified: boolean;
  campaignEmail?: { value: string; independentlyVerified: false } | null;
  dtoSource: "enterprise_compass_journey";
};

export type CompassJourneyAnswersPatch = {
  answers: Record<string, string | number | boolean | null>;
};

export type CompassAdvantageFixedBenefitDto = {
  name: string;
  amountRupees: string;
  customerDescription: string | null;
};

export type CompassAdvantageDto = {
  eligible: boolean;
  status: "not_available" | "ready" | "ineligible";
  title: string;
  amount: number | null;
  amountFormatted: string | null;
  disclaimer: string;
  reason?: string | null;
  ruleId?: string | null;
  productCode: CompassProductCode;
  dtoSource: "enterprise_compass_advantage";
  totalAdvantageAmount: string | null;
  currency: "INR";
  requestedLoanAmount: string | null;
  matchedRangeFrom: string | null;
  matchedRangeTo: string | null;
  percentageRate: string | null;
  percentageBenefitAmount: string | null;
  fixedBenefitComponents: CompassAdvantageFixedBenefitDto[];
  totalFixedBenefitAmount: string | null;
  scheduleId: string | null;
  scheduleVersion: number | null;
  caseReceivedAt: string | null;
  calculatedAt: string | null;
  customerExplanation: string;
  unavailableReason: string | null;
};

export type CompassRecommendationCardDto = {
  lenderRef: string;
  displayName: string;
  rank: number;
  tier: "best" | "strong" | "alternative";
  interestRateLabel: string | null;
  estimatedEmiLabel: string | null;
  processingTimeLabel: string | null;
  matchScore?: number | null;
  reasons: string[];
  benefits: string[];
  tentativeOfferLabel?: string | null;
  tentativeOfferRupees?: number | null;
  requestedAmountLabel?: string | null;
  shortfallLabel?: string | null;
  tenureLabel?: string | null;
  foirLabel?: string | null;
  compassAdvantageLabel?: string | null;
  whyThisRecommendation?: string | null;
  /** Customer-facing label for the amount. Absent on Home Loan cards, which keep "Eligible offer". */
  offerCaption?: string | null;
  matchState?: string | null;
  programmeId?: string | null;
  programmeVersion?: number | null;
  dtoSource: "enterprise_compass_recommendations";
};

export type CompassAssistedOfferDto = {
  headline: string;
  body: string;
  requestedAmountRupees: number | null;
  ltvSupportedAmountRupees: number | null;
  incomeSupportedAmountRupees: number | null;
  eligibilityGapRupees: number | null;
  enhancementRoutes: string[];
  specialistReviewRequired: true;
};

export type CompassRecommendationsDto = {
  status: "ready" | "pending" | "unavailable";
  message: string;
  cards: CompassRecommendationCardDto[];
  assistedOffer?: CompassAssistedOfferDto | null;
  needsCoApplicantPrompt?: boolean;
  cibilNotKnownDisclaimer?: boolean;
  dtoSource: "enterprise_compass_recommendations";
};

export type CompassLodItemDto = {
  itemId: string;
  typeRef: string;
  label: string;
  mandatory: boolean;
  conditional: boolean;
  explanation: string | null;
  participantLabel: string | null;
  uploadStatus: "missing" | "uploaded" | "pending_verification" | "verified" | "rejected";
  fileName: string | null;
  allowedMimeTypes: string[];
  maxSizeBytes: number;
};

export type CompassLodDto = {
  items: CompassLodItemDto[];
  completionPercent: number;
  mandatoryPending: number;
  dtoSource: "enterprise_compass_lod";
  warning?: string | null;
};

export type CompassAssessmentOutcome =
  | "lender_recommendations"
  | "assisted_offer"
  | "technical_failure"
  | "not_ready";

export type CompassAnalysisDto = {
  recommendations: CompassRecommendationsDto;
  /** Present on every analysis. HTTP 200 does not imply a successful financial assessment. */
  assessmentOutcome: CompassAssessmentOutcome;
  advantage: CompassAdvantageDto | null;
  sarathiMessages: string[];
  requestedAmount: number | null;
  requestedAmountMax: number | null;
  missingPublicFieldKeys?: string[];
  roiCategoryStatement?: string | null;
  expertSla?: {
    deadlineIso: string;
    expectedContactAtIso: string;
    remainingWorkingMs: number;
    state: string;
    borrowerCopy: string;
  } | null;
  dtoSource: "enterprise_compass_analysis";
};

export type CompassSubmitRequest = {
  consentAccepted: boolean;
  lenderShareAccepted: boolean;
  declarationsAccepted: boolean;
};

export type CompassSubmitResponse = {
  submitted: boolean;
  reference: string;
  message: string;
  pendingItems: string[];
  dtoSource: "enterprise_compass_submission";
};

export type CompassJourneySessionClaims = {
  sid: string;
  journeyRef: string;
  contactRef: string;
  opportunityRef: string;
  productCode: CompassProductCode;
  exp: number;
};
