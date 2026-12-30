"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { discoveryCopy } from "@/config/home-loan-discovery";
import {
  getDiscoveryStepOrder,
  isCompassCatalogProduct,
  readProductCodeFromPathname,
} from "@/config/compass-lending-products";
import { authoritativeRequestedAmountRupees, isAuthoritativeNumeric, isDeclarableNumericKey } from "@/lib/declarable-journey-answers";
import {
  assessmentOutcomeFromExistingFields,
  publishedAdvantageIsDisplayable,
  shouldSkipUnavailableAdvantageStage,
} from "@/lib/advantage-navigation";
import {
  lenderPreferencesFromAnswers,
  parseLenderPreferences,
  preferenceAnswerFields,
  retainEligibleLenderPreferences,
  toggleLenderPreference,
  type LenderPreference,
} from "@/lib/lender-preferences";
import { persistDiscoveryAnswers, persistJourneyToken, restoreDiscoveryAnswers, restoreJourneyToken } from "@/lib/discovery-session";
import { mapSarthiFactsToDiscoveryAnswers, recallSarthiHandoff, recallSarthiToken } from "@/lib/sarthi-handover";
import {
  fieldsForConfiguredStage,
  isConfiguredQuestionStage,
  notReadyOpenFieldIds,
  previousAnsweredFieldId,
  shouldBypassEmptyConfiguredStage,
} from "@/lib/configured-stage-questions";
import { ANALYSIS_CUSTOMER_WAIT_MS } from "@/lib/lender-match-request";
import {
  decideWelcomeContinuation,
  shouldFlushRememberedWelcome,
  type WelcomeConfigPhase,
} from "@/lib/welcome-continuation";
import type { CompassJourneyConfig } from "@/lib/journey-config";
import {
  clearInapplicablePublishedAnswers,
  ensurePublishedFieldsAreReached,
  governedDiscoveryStepOrder,
  governedJourneyFieldIds,
  isMonthlyIncomeStepRequired,
  isVacantApplicationStage,
  publicStageOrder,
} from "@/lib/journey-config";
import { clearDiscoveryLaunchUrl } from "@/discovery-template/launch-discovery";
import {
  resolveDiscoveryLaunchProduct,
  shouldClearJourneyDefinitionOnLaunch,
  shouldStartDiscoveryLaunch,
} from "@/lib/launch-product-code";
import {
  fetchCompassJourneyConfig,
  fetchCompassLod,
  fetchCompassResume,
  fetchDiscoveryIntelligence,
  persistCompassAnswers,
  requestCompassTalkToExpert,
  startCompassJourney,
  submitCompassApplication,
  uploadCompassDocuments,
} from "@/services/catalyst-one/client";
import { signalCompassCustomerEngaged } from "@/components/pwa/pwa-install-prompt";
import type {
  CompassLodDto,
  CompassSubmitResponse,
  DiscoveryIntelligenceResult,
} from "@/services/catalyst-one/types";

export type DiscoveryAnswers = {
  propertyType?: "ready" | "construction";
  propertyUsage?: string;
  loanAmount: number;
  propertyValue: number;
  mobile: string;
  otpVerified: boolean;
  incomeType?: string;
  monthlyIncome: number;
  existingEmi: number;
  city: string;
  loanPurpose?: string;
  companyName?: string;
  constitution?: string;
  annualTurnover?: number;
  facilityType?: string;
  projectCost?: number;
  currentLender?: string;
  /** Enterprise Lender Directory id for the institution that holds the loan being transferred. */
  currentLendingInstitution?: string;
  repaymentTrack?: "yes" | "no" | "not_sure";
  delayedEmiCount?: number;
  outstandingLoanAmount?: number;
  approxCibilScore?: string;
  displayName?: string;
  personalEmail?: string;
  /** Canonical lender ref from the recommendation card, when the API returns one. */
  selectedLenderRef?: string;
  selectedLenderName?: string;
  /** Canonical programme ref from the recommendation card, when the API returns one. */
  selectedProgrammeRef?: string;
  /** Customer selection sequence. At most three. Preference 1 is also the single-lender fields. */
  selectedLenderPreferences?: LenderPreference[];
  fieldAnswers?: Record<string, string>;
  /** Presentation labels for governed master values such as a city id. */
  fieldLabels?: Record<string, string>;
  /** Set only when the applicant confirms a slider. Visual defaults stay unflagged. */
  collectedFacts?: Partial<
    Record<
      | "loanAmount"
      | "propertyValue"
      | "monthlyIncome"
      | "existingEmi"
      | "outstandingLoanAmount"
      | "annualTurnover"
      | "projectCost",
      true
    >
  >;
};

function resolveStepOrder(
  productCode: string,
  config: CompassJourneyConfig | null,
  configUnavailable: boolean,
): string[] | null {
  if (configUnavailable || config?.journeyUnavailable) return null;
  if (!config) return null;
  const staged = publicStageOrder(productCode, config);
  if (staged) return ensurePublishedFieldsAreReached(staged, config);
  if (isCompassCatalogProduct(productCode)) {
    return ensurePublishedFieldsAreReached(
      governedDiscoveryStepOrder(config, getDiscoveryStepOrder(productCode)),
      config,
    );
  }
  return null;
}

const defaultAnswers: DiscoveryAnswers = {
  loanAmount: discoveryCopy.loanAmount.default,
  propertyValue: discoveryCopy.propertyValue.default,
  mobile: "",
  otpVerified: false,
  monthlyIncome: discoveryCopy.monthlyIncome.default,
  existingEmi: discoveryCopy.existingEmi.default,
  city: "",
  annualTurnover: discoveryCopy.annualTurnover.default,
  projectCost: discoveryCopy.projectCost.default,
  collectedFacts: {},
};

function shouldSkipAnsweredStage(candidate: string, merged: DiscoveryAnswers, mobileVerified: boolean): boolean {
  const employment = String(merged.incomeType || "").trim();
  const selfEmployed =
    employment.startsWith("self-employed") || employment === "professional" || employment === "business";
  if (candidate === "annualTurnover" && !selfEmployed) return true;
  if (candidate === "delayedEmiCount" && merged.repaymentTrack !== "no") return true;
  if (mobileVerified && (candidate === "mobile" || candidate === "otp")) return true;
  const confirmedName = (merged.displayName || merged.fieldAnswers?.displayName || "").trim();
  if ((candidate === "displayName" || candidate === "name") && confirmedName.length >= 2) return true;
  if (candidate === "incomeType" && String(merged.incomeType || "").trim()) return true;
  if (candidate === "loanAmount" && isAuthoritativeNumeric("loanAmount", merged.loanAmount, merged.collectedFacts)) return true;
  if (
    candidate === "monthlyIncome" &&
    isAuthoritativeNumeric("monthlyIncome", merged.monthlyIncome, merged.collectedFacts)
  ) {
    return true;
  }
  if (candidate === "existingEmi" && isAuthoritativeNumeric("existingEmi", merged.existingEmi, merged.collectedFacts)) {
    return true;
  }
  if (
    candidate === "outstandingLoanAmount" &&
    isAuthoritativeNumeric("outstandingLoanAmount", merged.outstandingLoanAmount, merged.collectedFacts)
  ) {
    return true;
  }
  if (
    candidate === "email" &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((merged.personalEmail ?? "").trim())
  ) {
    return true;
  }
  if (candidate === "city" && merged.city.trim()) return true;
  if (
    (candidate === "businessCity" || candidate === "residenceCity") &&
    (merged.city || merged.fieldAnswers?.[candidate] || "").trim()
  ) {
    return true;
  }
  return false;
}

function readProductCodeFromLocation(): string | null {
  if (typeof window === "undefined") return null;
  return readProductCodeFromPathname(window.location.pathname, window.location.search);
}

type DiscoveryContextValue = {
  isOpen: boolean;
  launchKey: number;
  productCode: string;
  step: string;
  configUnavailable: boolean;
  journeyConfigPhase: WelcomeConfigPhase;
  answers: DiscoveryAnswers;
  journeyConfig: CompassJourneyConfig | null;
  compassNudge: number;
  journeyComplete: boolean;
  sarathiActivated: boolean;
  journeySessionToken: string | null;
  opportunityRef: string | null;
  otpRequired: boolean;
  intelligence: DiscoveryIntelligenceResult | null;
  intelligenceLoading: boolean;
  intelligenceError: string | null;
  /** True while the latest answers are being saved and analysis has not started. */
  persistencePending: boolean;
  /** True when answer saving is still running after the customer wait. */
  persistenceWaitExceeded: boolean;
  /** True when the analysis request is still running after the customer wait. */
  intelligenceWaitExceeded: boolean;
  lod: CompassLodDto | null;
  lodLoading: boolean;
  lodError: string | null;
  uploadLoading: boolean;
  submitting: boolean;
  submissionResult: CompassSubmitResponse | null;
  submissionError: string | null;
  launchDiscovery: (productCode?: unknown) => void;
  openDiscovery: () => void;
  closeDiscovery: () => void;
  setAnswer: <K extends keyof DiscoveryAnswers>(key: K, value: DiscoveryAnswers[K]) => void;
  setFieldAnswer: (fieldId: string, value: string, displayLabel?: string) => void;
  selectMatchedLender: (selection: LenderPreference) => "selected" | "removed" | "limit";
  goNext: (arg?: Partial<DiscoveryAnswers> | { nativeEvent?: unknown }) => void;
  beginFromWelcome: () => void;
  retryJourneyConfig: () => void;
  goBack: () => void;
  /** An answered question reopened through Back. */
  revisitedFieldId: string | null;
  setRevisitedFieldId: (fieldId: string | null) => void;
  activeFieldId: string | null;
  setActiveFieldId: (fieldId: string | null) => void;
  nudgeCompass: () => void;
  completeJourney: () => void;
  startJourneySession: (otpVerificationToken?: string) => Promise<void>;
  loadIntelligence: () => Promise<boolean>;
  loadLod: () => Promise<void>;
  uploadDocumentFiles: (files: File[], options?: { typeRef?: string }) => Promise<void>;
  submitApplication: (input: {
    consentAccepted: boolean;
    declarationsAccepted: boolean;
    lenderShareAccepted: boolean;
  }) => Promise<void>;
  applicationConsent: {
    consentAccepted: boolean;
    declarationsAccepted: boolean;
    lenderShareAccepted: boolean;
  } | null;
  rememberApplicationConsent: (input: {
    consentAccepted: boolean;
    declarationsAccepted: boolean;
    lenderShareAccepted: boolean;
  }) => void;
  nextConfiguredStep: (current: string) => string | null;
  requestTalkToExpert: () => Promise<DiscoveryIntelligenceResult["expertSla"]>;
  activateSarathi: () => void;
};

const DiscoveryContext = createContext<DiscoveryContextValue | null>(null);

const GOVERNED_PREFERENCE_PRODUCTS = new Set<string>([
  "home-loan",
  "home-loan-balance-transfer",
  "loan-against-property",
  "personal-loan",
  "business-loan",
]);

function stringAnswer(
  answers: Record<string, string | number | boolean | null> | undefined,
  key: string,
): string {
  const value = answers?.[key];
  return typeof value === "string" ? value : "";
}

function mergeStoredAnswers(stored: Record<string, unknown> | null): DiscoveryAnswers {
  if (!stored) return { ...defaultAnswers };
  const loanAmount =
    typeof stored.loanAmount === "number" && stored.loanAmount > 0
      ? Math.round(stored.loanAmount)
      : defaultAnswers.loanAmount;
  const storedFacts =
    stored.collectedFacts && typeof stored.collectedFacts === "object"
      ? (stored.collectedFacts as DiscoveryAnswers["collectedFacts"])
      : {};
  return {
    ...defaultAnswers,
    ...stored,
    loanAmount,
    collectedFacts: storedFacts,
  } as DiscoveryAnswers;
}

export function DiscoveryProvider({ children }: { children: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const [launchKey, setLaunchKey] = useState(0);
  const [productCode, setProductCode] = useState("");
  const [configUnavailable, setConfigUnavailable] = useState(false);
  const [journeyConfigPhase, setJourneyConfigPhase] = useState<WelcomeConfigPhase>("loading");
  const rememberedWelcome = useRef(false);
  const welcomeAdvanceInFlight = useRef(false);
  const goNextInFlight = useRef(false);
  const launchStateRef = useRef<{
    isOpen: boolean;
    productCode: string;
    phase: WelcomeConfigPhase;
  }>({ isOpen: false, productCode: "", phase: "loading" });
  const configRequestSerial = useRef(0);
  launchStateRef.current = { isOpen, productCode, phase: journeyConfigPhase };
  const sessionStartInFlight = useRef(false);
  const [step, setStep] = useState("welcome");
  const [answers, setAnswers] = useState<DiscoveryAnswers>(defaultAnswers);
  const stepRef = useRef(step);
  stepRef.current = step;
  const answersRef = useRef(answers);
  answersRef.current = answers;
  const [journeyConfig, setJourneyConfig] = useState<CompassJourneyConfig | null>(null);
  const [compassNudge, setCompassNudge] = useState(0);
  const [journeyComplete, setJourneyComplete] = useState(false);
  const [sarathiActivated, setSarathiActivated] = useState(false);
  const [journeySessionToken, setJourneySessionToken] = useState<string | null>(null);
  const [opportunityRef, setOpportunityRef] = useState<string | null>(null);
  const [otpRequired, setOtpRequired] = useState(false);
  const [mobileVerified, setMobileVerified] = useState(false);
  const [intelligence, setIntelligence] = useState<DiscoveryIntelligenceResult | null>(null);
  const [revisitedFieldId, setRevisitedFieldId] = useState<string | null>(null);
  const [activeFieldId, setActiveFieldId] = useState<string | null>(null);
  const openAssessmentFields = useMemo(
    () =>
      notReadyOpenFieldIds({
        assessmentOutcome:
          intelligence?.assessmentOutcome ??
          assessmentOutcomeFromExistingFields({
            recommendationsStatus: intelligence?.recommendationsStatus,
            lenderCount: intelligence?.lenders.length ?? 0,
            assistedOffer: Boolean(intelligence?.assistedOffer),
          }),
        missingPublicFieldKeys: intelligence?.missingPublicFieldKeys,
      }),
    [intelligence],
  );
  const [intelligenceLoading, setIntelligenceLoading] = useState(false);
  const [intelligenceError, setIntelligenceError] = useState<string | null>(null);
  const [persistencePending, setPersistencePending] = useState(false);
  const [persistenceWaitExceeded, setPersistenceWaitExceeded] = useState(false);
  const [intelligenceWaitExceeded, setIntelligenceWaitExceeded] = useState(false);
  const analysisWaitTimer = useRef<number | null>(null);
  const persistenceWaitTimer = useRef<number | null>(null);
  const [lod, setLod] = useState<CompassLodDto | null>(null);
  const [lodLoading, setLodLoading] = useState(false);
  const [lodError, setLodError] = useState<string | null>(null);
  const [uploadLoading, setUploadLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submissionResult, setSubmissionResult] = useState<CompassSubmitResponse | null>(null);
  const [submissionError, setSubmissionError] = useState<string | null>(null);
  const [applicationConsent, setApplicationConsent] = useState<{
    consentAccepted: boolean;
    declarationsAccepted: boolean;
    lenderShareAccepted: boolean;
  } | null>(null);

  const launchDiscovery = useCallback((nextProductCode?: unknown) => {
    if (typeof window !== "undefined") {
      clearDiscoveryLaunchUrl();
    }
    const resolution = resolveDiscoveryLaunchProduct(nextProductCode, readProductCodeFromLocation());
    if (resolution.status !== "resolved") {
      configRequestSerial.current += 1;
      launchStateRef.current = { isOpen: true, productCode: "", phase: "unavailable" };
      setProductCode("");
      setJourneyConfig(null);
      setConfigUnavailable(true);
      setJourneyConfigPhase("unavailable");
      setIsOpen(true);
      setStep("welcome");
      document.body.style.overflow = "hidden";
      return;
    }
    const resolved = resolution.productCode;
    const currentLaunch = launchStateRef.current;
    if (
      !shouldStartDiscoveryLaunch({
        requestedProductCode: resolved,
        openProductCode: currentLaunch.productCode,
        isOpen: currentLaunch.isOpen,
        phase: currentLaunch.phase,
      })
    ) {
      return;
    }
    const clearDefinition = shouldClearJourneyDefinitionOnLaunch(currentLaunch.productCode, resolved);
    launchStateRef.current = { isOpen: true, productCode: resolved, phase: "loading" };
    const serial = ++configRequestSerial.current;
    const applyLoadedConfig = (config: CompassJourneyConfig) => {
      if (configRequestSerial.current !== serial) return;
      if (config.campaignHandoff && config.campaignHandoff.valid === false) {
        setJourneyConfig(null);
        setConfigUnavailable(true);
        setJourneyConfigPhase("unavailable");
        launchStateRef.current = { isOpen: true, productCode: resolved, phase: "unavailable" };
        return;
      }
      setJourneyConfig(config);
      setConfigUnavailable(false);
      setJourneyConfigPhase("ready");
      launchStateRef.current = { isOpen: true, productCode: resolved, phase: "ready" };
    };
    const applyUnavailableConfig = () => {
      if (configRequestSerial.current !== serial) return;
      setJourneyConfig(null);
      setConfigUnavailable(true);
      setJourneyConfigPhase("unavailable");
      launchStateRef.current = { isOpen: true, productCode: resolved, phase: "unavailable" };
    };
    if (clearDefinition) {
      setJourneyComplete(false);
      setJourneySessionToken(null);
      setOpportunityRef(null);
      setIntelligence(null);
      setLod(null);
      setSubmissionResult(null);
      setApplicationConsent(null);
      setMobileVerified(false);
      setOtpRequired(false);
      setRevisitedFieldId(null);
      setActiveFieldId(null);
      setIntelligenceError(null);
      setLodError(null);
      setSubmissionError(null);
      const stored =
        typeof window !== "undefined"
          ? restoreDiscoveryAnswers(window.sessionStorage, resolved)
          : null;
      setAnswers(mergeStoredAnswers(stored));
      const sarthiToken =
        typeof window !== "undefined"
          ? recallSarthiToken(window.sessionStorage) || recallSarthiToken(window.localStorage)
          : null;
      if (sarthiToken) {
        void fetch("/api/quick-compare/turn", {
          headers: { Authorization: `Bearer ${sarthiToken}` },
        })
          .then((response) => (response.ok ? response.json() : null))
          .then((session: { profile?: Parameters<typeof mapSarthiFactsToDiscoveryAnswers>[0] & { mobileVerified?: boolean } } | null) => {
            if (!session?.profile) return;
            const mapped = mapSarthiFactsToDiscoveryAnswers(session.profile);
            if (session.profile.mobileVerified) setMobileVerified(true);
            setAnswers((prev) => ({
              ...prev,
              ...(typeof mapped.mobile === "string" ? { mobile: mapped.mobile } : {}),
              ...(typeof mapped.city === "string" ? { city: mapped.city } : {}),
              ...(typeof mapped.email === "string" ? { personalEmail: mapped.email } : {}),
              ...(typeof mapped.loanAmount === "number" ? { loanAmount: mapped.loanAmount } : {}),
              ...(typeof mapped.monthlyIncome === "number" ? { monthlyIncome: mapped.monthlyIncome } : {}),
              ...(typeof mapped.existingEmi === "number" ? { existingEmi: mapped.existingEmi } : {}),
              ...(typeof mapped.outstandingLoanAmount === "number"
                ? { outstandingLoanAmount: mapped.outstandingLoanAmount }
                : {}),
              ...(typeof mapped.incomeType === "string" ? { incomeType: mapped.incomeType } : {}),
              ...(typeof mapped.displayName === "string" ? { displayName: mapped.displayName } : {}),
              ...(typeof mapped.ageYears === "number" ? { ageYears: mapped.ageYears } : {}),
              ...(typeof mapped.requestedTenureMonths === "number"
                ? { requestedTenureMonths: mapped.requestedTenureMonths }
                : {}),
              collectedFacts: {
                ...prev.collectedFacts,
                ...(typeof mapped.loanAmount === "number" ? { loanAmount: true as const } : {}),
                ...(typeof mapped.monthlyIncome === "number" ? { monthlyIncome: true as const } : {}),
                ...(typeof mapped.existingEmi === "number" ? { existingEmi: true as const } : {}),
                ...(typeof mapped.outstandingLoanAmount === "number"
                  ? { outstandingLoanAmount: true as const }
                  : {}),
                ...(typeof mapped.ageYears === "number" ? { ageYears: true as const } : {}),
                ...(typeof mapped.requestedTenureMonths === "number"
                  ? { requestedTenureMonths: true as const }
                  : {}),
              },
              fieldAnswers: {
                ...prev.fieldAnswers,
                ...Object.fromEntries(
                  Object.entries(mapped)
                    .filter(([, value]) => value != null && String(value).trim())
                    .map(([key, value]) => [key, String(value)]),
                ),
                ...(typeof mapped.loanAmount === "number"
                  ? { requestedAmountLabel: String(mapped.loanAmount), loanAmount: String(mapped.loanAmount) }
                  : {}),
                ...(typeof mapped.monthlyIncome === "number"
                  ? {
                      monthlyIncomeLabel: String(mapped.monthlyIncome),
                      monthlyIncome: String(mapped.monthlyIncome),
                      netMonthlySalary: String(mapped.monthlyIncome),
                    }
                  : {}),
                ...(typeof mapped.email === "string" ? { email: mapped.email, personalEmail: mapped.email } : {}),
              },
            }));
          })
          .catch(() => undefined);
      }
      setJourneyConfig(null);
      setConfigUnavailable(false);
      rememberedWelcome.current = false;
      welcomeAdvanceInFlight.current = false;
      goNextInFlight.current = false;
    }
    setProductCode(resolved);
    setJourneyConfigPhase("loading");
    const resumedToken =
      typeof window !== "undefined" ? restoreJourneyToken(window.sessionStorage, resolved) : null;
    rememberedWelcome.current = !resumedToken;
    welcomeAdvanceInFlight.current = false;
    goNextInFlight.current = false;
    setLaunchKey((k) => k + 1);
    setIsOpen(true);
    setStep("welcome");
    setCompassNudge((n) => n + 1);
    document.body.style.overflow = "hidden";
    if (resumedToken) {
      setJourneySessionToken(resumedToken);
      void fetchCompassResume(resumedToken)
        .then((resume) => {
          if (configRequestSerial.current !== serial) return;
          setOpportunityRef(resume.opportunityRef);
          setMobileVerified(Boolean(resume.mobileVerified));
          if (resume.journeyVersion) {
            void fetchCompassJourneyConfig(resolved, resume.journeyVersion)
              .then(applyLoadedConfig)
              .catch(() => undefined);
          }
          setAnswers((prev) => {
            const resumedPreferences = Object.prototype.hasOwnProperty.call(resume.answers ?? {}, "selectedLenderPreferences")
              ? parseLenderPreferences(resume.answers.selectedLenderPreferences)
              : lenderPreferencesFromAnswers({
                  selectedLenderRef: stringAnswer(resume.answers, "selectedLenderRef"),
                  selectedLenderName: stringAnswer(resume.answers, "selectedLenderName"),
                  selectedProgrammeRef: stringAnswer(resume.answers, "selectedProgrammeRef"),
                });
            const selection = resumedPreferences.length > 0 || Object.prototype.hasOwnProperty.call(resume.answers ?? {}, "selectedLenderPreferences")
              ? preferenceAnswerFields(resumedPreferences)
              : {};
            const next = {
            ...prev,
            ...selection,
            displayName: resume.displayName ?? prev.displayName,
            personalEmail: resume.personalEmail ?? prev.personalEmail,
            fieldAnswers: {
              ...prev.fieldAnswers,
              ...Object.fromEntries(
                Object.entries(resume.answers ?? {})
                  .filter(([, value]) => value != null && String(value).trim())
                  .map(([key, value]) => [key, String(value)]),
              ),
            },
          };
            if (Object.keys(selection).length > 0) persistDiscoveryAnswers(window.sessionStorage, resolved, next);
            return next;
          });
        })
        .catch(() => undefined);
    }
    void fetchCompassJourneyConfig(resolved)
      .then(applyLoadedConfig)
      .catch(applyUnavailableConfig);
  }, []);

  const openDiscovery = launchDiscovery;

  const closeDiscovery = useCallback(() => {
    launchStateRef.current = { ...launchStateRef.current, isOpen: false };
    setIsOpen(false);
    document.body.style.overflow = "";
  }, []);

  useEffect(() => {
    return () => {
      document.body.style.overflow = "";
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const stored = restoreDiscoveryAnswers(window.sessionStorage, productCode);
    if (!stored) return;
    setAnswers((prev) => {
      const merged = mergeStoredAnswers({ ...prev, ...stored });
      return merged.loanAmount === prev.loanAmount &&
        merged.mobile === prev.mobile &&
        merged.city === prev.city &&
        merged.selectedLenderRef === prev.selectedLenderRef &&
        merged.selectedLenderName === prev.selectedLenderName &&
        merged.selectedProgrammeRef === prev.selectedProgrammeRef
        ? prev
        : merged;
    });
  }, [productCode]);

  useEffect(() => {
    const max = journeyConfig?.requestedAmountMax;
    if (typeof max !== "number" || max <= 0) return;
    setAnswers((prev) => (prev.loanAmount > max ? { ...prev, loanAmount: max } : prev));
  }, [journeyConfig]);

  const setAnswer = useCallback(<K extends keyof DiscoveryAnswers>(key: K, value: DiscoveryAnswers[K]) => {
    setAnswers((prev) => {
      const next = { ...prev, [key]: value };
      const factKey = String(key);
      if (isDeclarableNumericKey(factKey)) {
        next.collectedFacts = { ...prev.collectedFacts, [factKey]: true };
      }
      if (typeof window !== "undefined") {
        persistDiscoveryAnswers(window.sessionStorage, productCode, next);
      }
      if (journeySessionToken) {
        void persistCompassAnswers(
          journeySessionToken,
          productCode,
          next,
          governedJourneyFieldIds(journeyConfig),
        );
      }
      return next;
    });
  }, [productCode, journeySessionToken, journeyConfig]);

  const setFieldAnswer = useCallback((fieldId: string, value: string, displayLabel?: string) => {
    const changedField = journeyConfig?.fields.find((field) => field.fieldId === fieldId);
    if (changedField?.purpose === "recommendation" && (answersRef.current.fieldAnswers?.[fieldId] ?? "") !== value) {
      setIntelligence(null);
      setIntelligenceError(null);
    }
    setAnswers((prev) => {
      const fieldLabels = { ...prev.fieldLabels };
      if (!value.trim()) delete fieldLabels[fieldId];
      else if (displayLabel?.trim()) fieldLabels[fieldId] = displayLabel.trim();
      const nextBag = clearInapplicablePublishedAnswers(journeyConfig?.fields ?? [], {
        ...prev.fieldAnswers,
        [fieldId]: value,
      });
      const next = {
        ...prev,
        fieldAnswers: nextBag,
        fieldLabels,
      };
      if (typeof window !== "undefined") {
        persistDiscoveryAnswers(window.sessionStorage, productCode, next);
      }
      if (journeySessionToken) {
        void persistCompassAnswers(
          journeySessionToken,
          productCode,
          next,
          governedJourneyFieldIds(journeyConfig),
        );
      }
      return next;
    });
  }, [productCode, journeySessionToken, journeyConfig]);

  const nudgeCompass = useCallback(() => {
    setCompassNudge((n) => n + 1);
  }, []);

  const selectMatchedLender = useCallback(
    (selection: LenderPreference) => {
      const result = toggleLenderPreference(lenderPreferencesFromAnswers(answersRef.current), selection);
      if (result.status === "limit") return result.status;
      const next = { ...answersRef.current, ...preferenceAnswerFields(result.preferences) };
      answersRef.current = next;
      setAnswers(next);
      if (typeof window !== "undefined") {
        persistDiscoveryAnswers(window.sessionStorage, productCode, next);
      }
      if (journeySessionToken) {
        void persistCompassAnswers(
          journeySessionToken,
          productCode,
          next,
          governedJourneyFieldIds(journeyConfig),
        );
      }
      return result.status;
    },
    [productCode, journeySessionToken, journeyConfig],
  );

  const rememberApplicationConsent = useCallback((input: {
    consentAccepted: boolean;
    declarationsAccepted: boolean;
    lenderShareAccepted: boolean;
  }) => {
    setApplicationConsent(input);
  }, []);

  const nextConfiguredStep = useCallback((current: string) => {
    const order = resolveStepOrder(productCode, journeyConfig, configUnavailable);
    if (!order) return null;
    const idx = order.indexOf(current);
    for (let i = idx + 1; i < order.length; i += 1) {
      const candidate = order[i];
      if (shouldSkipAnsweredStage(candidate, answers, mobileVerified)) continue;
      if (isVacantApplicationStage(candidate, journeyConfig)) continue;
      if (shouldBypassEmptyConfiguredStage(candidate, journeyConfig, answers.fieldAnswers, openAssessmentFields)) continue;
      return candidate;
    }
    return null;
  }, [answers, configUnavailable, journeyConfig, mobileVerified, openAssessmentFields, productCode]);

  const goNext = useCallback((arg?: Partial<DiscoveryAnswers> | { nativeEvent?: unknown }) => {
    const isClickEvent =
      arg != null &&
      typeof arg === "object" &&
      ("nativeEvent" in arg || "currentTarget" in arg || "target" in arg);
    if (goNextInFlight.current) return;
    goNextInFlight.current = true;
    window.setTimeout(() => {
      goNextInFlight.current = false;
    }, 800);
    const merged =
      arg && typeof arg === "object" && !isClickEvent
        ? { ...answers, ...(arg as Partial<DiscoveryAnswers>) }
        : answers;
    setStep((current) => {
      const order = resolveStepOrder(productCode, journeyConfig, configUnavailable);
      if (!order) {
        return current;
      }
      const idx = order.indexOf(current);
      for (let i = idx + 1; i < order.length; i += 1) {
        const candidate = order[i];
        if (shouldSkipAnsweredStage(candidate, merged, mobileVerified)) continue;
        if (isVacantApplicationStage(candidate, journeyConfig)) continue;
        if (shouldBypassEmptyConfiguredStage(candidate, journeyConfig, merged.fieldAnswers, openAssessmentFields)) continue;
        if (
          candidate === "monthlyIncome" &&
          !isMonthlyIncomeStepRequired(journeyConfig, {
            ...merged,
            employmentTypeCode: merged.incomeType,
          })
        ) {
          continue;
        }
        return candidate ?? current;
      }
      return current;
    });
    nudgeCompass();
  }, [configUnavailable, nudgeCompass, productCode, journeyConfig, answers, mobileVerified, openAssessmentFields]);

  useEffect(() => {
    goNextInFlight.current = false;
  }, [step]);

  const goBack = useCallback(() => {
    if (isConfiguredQuestionStage(step) && activeFieldId) {
      const previous = previousAnsweredFieldId(
        fieldsForConfiguredStage(step, journeyConfig),
        answers.fieldAnswers,
        activeFieldId,
      );
      if (previous) {
        setRevisitedFieldId(previous);
        return;
      }
    }
    let reopen: string | null = null;
    const target = ((current: string) => {
      const order = resolveStepOrder(productCode, journeyConfig, configUnavailable);
      if (!order) return current;
      const idx = order.indexOf(current);
      for (let i = idx - 1; i >= 0; i -= 1) {
        const candidate = order[i];
        if (shouldSkipAnsweredStage(candidate, answers, mobileVerified)) continue;
        if (isVacantApplicationStage(candidate, journeyConfig)) continue;
        if (isConfiguredQuestionStage(candidate)) {
          reopen = previousAnsweredFieldId(fieldsForConfiguredStage(candidate, journeyConfig), answers.fieldAnswers);
          if (!reopen) continue;
          return candidate;
        }
        if (shouldBypassEmptyConfiguredStage(candidate, journeyConfig, answers.fieldAnswers, openAssessmentFields)) continue;
        if (
          candidate === "advantage" &&
          shouldSkipUnavailableAdvantageStage({
            assessmentOutcome:
              intelligence?.assessmentOutcome ??
              assessmentOutcomeFromExistingFields({
                recommendationsStatus: intelligence?.recommendationsStatus,
                lenderCount: intelligence?.lenders.length ?? 0,
                assistedOffer: Boolean(intelligence?.assistedOffer),
              }),
            advantageDisplayable: publishedAdvantageIsDisplayable(
              intelligence?.advantage,
              authoritativeRequestedAmountRupees(answers),
            ),
          })
        ) {
          continue;
        }
        if (
          candidate === "monthlyIncome" &&
          !isMonthlyIncomeStepRequired(journeyConfig, {
            ...answers,
            incomeType: answers.incomeType,
            employmentTypeCode: answers.incomeType,
            annualTurnover: answers.annualTurnover,
          })
        ) {
          continue;
        }
        return candidate ?? current;
      }
      return current;
    })(step);
    setRevisitedFieldId(reopen);
    setStep(target);
  }, [configUnavailable, productCode, journeyConfig, answers, mobileVerified, intelligence, openAssessmentFields, step, activeFieldId]);

  const beginFromWelcome = useCallback(() => {
    const decision = decideWelcomeContinuation({
      phase: journeyConfigPhase,
      advanceInFlight: welcomeAdvanceInFlight.current,
    });
    if (decision === "remember") {
      rememberedWelcome.current = true;
      return;
    }
    if (decision !== "advance") return;
    welcomeAdvanceInFlight.current = true;
    goNext();
    window.setTimeout(() => {
      welcomeAdvanceInFlight.current = false;
    }, 0);
  }, [goNext, journeyConfigPhase]);

  useEffect(() => {
    if (!shouldFlushRememberedWelcome(journeyConfigPhase, rememberedWelcome.current)) return;
    rememberedWelcome.current = false;
    beginFromWelcome();
  }, [beginFromWelcome, journeyConfigPhase]);

  const retryJourneyConfig = useCallback(() => {
    if (!productCode) {
      const resolved = readProductCodeFromLocation();
      if (resolved) launchDiscovery(resolved);
      return;
    }
    setJourneyConfig(null);
    setConfigUnavailable(false);
    setJourneyConfigPhase("loading");
    void fetchCompassJourneyConfig(productCode)
      .then((config) => {
        if (config.campaignHandoff && config.campaignHandoff.valid === false) {
          setJourneyConfig(null);
          setConfigUnavailable(true);
          setJourneyConfigPhase("unavailable");
          return;
        }
        setJourneyConfig(config);
        setConfigUnavailable(false);
        setJourneyConfigPhase("ready");
      })
      .catch(() => {
        setJourneyConfig(null);
        setConfigUnavailable(true);
        setJourneyConfigPhase("unavailable");
      });
  }, [launchDiscovery, productCode]);

  const completeJourney = useCallback(() => {
    setJourneyComplete(true);
  }, []);

  const startJourneySession = useCallback(async (otpVerificationToken?: string) => {
    if (journeySessionToken || sessionStartInFlight.current) return;
    sessionStartInFlight.current = true;
    try {
    const currentAnswers = answersRef.current;
    const started = await startCompassJourney({
      productCode,
      mobile: currentAnswers.mobile,
      city: currentAnswers.city || undefined,
      displayName: currentAnswers.displayName,
      otpVerificationToken,
    });
    setJourneySessionToken(started.journeySessionToken);
    setOpportunityRef(started.opportunityRef);
    setOtpRequired(started.otpRequired);
    setMobileVerified(started.mobileVerified === true);
    if (typeof window !== "undefined") {
      persistJourneyToken(window.sessionStorage, productCode, started.journeySessionToken);
    }
    signalCompassCustomerEngaged();
    if (started.mobileVerified === true) {
      setAnswer("otpVerified", true);
    }
    if (started.campaignEmail?.value && started.campaignEmail.independentlyVerified === false) {
      setAnswer("personalEmail", started.campaignEmail.value);
    }
    try {
      await persistCompassAnswers(started.journeySessionToken, productCode, answersRef.current);
    } catch {
      /* Prefill persistence must not block the existing journey start. */
    }
    } finally {
      sessionStartInFlight.current = false;
    }
  }, [answers.city, answers.mobile, journeySessionToken, productCode, setAnswer]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!isOpen || journeySessionToken || sessionStartInFlight.current) return;
    if (!recallSarthiHandoff(window.sessionStorage)) return;
    if (!mobileVerified) return;
    if ((answers.mobile || "").replace(/\D/g, "").length < 10) return;
    void startJourneySession()
      .then(() => {
        const current = stepRef.current;
        if (
          current === "welcome" ||
          current === "mobile" ||
          current === "otp" ||
          shouldSkipAnsweredStage(current, answersRef.current, true)
        ) {
          goNext();
        }
      })
      .catch(() => undefined);
  }, [answers.mobile, goNext, isOpen, journeySessionToken, mobileVerified, startJourneySession]);

  useEffect(() => {
    if (!isOpen) return;
    if (!shouldSkipAnsweredStage(step, answers, mobileVerified)) return;
    if (!goNextInFlight.current) {
      goNext();
      return;
    }
    const timer = window.setTimeout(() => {
      if (shouldSkipAnsweredStage(stepRef.current, answersRef.current, mobileVerified)) goNext();
    }, 850);
    return () => window.clearTimeout(timer);
  }, [answers, goNext, isOpen, mobileVerified, step]);

  const intelligenceRequest = useRef<Promise<boolean> | null>(null);

  const clearAnalysisWait = useCallback(() => {
    if (analysisWaitTimer.current != null) {
      window.clearTimeout(analysisWaitTimer.current);
      analysisWaitTimer.current = null;
    }
  }, []);

  const clearPersistenceWait = useCallback(() => {
    if (persistenceWaitTimer.current != null) {
      window.clearTimeout(persistenceWaitTimer.current);
      persistenceWaitTimer.current = null;
    }
  }, []);

  const loadIntelligence = useCallback(async () => {
    if (intelligenceRequest.current) return intelligenceRequest.current;
    const request = (async () => {
      if (!journeySessionToken) {
        setIntelligenceError("Your session could not be verified. Please restart the journey.");
        return false;
      }
      setPersistencePending(true);
      setPersistenceWaitExceeded(false);
      setIntelligenceLoading(false);
      setIntelligenceWaitExceeded(false);
      setIntelligenceError(null);
      clearAnalysisWait();
      clearPersistenceWait();
      persistenceWaitTimer.current = window.setTimeout(() => {
        setPersistenceWaitExceeded(true);
      }, ANALYSIS_CUSTOMER_WAIT_MS);
      try {
        const result = await fetchDiscoveryIntelligence({
          product: productCode,
          answers,
          journeySessionToken,
          onAnalysisRequestStarted: () => {
            clearPersistenceWait();
            setPersistencePending(false);
            setPersistenceWaitExceeded(false);
            setIntelligenceLoading(true);
            setIntelligenceWaitExceeded(false);
            clearAnalysisWait();
            analysisWaitTimer.current = window.setTimeout(() => {
              setIntelligenceWaitExceeded(true);
            }, ANALYSIS_CUSTOMER_WAIT_MS);
          },
        });
        setIntelligence(result);
        const outcome =
          result.assessmentOutcome ??
          assessmentOutcomeFromExistingFields({
            recommendationsStatus: result.recommendationsStatus,
            lenderCount: result.lenders.length,
            assistedOffer: Boolean(result.assistedOffer),
          });
        if (outcome === "technical_failure") {
          setIntelligenceError(
            "We could not complete analysis right now. Your details are saved — please try again shortly.",
          );
          return false;
        }
        if (
          GOVERNED_PREFERENCE_PRODUCTS.has(productCode) &&
          (outcome === "lender_recommendations" || outcome === "assisted_offer")
        ) {
          const current = lenderPreferencesFromAnswers(answersRef.current);
          const kept = retainEligibleLenderPreferences(
            current,
            result.lenders.map((lender) => ({
              lenderRef: lender.id,
              lenderName: lender.name,
              programmeRef: lender.programmeRef ?? "",
            })),
          );
          if (kept.length !== current.length) {
            const next = { ...answersRef.current, ...preferenceAnswerFields(kept) };
            answersRef.current = next;
            setAnswers(next);
            persistDiscoveryAnswers(window.sessionStorage, productCode, next);
            void persistCompassAnswers(journeySessionToken, productCode, next, governedJourneyFieldIds(journeyConfig));
          }
        }
        return true;
      } catch (err) {
        const analysisFailed =
          err instanceof Error &&
          err.message === "Analysis is temporarily unavailable. Please try again shortly.";
        setIntelligenceError(
          analysisFailed
            ? "We could not complete analysis right now. Your details are saved — please try again shortly."
            : "We could not save your answers, so your calculation has not started. Please try again.",
        );
        return false;
      } finally {
        clearAnalysisWait();
        clearPersistenceWait();
        setPersistencePending(false);
        setPersistenceWaitExceeded(false);
        setIntelligenceLoading(false);
        setIntelligenceWaitExceeded(false);
      }
    })();
    intelligenceRequest.current = request;
    try {
      return await request;
    } finally {
      intelligenceRequest.current = null;
    }
  }, [answers, clearAnalysisWait, clearPersistenceWait, journeyConfig, journeySessionToken, productCode]);

  const loadLod = useCallback(async () => {
    if (!journeySessionToken) {
      setLodError("Your session could not be verified. Please restart the journey.");
      return;
    }
    setLodLoading(true);
    setLodError(null);
    try {
      const result = await fetchCompassLod(journeySessionToken);
      setLod(result);
      if (result.warning && result.items.length === 0) {
        setLodError(result.warning);
      }
    } catch {
      setLodError("We could not load your document checklist right now. Please try again shortly.");
    } finally {
      setLodLoading(false);
    }
  }, [journeySessionToken]);

  const uploadDocumentFiles = useCallback(
    async (files: File[], options?: { typeRef?: string }) => {
      if (!journeySessionToken || files.length === 0) return;
      setUploadLoading(true);
      setLodError(null);
      try {
        const result = await uploadCompassDocuments(journeySessionToken, files, options);
        setLod(result.lod);
      } catch (err) {
        setLodError(err instanceof Error ? err.message : "Upload failed. Please try again.");
      } finally {
        setUploadLoading(false);
      }
    },
    [journeySessionToken],
  );

  const submitApplication = useCallback(
    async (input: {
      consentAccepted: boolean;
      declarationsAccepted: boolean;
      lenderShareAccepted: boolean;
    }) => {
      if (!journeySessionToken) {
        setSubmissionError("Your session could not be verified. Please restart the journey.");
        return;
      }
      if (!input.consentAccepted || !input.declarationsAccepted || !input.lenderShareAccepted) {
        setSubmissionError("Please accept all declarations before submitting.");
        return;
      }
      setSubmitting(true);
      setSubmissionError(null);
      try {
        // Submit only after the reviewed answers and preferences are stored.
        await persistCompassAnswers(
          journeySessionToken,
          productCode,
          answersRef.current,
          governedJourneyFieldIds(journeyConfig),
        ).catch(() => {
          throw new Error("We could not save your latest details. Please try submitting again.");
        });
        const result = await submitCompassApplication(journeySessionToken, {
          consentAccepted: input.consentAccepted,
          lenderShareAccepted: input.lenderShareAccepted,
          declarationsAccepted: input.declarationsAccepted,
        });
        setSubmissionResult(result);
        setJourneyComplete(true);
        setStep("confirmation");
      } catch (err) {
        setSubmissionError(err instanceof Error ? err.message : "Submission failed.");
      } finally {
        setSubmitting(false);
      }
    },
    [journeyConfig, journeySessionToken, productCode],
  );

  const requestTalkToExpert = useCallback(async () => {
    if (!journeySessionToken) {
      setIntelligenceError("Your session could not be verified. Please restart the journey.");
      return null;
    }
    try {
      const sla = await requestCompassTalkToExpert(journeySessionToken);
      setIntelligence((prev) => (prev ? { ...prev, expertSla: sla } : prev));
      return sla;
    } catch (err) {
      setIntelligenceError(err instanceof Error ? err.message : "Unable to request a specialist right now.");
      return null;
    }
  }, [journeySessionToken]);

  const activateSarathi = useCallback(() => {
    setJourneyComplete(true);
    setSarathiActivated(true);
    setIsOpen(false);
    document.body.style.overflow = "";
    window.setTimeout(() => {
      document.getElementById("advantage-conversation")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 450);
  }, []);

  const value = useMemo(
    () => ({
      isOpen,
      launchKey,
      productCode,
      step,
      answers,
      journeyConfig,
      configUnavailable,
      journeyConfigPhase,
      compassNudge,
      journeyComplete,
      sarathiActivated,
      journeySessionToken,
      opportunityRef,
      otpRequired,
      intelligence,
      intelligenceLoading,
      intelligenceError,
      persistencePending,
      persistenceWaitExceeded,
      intelligenceWaitExceeded,
      lod,
      lodLoading,
      lodError,
      uploadLoading,
      submitting,
      submissionResult,
      submissionError,
      launchDiscovery,
      openDiscovery,
      closeDiscovery,
      setAnswer,
      setFieldAnswer,
      selectMatchedLender,
      goNext,
      beginFromWelcome,
      retryJourneyConfig,
      goBack,
      revisitedFieldId,
      setRevisitedFieldId,
      activeFieldId,
      setActiveFieldId,
      nudgeCompass,
      completeJourney,
      startJourneySession,
      loadIntelligence,
      loadLod,
      uploadDocumentFiles,
      submitApplication,
      applicationConsent,
      rememberApplicationConsent,
      nextConfiguredStep,
      requestTalkToExpert,
      activateSarathi,
    }),
    [
      isOpen,
      launchKey,
      productCode,
      step,
      answers,
      journeyConfig,
      configUnavailable,
      journeyConfigPhase,
      compassNudge,
      journeyComplete,
      sarathiActivated,
      journeySessionToken,
      opportunityRef,
      otpRequired,
      intelligence,
      intelligenceLoading,
      intelligenceError,
      persistencePending,
      persistenceWaitExceeded,
      intelligenceWaitExceeded,
      lod,
      lodLoading,
      lodError,
      uploadLoading,
      submitting,
      submissionResult,
      submissionError,
      launchDiscovery,
      openDiscovery,
      closeDiscovery,
      setAnswer,
      setFieldAnswer,
      selectMatchedLender,
      goNext,
      beginFromWelcome,
      retryJourneyConfig,
      goBack,
      revisitedFieldId,
      setRevisitedFieldId,
      activeFieldId,
      setActiveFieldId,
      nudgeCompass,
      completeJourney,
      startJourneySession,
      loadIntelligence,
      loadLod,
      uploadDocumentFiles,
      submitApplication,
      applicationConsent,
      rememberApplicationConsent,
      nextConfiguredStep,
      requestTalkToExpert,
      activateSarathi,
    ],
  );

  return <DiscoveryContext.Provider value={value}>{children}</DiscoveryContext.Provider>;
}

export function useDiscovery() {
  const ctx = useContext(DiscoveryContext);
  if (!ctx) throw new Error("useDiscovery must be used within DiscoveryProvider");
  return ctx;
}

export function useDiscoveryOptional() {
  return useContext(DiscoveryContext);
}
