import type { DiscoveryAnswers } from "@/components/home-loan-experience/discovery/discovery-context";
import {
  getPersistedDiscoveryAnswerKeys,
  isCompassCatalogProduct,
} from "@/config/compass-lending-products";
import type {
  CompassDocumentUploadResponse,
  CompassLodDto,
  CompassSubmitResponse,
  DiscoveryIntelligenceResult,
  JourneyStartResponse,
} from "@/services/catalyst-one/types";
import { buildCompassAnswersPayload, compassSubmitDeclarationBody } from "@/lib/declarable-journey-answers";
import { enqueueJourneyAnswerSave } from "@/services/catalyst-one/answer-save-queue";
import { recallCampaignToken, rememberCampaignToken } from "@/lib/campaign-entry";
import { recallSarthiCampaignToken } from "@/lib/sarthi-handover";
import { resolveStartAttribution } from "@/lib/digital-attribution";
import { readProductCodeFromPathname } from "@/config/compass-lending-products";
import type { CompassJourneyConfig } from "@/lib/journey-config";
import { compassJourneyConfigQuery } from "@/lib/launch-product-code";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

const SESSION_ANSWER_KEYS = [
  "mobile",
  "displayName",
  "personalEmail",
  "otpVerified",
  "selectedLenderRef",
  "selectedLenderName",
  "selectedProgrammeRef",
  "selectedLenderPreferences",
] as const;

function answersPayload(
  productCode: string,
  answers: DiscoveryAnswers,
  publishedFieldIds?: readonly string[],
) {
  const allowed = new Set<string>();
  if (publishedFieldIds && publishedFieldIds.length > 0) {
    for (const fieldId of publishedFieldIds) allowed.add(fieldId);
    for (const key of SESSION_ANSWER_KEYS) allowed.add(key);
    return buildCompassAnswersPayload(answers, allowed);
  }
  if (isCompassCatalogProduct(productCode)) {
    for (const key of getPersistedDiscoveryAnswerKeys(productCode)) allowed.add(key);
  }
  allowed.add("displayName");
  allowed.add("personalEmail");
  for (const key of Object.keys(answers.fieldAnswers ?? {})) allowed.add(key);
  return buildCompassAnswersPayload(answers, allowed);
}

async function patchAnswers(
  token: string,
  productCode: string,
  answers: DiscoveryAnswers,
  publishedFieldIds?: readonly string[],
) {
  const body = JSON.stringify({ answers: answersPayload(productCode, answers, publishedFieldIds) });
  await enqueueJourneyAnswerSave(token, async () => {
    const response = await fetch("/api/journey/answers", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body,
    });
    if (!response.ok) {
      const payload = (await response.json().catch(() => null)) as { error?: string } | null;
      throw new Error(payload?.error || "Unable to save your answers.");
    }
  });
}

export async function persistCompassAnswers(
  token: string,
  productCode: string,
  answers: DiscoveryAnswers,
  publishedFieldIds?: readonly string[],
): Promise<void> {
  await patchAnswers(token, productCode, answers, publishedFieldIds);
}

export async function fetchCompassResume(token: string): Promise<{
  opportunityRef: string;
  mobileVerified: boolean;
  displayName: string | null;
  personalEmail: string | null;
  answers: Record<string, string | number | boolean | null>;
  journeyVersion?: number | null;
}> {
  const attribution =
    typeof window === "undefined"
      ? {}
      : resolveStartAttribution(window.sessionStorage, window.location.search, window.location.pathname);
  const response = await fetch("/api/journey/resume", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    cache: "no-store",
    body: JSON.stringify(attribution),
  });
  if (!response.ok) {
    throw new Error("We could not restore your application.");
  }
  return response.json();
}

function readOpaqueCampaignToken(): string | undefined {
  if (typeof window === "undefined") return undefined;
  const product = readProductCodeFromPathname(window.location.pathname, window.location.search) ?? "";
  const token = new URLSearchParams(window.location.search).get("campaign")?.trim();
  if (token) {
    if (product) rememberCampaignToken(window.sessionStorage, product, token);
    return token;
  }
  const stored = product ? recallCampaignToken(window.sessionStorage, product) : null;
  if (stored) return stored;
  const sarthiCampaign = recallSarthiCampaignToken(window.sessionStorage);
  if (sarthiCampaign && product) rememberCampaignToken(window.sessionStorage, product, sarthiCampaign);
  return sarthiCampaign;
}

export async function startCompassJourney(input: {
  productCode: string;
  mobile: string;
  city?: string;
  displayName?: string;
  consentAccepted?: boolean;
  otpVerificationToken?: string;
}): Promise<JourneyStartResponse> {
  const campaignToken = readOpaqueCampaignToken();
  const firstTouch = resolveStartAttribution(
    window.sessionStorage,
    window.location.search,
    window.location.pathname,
  );
  const sarthiSessionToken =
    window.sessionStorage.getItem("compass.sarthi.token") ||
    window.sessionStorage.getItem("compass.quick-compare.token") ||
    window.localStorage.getItem("compass.sarthi.token") ||
    window.localStorage.getItem("compass.quick-compare.token");
  const referralRef = window.sessionStorage.getItem("compass.sarthi.referralRef");
  const response = await fetch("/api/journey/start", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      productCode: input.productCode,
      mobile: input.mobile,
      city: input.city,
      ...(input.displayName ? { displayName: input.displayName } : {}),
      otpVerificationToken: input.otpVerificationToken,
      ...(campaignToken ? { campaignToken } : {}),
      ...(sarthiSessionToken ? { sarthiSessionToken } : {}),
      ...(referralRef && /^[A-Za-z0-9_-]{4,64}$/.test(referralRef) ? { referralRef } : {}),
      ...firstTouch,
    }),
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error || "Unable to start your journey.");
  }
  return response.json() as Promise<JourneyStartResponse>;
}

export async function fetchCompassJourneyConfig(
  productCode: string,
  journeyVersion?: number | null,
): Promise<CompassJourneyConfig> {
  const version =
    journeyVersion && journeyVersion > 0 ? `&journeyVersion=${encodeURIComponent(String(journeyVersion))}` : "";
  const params = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);
  const campaign = params.get("campaign");
  const campaignQuery = campaign ? `&campaign=${encodeURIComponent(campaign)}` : "";
  const requirePublished =
    typeof window !== "undefined" && window.location.pathname.replace(/\/$/, "").startsWith("/apply/")
      ? "&requirePublished=1"
      : "";
  const response = await fetch(
    `/api/journey/config?${compassJourneyConfigQuery(productCode)}${version}${campaignQuery}${requirePublished}`,
    { cache: "no-store" },
  );
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { error?: string } | null;
    if (response.status === 404) {
      throw new Error(payload?.error || "This product journey is not published.");
    }
    throw new Error("Journey configuration is temporarily unavailable.");
  }
  return response.json() as Promise<CompassJourneyConfig>;
}

export async function fetchDiscoveryIntelligence(input: {
  product: string;
  answers: DiscoveryAnswers;
  journeySessionToken: string;
  onAnalysisRequestStarted?: () => void;
}): Promise<DiscoveryIntelligenceResult> {
  await patchAnswers(input.journeySessionToken, input.product, input.answers);
  input.onAnalysisRequestStarted?.();

  const fixtureLabel =
    typeof window === "undefined"
      ? ""
      : window.sessionStorage.getItem("compass.technicalFixture")?.trim() ||
        new URLSearchParams(window.location.search).get("technicalFixture")?.trim() ||
        "";
  const response = await fetch("/api/journey/analyze", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${input.journeySessionToken}`,
      ...(fixtureLabel ? { "x-compass-technical-fixture": fixtureLabel } : {}),
    },
    body: JSON.stringify({}),
  });

  if (!response.ok) {
    throw new Error("Analysis is temporarily unavailable. Please try again shortly.");
  }

  const analysis = (await response.json()) as {
    assessmentOutcome?: DiscoveryIntelligenceResult["assessmentOutcome"];
    missingPublicFieldKeys?: string[];
    advantage: DiscoveryIntelligenceResult["advantage"];
    roiCategoryStatement?: string | null;
    recommendations: {
      status: DiscoveryIntelligenceResult["recommendationsStatus"];
      message: string;
      needsCoApplicant?: boolean;
      needsCoApplicantPrompt?: boolean;
      assistedOffer?: DiscoveryIntelligenceResult["assistedOffer"];
      cibilNotKnownDisclaimer?: boolean;
      cards: Array<{
        lenderRef: string;
        displayName: string;
        rank: number;
        tier: LenderRecommendationResult["tier"];
        interestRateLabel: string | null;
        estimatedEmiLabel: string | null;
        processingTimeLabel: string | null;
        reasons: string[];
        benefits: string[];
        tentativeOfferLabel?: string | null;
        offerCaption?: string | null;
        requestedAmountLabel?: string | null;
        shortfallLabel?: string | null;
        tenureLabel?: string | null;
        foirLabel?: string | null;
        whyThisRecommendation?: string | null;
        matchState?: string | null;
        matchScore?: number | null;
        programmeId?: string | null;
      }>;
    };
    sarathiMessages: string[];
    expertSla?: DiscoveryIntelligenceResult["expertSla"];
  };

  const lenders: DiscoveryIntelligenceResult["lenders"] = analysis.recommendations.cards.map(
    (card) => ({
      id: card.lenderRef || `rank:${card.rank}:${card.displayName}`,
      name: card.displayName,
      logoUrl: null,
      initials: initials(card.displayName),
      tier: card.tier,
      rank: card.rank,
      matchScore: card.matchScore ?? null,
      programmeRef: card.programmeId?.trim() || null,
      interestRate: card.interestRateLabel?.trim() || "Not available",
      estimatedEmi: card.estimatedEmiLabel?.trim() || "Not available",
      processingTime: card.processingTimeLabel?.trim() || "Not available",
      reasons: card.reasons,
      benefits: card.benefits,
      tentativeOffer: card.tentativeOfferLabel ?? null,
      offerCaption: card.offerCaption ?? null,
      requestedAmount: card.requestedAmountLabel ?? null,
      shortfall: card.shortfallLabel ?? null,
      tenure: card.tenureLabel ?? null,
      foir: card.foirLabel ?? null,
      whyThisRecommendation: card.whyThisRecommendation ?? null,
      matchState: card.matchState ?? null,
    }),
  );

  return {
    product: input.product,
    assessmentOutcome: analysis.assessmentOutcome ?? null,
    missingPublicFieldKeys: Array.isArray(analysis.missingPublicFieldKeys)
      ? analysis.missingPublicFieldKeys.filter((id) => typeof id === "string" && id.trim())
      : [],
    advantage: analysis.advantage,
    lenders,
    recommendationsStatus: analysis.recommendations.status,
    recommendationsMessage: analysis.recommendations.message,
    roiCategoryStatement: analysis.roiCategoryStatement ?? null,
    needsCoApplicant: Boolean(
      analysis.recommendations.needsCoApplicantPrompt ?? analysis.recommendations.needsCoApplicant,
    ),
    assistedOffer: analysis.recommendations.assistedOffer ?? null,
    cibilNotKnownDisclaimer: Boolean(analysis.recommendations.cibilNotKnownDisclaimer),
    expertSla: analysis.expertSla ?? null,
    sarathi: { messages: analysis.sarathiMessages },
    journeySessionToken: input.journeySessionToken,
  };
}

type LenderRecommendationResult = DiscoveryIntelligenceResult["lenders"][number];

export async function fetchCompassLod(journeySessionToken: string): Promise<CompassLodDto> {
  const response = await fetch("/api/journey/lod", {
    headers: { Authorization: `Bearer ${journeySessionToken}` },
    cache: "no-store",
  });
  if (!response.ok) throw new Error("Document checklist is temporarily unavailable.");
  return response.json() as Promise<CompassLodDto>;
}

function appendUploadFiles(formData: FormData, files: File[], options?: { typeRef?: string }) {
  files.forEach((file, index) => {
    const key = `file${index}`;
    formData.append(key, file);
    if (options?.typeRef) {
      formData.append(`${key}:typeRef`, options.typeRef);
      formData.append(`${key}:relativePath`, file.name);
    } else if (file.webkitRelativePath) {
      formData.append(`${key}:relativePath`, file.webkitRelativePath);
    }
  });
}

export async function uploadCompassDocuments(
  journeySessionToken: string,
  files: File[],
  options?: { typeRef?: string },
): Promise<CompassDocumentUploadResponse> {
  const formData = new FormData();
  appendUploadFiles(formData, files, options);
  const response = await fetch("/api/journey/documents", {
    method: "POST",
    headers: { Authorization: `Bearer ${journeySessionToken}` },
    body: formData,
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error || "Upload failed.");
  }
  return response.json() as Promise<CompassDocumentUploadResponse>;
}

export async function submitCompassApplication(
  journeySessionToken: string,
  input: { consentAccepted: boolean; lenderShareAccepted: boolean; declarationsAccepted: boolean },
): Promise<CompassSubmitResponse> {
  const response = await fetch("/api/journey/submit", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${journeySessionToken}`,
    },
    body: JSON.stringify(compassSubmitDeclarationBody(input)),
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error || "Submission failed.");
  }
  return response.json() as Promise<CompassSubmitResponse>;
}

export async function requestCompassTalkToExpert(
  journeySessionToken: string,
): Promise<NonNullable<DiscoveryIntelligenceResult["expertSla"]>> {
  const response = await fetch("/api/journey/expert", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${journeySessionToken}`,
    },
    body: JSON.stringify({}),
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error || "Unable to request a Home Loan Specialist.");
  }
  const data = (await response.json()) as {
    borrowerCopy?: string;
    sla?: { expectedContactAtIso: string; remainingWorkingMs: number; state: string; deadlineIso?: string };
    expertSla?: DiscoveryIntelligenceResult["expertSla"];
  };
  if (data.expertSla) return data.expertSla;
  return {
    borrowerCopy: data.borrowerCopy || "Our Home Loan Specialist will contact you within one working hour.",
    expectedContactAtIso: data.sla?.expectedContactAtIso || "",
    remainingWorkingMs: data.sla?.remainingWorkingMs ?? 0,
    state: data.sla?.state || "working_sla_active",
  };
}
