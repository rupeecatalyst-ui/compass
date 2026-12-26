/** COMPASS ↔ Catalyst One gateway presentation types. */

export type CompassProductCode =
  | "home-loan"
  | "home-loan-balance-transfer"
  | "personal-loan"
  | "business-loan"
  | "loan-against-property"
  | "working-capital"
  | "education-loan"
  | "construction-finance"
  | "project-finance";

export type DiscoveryAnswersPayload = {
  propertyType?: "ready" | "construction";
  propertyUsage?: string;
  loanAmount: number;
  propertyValue?: number;
  mobile: string;
  otpVerified: boolean;
  incomeType?: string;
  monthlyIncome?: number;
  existingEmi?: number;
  city: string;
  loanPurpose?: string;
  companyName?: string;
  constitution?: string;
  annualTurnover?: number;
  facilityType?: string;
  projectCost?: number;
  currentLender?: string;
  outstandingLoanAmount?: number;
  approxCibilScore?: string;
};

export type CompassAdvantageFixedComponent = {
  name: string;
  amountRupees: string;
  customerDescription: string | null;
};

export type CompassAdvantageResult = {
  title: string;
  amount: number | null;
  amountFormatted: string | null;
  eligible: boolean;
  status?: "not_available" | "ready" | "ineligible";
  disclaimer: string;
  reason?: string | null;
  requestedLoanAmount?: string | null;
  percentageBenefitAmount?: string | null;
  fixedBenefitComponents?: CompassAdvantageFixedComponent[];
  totalFixedBenefitAmount?: string | null;
  scheduleId?: string | null;
  scheduleVersion?: number | null;
  customerExplanation?: string;
};

export function compassAdvantageIsDisplayable(
  advantage: CompassAdvantageResult | null | undefined,
): boolean {
  if (!advantage?.eligible) return false;
  if (advantage.status && advantage.status !== "ready") return false;
  if (!advantage.amountFormatted) return false;
  if (advantage.amount == null || advantage.amount <= 0) return false;
  return true;
}

export type LenderRecommendationResult = {
  id: string;
  name: string;
  logoUrl: string | null;
  initials: string;
  tier: "best" | "strong" | "alternative";
  interestRate: string;
  estimatedEmi: string;
  processingTime: string;
  reasons: string[];
  benefits: string[];
  rank: number;
  matchScore: number | null;
  programmeRef: string | null;
  tentativeOffer?: string | null;
  offerCaption?: string | null;
  requestedAmount?: string | null;
  shortfall?: string | null;
  tenure?: string | null;
  foir?: string | null;
  whyThisRecommendation?: string | null;
  matchState?: string | null;
};

export type SarathiIntelligenceResult = {
  messages: string[];
};

export type DiscoveryIntelligenceResult = {
  product: string;
  advantage: CompassAdvantageResult | null;
  lenders: LenderRecommendationResult[];
  assessmentOutcome?: "lender_recommendations" | "assisted_offer" | "technical_failure" | "not_ready" | null;
  missingPublicFieldKeys?: string[];
  recommendationsStatus: "ready" | "pending" | "unavailable";
  recommendationsMessage: string;
  roiCategoryStatement?: string | null;
  needsCoApplicant?: boolean;
  assistedOffer?: {
    headline: string;
    body: string;
    requestedAmountRupees: number | null;
    ltvSupportedAmountRupees: number | null;
    incomeSupportedAmountRupees: number | null;
    eligibilityGapRupees: number | null;
    enhancementRoutes: string[];
  } | null;
  cibilNotKnownDisclaimer?: boolean;
  expertSla?: {
    borrowerCopy: string;
    expectedContactAtIso: string;
    remainingWorkingMs: number;
    state: string;
  } | null;
  sarathi: SarathiIntelligenceResult;
  journeySessionToken?: string;
  opportunityRef?: string;
};

export type JourneyStartResponse = {
  journeySessionToken: string;
  journeyRef: string;
  contactRef: string;
  opportunityRef: string;
  otpRequired: boolean;
  mobileVerified?: boolean;
  campaignEmail?: { value: string; independentlyVerified: false } | null;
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

export type CompassDocumentUploadResponse = {
  uploadedCount: number;
  uploaded: string[];
  lod: CompassLodDto;
};

export type CompassSubmitResponse = {
  submitted: boolean;
  reference: string;
  message: string;
  pendingItems: string[];
  dtoSource: "enterprise_compass_submission";
};

export type DiscoveryIntelligenceRequest = {
  product: string;
  answers: DiscoveryAnswersPayload;
  journeySessionToken?: string;
};
