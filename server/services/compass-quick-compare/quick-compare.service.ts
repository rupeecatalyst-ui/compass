import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@server/lib/prisma";
import { ecmContactRepository } from "@server/repositories/ecm/contact.repository";
import { resolveCompassGatewayOrganizationId } from "@server/services/compass-customer-gateway/compass-organization.resolver";
import { requestCompassCustomerOtp, verifyCompassCustomerOtp } from "@server/services/compass-customer-gateway/compass-otp.service";
import { CompassJourneyError } from "@server/services/compass-customer-gateway/compass-journey-errors";
import { compassOtpMode } from "@/lib/compass-otp/adapter";
import {
  QUICK_COMPARE_DISCLOSURE,
  QUICK_COMPARE_LIMITS,
  QUICK_COMPARE_PRODUCT_HREFS,
  QUICK_COMPARE_PRODUCT_LABELS,
  SARTHI_HANDOFF_HREFS,
  SARTHI_HANDOFF_LABELS,
  emptyQuickCompareProfile,
  emptyQuickCompareUsage,
} from "@/constants/compass-quick-compare";
import {
  applyExtractedFacts,
  applyStructuredAnswer,
  displayStructuredAnswer,
  extractNaturalFacts,
  nextControl,
  normalizeQuickCompareProfile,
  promptForStep,
  welcomeProfile,
  welcomeUniversalProfile,
} from "@/lib/compass-quick-compare/conversation";
import {
  amountConfirmPrompt,
  applyConfirmedFact,
  detectSarthiLanguageSwitch,
  evaluateUniversalSarathiGate,
  findUnconfirmedAmount,
  inferSarthiConversationLanguage,
  isAmountConfirmation,
  isSarthiFinancialQuestion,
  languageSwitchedCopy,
  budgetContinuityCopy,
  continuityRecoveryCopy,
  normalizeSarthiLanguage,
  outageCopy,
  universalFallbackReply,
  universalOpening,
} from "@/lib/compass-quick-compare/universal";
import {
  applyAuthorizedSarthiFacts,
  authorizeSarthiAnalysisProposal,
  liveSarthiAiAllowed,
  parseSarthiAnalysisProposal,
  sarthiAnalysisExtractPrompt,
  sarthiContinuitySummaryPrompt,
  shouldInvokeSarthiAnalysis,
  shouldSummarizeSarthiContext,
} from "@/lib/compass-quick-compare/analysis-facts";
import {
  compassReferralSnapshotFields,
  resolveCompassReferralRef,
  sanitizeGovernedReferralRef,
} from "@server/services/compass-customer-gateway/resolve-compass-referral";
import { buildQuickCompareReport, type PublishedRateHint } from "@/lib/compass-quick-compare/finance";
import { completeQuickCompareTurn, sanitizeQuickComparePrompt } from "@/lib/compass-quick-compare/openai";
import {
  mergeFirstTouchAttribution,
  sanitizeDigitalAttribution,
  toQuickCompareAttributionJson,
} from "@/lib/compass-customer-gateway/digital-attribution";
import { evaluateCustomerSarathiDomainGate } from "@/lib/compass-quick-compare/domain-gate";
import {
  otpRejectedCopy,
  applyOnboardingAnswer,
  applySarthiDialogueFacts,
  applyVolunteeredOnboardingFacts,
  assistedReviewCopy,
  mapLanguageChoice,
  nextOnboardingStep,
  onboardingComplete,
  onboardingControl,
  onboardingPrompt,
  publishedHandoffCode,
  SARTHI_ASSISTED_ENTERPRISE_CODES,
  sarthiLanguage,
} from "@/lib/compass-quick-compare/onboarding";
import { validateCustomerSarathiFacingText } from "@/lib/compass-quick-compare/response-validation";
import { rewriteRepeatedConfirmedAsk } from "@/lib/compass-quick-compare/ask-once";
import { loadGovernedQuickCompareRecommendations } from "@server/services/compass-quick-compare/governed-recommendations";
import { getCompassProductDefinition } from "@/constants/compass-customer-gateway/product-registry";
import type { CompassProductCode } from "@/constants/compass-customer-gateway/product-registry";
import { journeyPublicationState } from "@/lib/product-journey/publication";
import { normalizeEcmMobile } from "@/lib/enterprise-contact-master/contact-registry";
import { listEteTasks, registerEteTask } from "@/lib/enterprise-task-engine/task-registry";
import { ETE_TASK_TYPES } from "@/constants/enterprise-task-engine/lifecycle";
import type {
  QuickCompareProfile,
  QuickCompareReport,
  QuickCompareSessionDto,
  QuickCompareUsage,
} from "@/types/compass-quick-compare";
import { Prisma } from "@prisma/client";
import { logOps } from "@/lib/ops/structured-log";

const bankerAvailability = new Map<string, number>();

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function asProfile(value: Prisma.JsonValue): QuickCompareProfile {
  return normalizeQuickCompareProfile({ ...emptyQuickCompareProfile(), ...(value as Partial<QuickCompareProfile>) });
}

function asUsage(value: Prisma.JsonValue): QuickCompareUsage {
  return { ...emptyQuickCompareUsage(), ...(value as Partial<QuickCompareUsage>) };
}

function bankerAvailable(organizationId: string): boolean {
  const until = bankerAvailability.get(organizationId) ?? 0;
  return until > Date.now();
}

function sanitizeReferralRef(value: unknown): string | null {
  return sanitizeGovernedReferralRef(value);
}

function applyConfirmedAmount(profile: QuickCompareProfile, pending: NonNullable<QuickCompareProfile["pendingAmount"]>): QuickCompareProfile {
  const next = { ...profile, loans: [...profile.loans], pendingAmount: null };
  if (pending.field === "monthlyIncome") next.monthlyIncome = pending.value;
  if (pending.field === "annualTurnover") next.annualTurnover = pending.value;
  if (pending.field === "additionalFunding") next.additionalFunding = pending.value;
  if (pending.field === "monthlyEmi") {
    next.hasExistingLoans = true;
    next.loans = [
      {
        lender: next.loans[0]?.lender ?? null,
        monthlyEmi: pending.value,
        roiPercent: next.loans[0]?.roiPercent ?? null,
        outstanding: next.loans[0]?.outstanding ?? null,
        remainingTenureMonths: next.loans[0]?.remainingTenureMonths ?? null,
      },
    ];
  }
  if (pending.field === "outstanding") {
    next.hasExistingLoans = true;
    next.loans = [
      {
        lender: next.loans[0]?.lender ?? null,
        monthlyEmi: next.loans[0]?.monthlyEmi ?? null,
        roiPercent: next.loans[0]?.roiPercent ?? null,
        outstanding: pending.value,
        remainingTenureMonths: next.loans[0]?.remainingTenureMonths ?? null,
      },
    ];
  }
  return next;
}

function dailyBudgetInr(): number {
  const configured = Number(process.env.QUICK_COMPARE_DAILY_BUDGET_INR);
  return Number.isFinite(configured) && configured > 0 ? configured : QUICK_COMPARE_LIMITS.dailyBudgetInr;
}

async function organizationSpendToday(organizationId: string): Promise<number> {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const rows = await prisma.quickCompareSession.findMany({
    where: { organizationId, lastInteractionAt: { gte: start } },
    select: { usageJson: true },
  });
  return rows.reduce((sum, row) => sum + asUsage(row.usageJson).estimatedCostInr, 0);
}

function auditQuickCompare(action: string, entityId: string, userId?: string | null) {
  logOps("info", {
    timestamp: new Date().toISOString(),
    correlationId: entityId,
    userId: userId ?? null,
    module: "Customer",
    entityId,
    action,
    result: "Success",
  });
}

async function loadPublishedRates(organizationId: string): Promise<PublishedRateHint[]> {
  const rows = await prisma.enterpriseLenderProgram.findMany({
    where: {
      organizationId,
      isLivePublished: true,
      lifecycleStatus: "active",
      productCode: { in: ["HOME_LOAN", "HOME_LOAN_BT", "PERSONAL_LOAN", "LAP", "BUSINESS_LOAN_UNSECURED"] },
    },
    select: {
      productCode: true,
      minRoiPercent: true,
      roiPercent: true,
      maxTenureMonths: true,
      processingFeePct: true,
    },
  });
  const byProduct = new Map<string, PublishedRateHint>();
  for (const row of rows) {
    if (!row.productCode) continue;
    const rate = row.minRoiPercent ?? row.roiPercent;
    const current = byProduct.get(row.productCode);
    if (!current || (rate != null && (current.minRoiPercent == null || rate < current.minRoiPercent))) {
      byProduct.set(row.productCode, {
        productCode: row.productCode,
        minRoiPercent: rate ?? null,
        maxTenureMonths: row.maxTenureMonths,
        processingFeePct: row.processingFeePct,
      });
    }
  }
  return [...byProduct.values()];
}

const QUICK_COMPARE_JOURNEY_PRODUCTS = [
  "HOME_LOAN",
  "HOME_LOAN_BT",
  "PERSONAL_LOAN",
  "LAP",
  "BUSINESS_LOAN_UNSECURED",
] as const;

async function loadPublishedJourneyProductCodes(organizationId: string): Promise<string[]> {
  const published: string[] = [];
  for (const productCode of QUICK_COMPARE_JOURNEY_PRODUCTS) {
    if ((await journeyPublicationState(organizationId, productCode)) === "effective") {
      published.push(productCode);
    }
  }
  return published;
}

async function appendMessage(sessionId: string, role: string, body: string) {
  await prisma.quickCompareMessage.create({ data: { sessionId, role, body } });
}

async function toDto(sessionId: string, sessionToken: string): Promise<QuickCompareSessionDto> {
  const session = await prisma.quickCompareSession.findUniqueOrThrow({
    where: { id: sessionId },
    include: { messages: { orderBy: { createdAt: "asc" } } },
  });
  const profile = asProfile(session.profileJson);
  return {
    sessionToken,
    status: session.status,
    conversationStatus: session.conversationStatus,
    assistanceStatus: session.assistanceStatus,
    contactId: session.contactId,
    profile,
    messages: session.messages.map((row) => ({
      id: row.id,
      role: row.role as QuickCompareSessionDto["messages"][number]["role"],
      body: row.body,
      createdAt: row.createdAt.toISOString(),
    })),
    control:
      session.conversationStatus === "human"
        ? { kind: "none" }
        : profile.entryMode === "universal"
          ? onboardingComplete(profile)
            ? { kind: "none" }
            : onboardingControl(profile)
          : nextControl(profile),
    report: (session.reportJson as QuickCompareReport | null) ?? null,
    usage: asUsage(session.usageJson),
    disclosure: QUICK_COMPARE_DISCLOSURE,
    bankerAvailable: bankerAvailable(session.organizationId),
  };
}

async function findSessionByToken(token: string) {
  const session = await prisma.quickCompareSession.findUnique({
    where: { publicTokenHash: hashToken(token) },
  });
  if (!session) throw new Error("SESSION_NOT_FOUND");
  return session;
}

async function reconcileContact(organizationId: string, profile: QuickCompareProfile) {
  if (!profile.mobile || !profile.fullName) return null;
  const mobile = normalizeEcmMobile(profile.mobile);
  const existing = await ecmContactRepository.findIdentityByMobile(organizationId, mobile);
  if (existing) {
    await prisma.ecmContact.update({
      where: { id: existing.id },
      data: {
        name: profile.fullName,
        personalEmail: profile.email ?? undefined,
        employmentType: profile.employmentType ?? undefined,
        ...(profile.city?.trim() && !existing.city?.trim() ? { city: profile.city.trim() } : {}),
        lastActiveAt: new Date(),
        modifiedBy: "compass-quick-compare",
      },
    });
    return existing.id;
  }
  const created = await ecmContactRepository.create({
    organizationId,
    name: profile.fullName,
    mobilePrimary: mobile,
    personalEmail: profile.email ?? undefined,
    employmentType: profile.employmentType ?? undefined,
    city: profile.city?.trim() || undefined,
    status: "provisional",
    roles: ["customer"],
    primaryRole: "customer",
    additionalRoles: [],
    createdBy: "compass-quick-compare",
    modifiedBy: "compass-quick-compare",
  });
  return created.id;
}

async function applyPublicationAssistance(
  organizationId: string,
  profile: QuickCompareProfile,
): Promise<QuickCompareProfile> {
  const next = { ...profile, loans: [...profile.loans], cards: [...profile.cards] };
  if (next.productUndecided) {
    next.assistedReview = true;
    return next;
  }
  if (!next.requestedLaunchProduct) return next;
  const published = (await journeyPublicationState(organizationId, next.requestedLaunchProduct)) === "effective";
  const compassCode = publishedHandoffCode(next.requestedLaunchProduct);
  if (!published || !compassCode || compassCode === "education-loan") {
    next.assistedReview = true;
    return next;
  }
  if (SARTHI_ASSISTED_ENTERPRISE_CODES.has(next.requestedLaunchProduct) && !published) {
    next.assistedReview = true;
    return next;
  }
  next.assistedReview = false;
  return next;
}

function addQuickCompareLlmUsage(
  usage: QuickCompareUsage & { lastOverrideReason: string | null },
  llm: Awaited<ReturnType<typeof completeQuickCompareTurn>>,
  purpose: "dialogue" | "analysis",
): QuickCompareUsage & { lastOverrideReason: string | null } {
  return {
    ...usage,
    provider: llm.usage.provider,
    promptTokens: usage.promptTokens + llm.usage.promptTokens,
    completionTokens: usage.completionTokens + llm.usage.completionTokens,
    reasoningTokens: (usage.reasoningTokens ?? 0) + (llm.usage.reasoningTokens ?? 0),
    dialoguePromptTokens:
      purpose === "dialogue" ? (usage.dialoguePromptTokens ?? 0) + llm.usage.promptTokens : usage.dialoguePromptTokens,
    dialogueCompletionTokens:
      purpose === "dialogue"
        ? (usage.dialogueCompletionTokens ?? 0) + llm.usage.completionTokens
        : usage.dialogueCompletionTokens,
    analysisPromptTokens:
      purpose === "analysis" ? (usage.analysisPromptTokens ?? 0) + llm.usage.promptTokens : usage.analysisPromptTokens,
    analysisCompletionTokens:
      purpose === "analysis"
        ? (usage.analysisCompletionTokens ?? 0) + llm.usage.completionTokens
        : usage.analysisCompletionTokens,
    estimatedCostInr: usage.estimatedCostInr + llm.usage.estimatedCostInr,
    openaiCalls: usage.openaiCalls + (llm.usage.liveOpenAi ? 1 : 0),
    liveOpenAi: llm.usage.liveOpenAi,
  };
}

async function maybeAnalyzeCustomerFacts(input: {
  organizationId: string;
  profile: QuickCompareProfile;
  usage: QuickCompareUsage & { lastOverrideReason: string | null };
  customerText: string;
}): Promise<{ profile: QuickCompareProfile; usage: QuickCompareUsage & { lastOverrideReason: string | null } }> {
  let profile = input.profile;
  let usage = input.usage;
  if (!shouldInvokeSarthiAnalysis(input.customerText)) return { profile, usage };
  if (usage.lastOverrideReason === "analysis_validated") return { profile, usage };
  const spendToday = await organizationSpendToday(input.organizationId);
  if (
    !liveSarthiAiAllowed({
      openaiCalls: usage.openaiCalls,
      maxCalls: QUICK_COMPARE_LIMITS.maxUniversalOpenAiCalls,
      spendToday,
      dailyBudget: dailyBudgetInr(),
    })
  ) {
    usage.lastOverrideReason = usage.lastOverrideReason ?? "analysis_deferred";
    return { profile, usage };
  }
  try {
    const llm = await completeQuickCompareTurn({
      purpose: "analysis",
      analysisKind: "extract",
      prompt: sarthiAnalysisExtractPrompt(input.customerText, profile),
    });
    usage = addQuickCompareLlmUsage(usage, llm, "analysis");
    if (!llm.usage.liveOpenAi) return { profile, usage };
    const proposal = parseSarthiAnalysisProposal(llm.text);
    if (!proposal) {
      usage.lastOverrideReason = "analysis_unparsed";
      return { profile, usage };
    }
    const authorized = authorizeSarthiAnalysisProposal({
      utterance: input.customerText,
      proposal,
      profile,
    });
    profile = applyAuthorizedSarthiFacts(profile, authorized);
    usage.lastOverrideReason = "analysis_validated";
  } catch {
    usage.lastOverrideReason = "analysis_unavailable";
  }
  return { profile, usage };
}

async function maybeSummarizeConversation(input: {
  sessionId: string;
  organizationId: string;
  profile: QuickCompareProfile;
  usage: QuickCompareUsage & { lastOverrideReason: string | null };
}): Promise<{ profile: QuickCompareProfile; usage: QuickCompareUsage & { lastOverrideReason: string | null } }> {
  let profile = input.profile;
  let usage = input.usage;
  const messageCount = await prisma.quickCompareMessage.count({ where: { sessionId: input.sessionId } });
  if (
    !shouldSummarizeSarthiContext({
      messageCount,
      promptTokens: usage.promptTokens,
      completionTokens: usage.completionTokens,
      maxSessionTokens: QUICK_COMPARE_LIMITS.maxSessionTokens,
    })
  ) {
    return { profile, usage };
  }
  const spendToday = await organizationSpendToday(input.organizationId);
  if (
    !liveSarthiAiAllowed({
      openaiCalls: usage.openaiCalls,
      maxCalls: QUICK_COMPARE_LIMITS.maxUniversalOpenAiCalls,
      spendToday,
      dailyBudget: dailyBudgetInr(),
    })
  ) {
    return { profile, usage };
  }
  const older = await prisma.quickCompareMessage.findMany({
    where: { sessionId: input.sessionId, role: { in: ["customer", "saarathi"] } },
    orderBy: { createdAt: "asc" },
    select: { role: true, body: true },
  });
  if (older.length <= 12) return { profile, usage };
  try {
    const llm = await completeQuickCompareTurn({
      purpose: "analysis",
      analysisKind: "continuity",
      prompt: sarthiContinuitySummaryPrompt({
        summary: profile.conversationSummary,
        facts: {
          product: profile.requestedLaunchProduct,
          additionalFunding: profile.additionalFunding,
          monthlyIncome: profile.monthlyIncome,
          annualTurnover: profile.annualTurnover ?? null,
          city: profile.city,
          emi: profile.loans[0]?.monthlyEmi ?? null,
        },
        olderMessages: older.slice(0, -12).map((row) => `${row.role}: ${row.body}`),
      }),
    });
    usage = addQuickCompareLlmUsage(usage, llm, "analysis");
    if (llm.usage.liveOpenAi && llm.text.trim()) {
      profile = { ...profile, conversationSummary: llm.text.trim().slice(0, 1200) };
      usage.lastOverrideReason = "continuity_summary";
    }
  } catch {
    usage.lastOverrideReason = usage.lastOverrideReason ?? "continuity_summary_unavailable";
  }
  return { profile, usage };
}

async function appendUniversalDialogueReply(input: {
  sessionId: string;
  organizationId: string;
  profile: QuickCompareProfile;
  usage: QuickCompareUsage & { lastOverrideReason: string | null };
  customerText: string;
  language: ReturnType<typeof sarthiLanguage>;
}): Promise<{ usage: QuickCompareUsage & { lastOverrideReason: string | null }; profile: QuickCompareProfile }> {
  let usage = { ...input.usage, lastOverrideReason: input.usage.lastOverrideReason ?? null };
  const analyzed = await maybeAnalyzeCustomerFacts({
    organizationId: input.organizationId,
    profile: input.profile,
    usage,
    customerText: input.customerText,
  });
  usage = analyzed.usage;
  const summarized = await maybeSummarizeConversation({
    sessionId: input.sessionId,
    organizationId: input.organizationId,
    profile: analyzed.profile,
    usage,
  });
  usage = summarized.usage;
  const profile = summarized.profile;
  const historyRows = await prisma.quickCompareMessage.findMany({
    where: { sessionId: input.sessionId, role: { in: ["customer", "saarathi"] } },
    orderBy: { createdAt: "asc" },
    select: { role: true, body: true },
  });
  const history = historyRows.slice(0, -1).slice(-12).map((row) => ({
    role: row.role === "customer" ? ("user" as const) : ("assistant" as const),
    content: row.body,
  }));
  let governedNote = "";
  if (/which bank|which lender|fund me|financial institution|पात्र|eligib/i.test(input.customerText)) {
    try {
      const publishedJourneys = await loadPublishedJourneyProductCodes(input.organizationId);
      const governed = await loadGovernedQuickCompareRecommendations({
        organizationId: input.organizationId,
        profile,
        publishedJourneyProductCodes: publishedJourneys,
      });
      governedNote = governed.cards.length
        ? ` Catalyst One published preliminary matches: ${JSON.stringify(governed.cards)}. These are not approvals.`
        : ` Catalyst One matching note: ${governed.clarification ?? "Published lender matching needs more confirmed details."}`;
    } catch {
      governedNote = " Catalyst One published lender matching is unavailable. Offer assisted review without inventing lenders.";
    }
  }
  const spendToday = await organizationSpendToday(input.organizationId);
  let replied = false;
  const budgetAvailable = liveSarthiAiAllowed({
    openaiCalls: usage.openaiCalls,
    maxCalls: QUICK_COMPARE_LIMITS.maxUniversalOpenAiCalls,
    spendToday,
    dailyBudget: dailyBudgetInr(),
  });
  if (budgetAvailable) {
    try {
      const llm = await completeQuickCompareTurn({
        purpose: "dialogue",
        history,
        prompt: `Language: ${input.language}. Confirmed context: ${JSON.stringify({
          language: input.language,
          employmentType: profile.employmentType,
          city: profile.city,
          product: profile.requestedLaunchProduct,
          undecided: profile.productUndecided ?? false,
          assistedReview: profile.assistedReview ?? false,
          customerName: profile.fullName,
          ageYears: profile.ageYears ?? null,
          mobileCaptured: Boolean(profile.mobile),
          mobileVerified: Boolean(profile.mobileVerified),
          emailCaptured: Boolean(profile.email),
          monthlyIncome: profile.monthlyIncome,
          annualTurnover: profile.annualTurnover ?? null,
          additionalFunding: profile.additionalFunding,
          hasExistingLoans: profile.hasExistingLoans ?? null,
          loans: profile.loans,
          onboardingStep: nextOnboardingStep(profile),
          businessNature: profile.businessNature ?? null,
          conversationSummary: profile.conversationSummary ?? null,
          consentContact: profile.consentContact ?? null,
        })}. Customer said: ${input.customerText}. Reply in the selected language as a professional loan specialist. Continue this same conversation with one useful next question or a direct answer. Address the customer only by the confirmed name. Do not invent rates, eligibility, lender names as offers, sanction amounts, processing times, or document requirements. Do not ask for information already confirmed. Do not reconfirm a fact that is already confirmed unless the customer corrected it. If asked a financial question, answer it directly before asking the next outstanding requirement. If asked which bank will fund the customer, use only published matching notes when present; otherwise explain that suitable lenders can be identified after the necessary eligibility information is understood.${governedNote} If contact permission was declined, continue general guidance without promising outreach. If a calculation is requested and figures are missing, ask for the missing figure. Never use internal or technical wording. Keep turnover and income separate. Annual turnover stays annual unless the customer says it is monthly.`,
      });
      usage = {
        ...usage,
        provider: llm.usage.provider,
        promptTokens: usage.promptTokens + llm.usage.promptTokens,
        completionTokens: usage.completionTokens + llm.usage.completionTokens,
        reasoningTokens: (usage.reasoningTokens ?? 0) + (llm.usage.reasoningTokens ?? 0),
        dialoguePromptTokens: (usage.dialoguePromptTokens ?? 0) + llm.usage.promptTokens,
        dialogueCompletionTokens: (usage.dialogueCompletionTokens ?? 0) + llm.usage.completionTokens,
        estimatedCostInr: usage.estimatedCostInr + llm.usage.estimatedCostInr,
        openaiCalls: usage.openaiCalls + (llm.usage.liveOpenAi ? 1 : 0),
        liveOpenAi: llm.usage.liveOpenAi,
      };
      if (llm.usage.liveOpenAi) {
        const publishedRates = await loadPublishedRates(input.organizationId);
        const authorised = publishedRates
          .map((row) => row.minRoiPercent)
          .filter((rate): rate is number => typeof rate === "number");
        const validated = validateCustomerSarathiFacingText(llm.text, authorised);
        if (!validated.ok) usage.lastOverrideReason = "response_validation";
        const facing = rewriteRepeatedConfirmedAsk(validated.facingText, profile);
        if (facing !== validated.facingText) usage.lastOverrideReason = "ask_once";
        await appendMessage(input.sessionId, "saarathi", facing);
        replied = true;
      }
    } catch {
      await appendMessage(input.sessionId, "system", outageCopy(input.language));
    }
  }
  if (!replied) {
    usage.lastOverrideReason = usage.lastOverrideReason ?? (budgetAvailable ? "live_openai_unavailable" : "budget_continuity");
    await appendMessage(
      input.sessionId,
      "saarathi",
      budgetAvailable
        ? universalFallbackReply({ language: input.language, profile, customerText: input.customerText })
        : budgetContinuityCopy(input.language, profile),
    );
  }
  return { usage, profile };
}

async function turnUniversal(input: {
  session: { id: string; organizationId: string; contactId: string | null; linkedOpportunityId: string | null };
  sessionToken: string;
  profile: QuickCompareProfile;
  usage: QuickCompareUsage;
  text: string;
  language?: string;
}) {
  let profile = { ...input.profile, loans: [...input.profile.loans], cards: [...input.profile.cards] };
  let usage = { ...input.usage, lastOverrideReason: null as string | null };
  const turnStarted = Date.now();
  let language = normalizeSarthiLanguage(profile.language);
  const rawCustomer = input.text.trim();
  const customerText = sanitizeQuickComparePrompt(rawCustomer);
  if (customerText) await appendMessage(input.session.id, "customer", customerText);
  try {
  const messageCount = await prisma.quickCompareMessage.count({ where: { sessionId: input.session.id } });
  if (messageCount > QUICK_COMPARE_LIMITS.maxTurns * 2) {
    usage.lastOverrideReason = "legacy_turn_cap_continued";
  }

  const switched = detectSarthiLanguageSwitch(customerText) ?? mapLanguageChoice(customerText);
  const inferred = switched ? null : inferSarthiConversationLanguage(customerText);
  if (inferred) {
    profile.language = inferred;
    language = inferred;
  }
  if (switched) {
    profile.language = switched;
    profile.languageChosen = true;
    language = switched;
    usage.lastOverrideReason = "language_switch";
    await appendMessage(input.session.id, "saarathi", languageSwitchedCopy(switched));
    if (!onboardingComplete(profile)) {
      profile.nextStep = nextOnboardingStep(profile);
      await appendMessage(input.session.id, "saarathi", onboardingPrompt(profile));
    }
  } else if (profile.pendingAmount && isAmountConfirmation(customerText) === "yes") {
    profile = applyConfirmedAmount(profile, profile.pendingAmount);
    profile = applySarthiDialogueFacts(profile, customerText);
    profile = await applyPublicationAssistance(input.session.organizationId, profile);
    usage.lastOverrideReason = "amount_confirmation";
    if (!onboardingComplete(profile)) {
      profile.nextStep = nextOnboardingStep(profile);
      await appendMessage(input.session.id, "saarathi", onboardingPrompt(profile));
    } else {
      const replied = await appendUniversalDialogueReply({
        sessionId: input.session.id,
        organizationId: input.session.organizationId,
        profile,
        usage,
        customerText: "The customer confirmed the pending amount. Continue with the next outstanding requirement. Do not confirm the same fact again.",
        language,
      });
      usage = replied.usage;
      profile = replied.profile;
    }
  } else if (profile.pendingAmount && isAmountConfirmation(customerText) === "no") {
    profile.pendingAmount = null;
    usage.lastOverrideReason = "amount_confirmation";
    await appendMessage(
      input.session.id,
      "saarathi",
      language === "hi"
        ? "कृपया सही राशि फिर से बताएँ।"
        : language === "hinglish"
          ? "Please sahi amount dobara batayein."
          : "Please share the correct amount.",
    );
  } else if (profile.pendingFact && isAmountConfirmation(customerText) === "yes") {
    profile = applyConfirmedFact(profile, profile.pendingFact);
    profile = applySarthiDialogueFacts(profile, customerText);
    profile = await applyPublicationAssistance(input.session.organizationId, profile);
    usage.lastOverrideReason = "fact_confirmation";
    if (!onboardingComplete(profile)) {
      profile.nextStep = nextOnboardingStep(profile);
      await appendMessage(input.session.id, "saarathi", onboardingPrompt(profile));
    } else {
      const replied = await appendUniversalDialogueReply({
        sessionId: input.session.id,
        organizationId: input.session.organizationId,
        profile,
        usage,
        customerText: "The customer confirmed the pending fact. Continue with the next outstanding requirement. Do not confirm the same fact again.",
        language,
      });
      usage = replied.usage;
      profile = replied.profile;
    }
  } else if (profile.pendingFact && isAmountConfirmation(customerText) === "no") {
    profile.pendingFact = null;
    usage.lastOverrideReason = "fact_confirmation";
    await appendMessage(
      input.session.id,
      "saarathi",
      language === "hi"
        ? "कृपया सही जानकारी फिर से बताएँ।"
        : language === "hinglish"
          ? "Please sahi information dobara batayein."
          : "Please share the correct information.",
    );
  } else if (!onboardingComplete(profile) || nextOnboardingStep(profile) === "mobileOtp") {
    const lastAssistant = await prisma.quickCompareMessage.findFirst({
      where: { sessionId: input.session.id, role: "saarathi" },
      orderBy: { createdAt: "desc" },
      select: { body: true },
    });
    const pending = findUnconfirmedAmount(customerText, { lastAssistant: lastAssistant?.body ?? null, profile });
    if (pending && profile.additionalFunding == null && pending.field === "additionalFunding") {
      profile = applyVolunteeredOnboardingFacts(profile, customerText);
      profile = await applyPublicationAssistance(input.session.organizationId, profile);
      profile.additionalFunding = null;
      profile.pendingAmount = pending;
      usage.lastOverrideReason = "amount_confirmation";
      await appendMessage(input.session.id, "saarathi", amountConfirmPrompt(pending, sarthiLanguage(profile.language)));
    } else if (nextOnboardingStep(profile) === "mobileOtp") {
      const verified = verifyCompassCustomerOtp({ mobile: profile.mobile ?? "", otp: customerText.replace(/\D/g, "") });
      if (!verified.verified) {
        usage.lastOverrideReason = "otp_validation";
        await appendMessage(
          input.session.id,
          "saarathi",
          `${otpRejectedCopy(sarthiLanguage(profile.language))} ${onboardingPrompt({ ...profile, nextStep: "mobileOtp" })}`,
        );
      } else {
        profile.mobileVerified = true;
        profile.mobileVerificationKind = verified.verificationKind ?? (compassOtpMode() === "staging_test" ? "simulated" : "provider");
        profile.nextStep = nextOnboardingStep(profile);
        usage.lastOverrideReason = "otp_verified";
        await appendMessage(input.session.id, "saarathi", onboardingPrompt(profile));
      }
    } else if (isSarthiFinancialQuestion(customerText) && nextOnboardingStep(profile) !== "mobileOtp") {
      profile = applyVolunteeredOnboardingFacts(profile, customerText);
      profile = applySarthiDialogueFacts(profile, customerText, lastAssistant?.body ?? null);
      profile = await applyPublicationAssistance(input.session.organizationId, profile);
      const analyzed = await maybeAnalyzeCustomerFacts({
        organizationId: input.session.organizationId,
        profile,
        usage,
        customerText,
      });
      profile = analyzed.profile;
      usage = analyzed.usage;
      usage.lastOverrideReason = "onboarding_question_answered";
      const replied = await appendUniversalDialogueReply({
        sessionId: input.session.id,
        organizationId: input.session.organizationId,
        profile,
        usage,
        customerText,
        language,
      });
      usage = replied.usage;
      profile = replied.profile;
      profile.nextStep = nextOnboardingStep(profile);
      if (!onboardingComplete(profile)) {
        await appendMessage(input.session.id, "saarathi", onboardingPrompt(profile));
      }
    } else {
      const answered = applyOnboardingAnswer(profile, customerText);
      profile = await applyPublicationAssistance(input.session.organizationId, answered.profile);
      const analyzed = await maybeAnalyzeCustomerFacts({
        organizationId: input.session.organizationId,
        profile,
        usage,
        customerText,
      });
      profile = analyzed.profile;
      usage = analyzed.usage;
      usage.lastOverrideReason = usage.lastOverrideReason ?? "structured_onboarding";
      if (answered.error) {
        await appendMessage(input.session.id, "saarathi", answered.error);
      } else {
        if (answered.requestOtp && profile.mobile) {
          try {
            requestCompassCustomerOtp(profile.mobile);
          } catch (error) {
            const cooldown =
              error instanceof CompassJourneyError && error.code === "OTP_RESEND_COOLDOWN";
            if (!cooldown) {
              await appendMessage(input.session.id, "system", outageCopy(sarthiLanguage(profile.language)));
            }
          }
        }
        profile.nextStep = nextOnboardingStep(profile);
        if (onboardingComplete(profile)) {
          if (profile.consentContact === false) {
            await appendMessage(
              input.session.id,
              "saarathi",
              language === "hi"
                ? "ठीक है। संपर्क अनुमति नहीं दी गई है। मैं सामान्य लोन मार्गदर्शन जारी रख सकता हूँ। आवेदन के लिए अलग अनुमति आवश्यक हो सकती है। विपणन सहमति अलग है।"
                : language === "hinglish"
                  ? "Theek hai. Contact permission nahi di gayi hai. Main general loan guidance continue kar sakta hoon. Application ke liye alag permission zaroori ho sakti hai. Marketing consent alag hai."
                  : "Understood. Contact permission is declined, so I will not arrange outreach. I can still continue with general loan guidance. An application may ask for its own permission. Marketing consent remains separate.",
            );
          }
          if (profile.assistedReview) {
            await appendMessage(input.session.id, "saarathi", assistedReviewCopy(sarthiLanguage(profile.language)));
          }
          const replied = await appendUniversalDialogueReply({
            sessionId: input.session.id,
            organizationId: input.session.organizationId,
            profile,
            usage,
            customerText,
            language,
          });
          usage = replied.usage;
          profile = replied.profile;
        } else {
          await appendMessage(input.session.id, "saarathi", onboardingPrompt(profile));
        }
      }
    }
  } else {
    const lastAssistant = await prisma.quickCompareMessage.findFirst({
      where: { sessionId: input.session.id, role: "saarathi" },
      orderBy: { createdAt: "desc" },
      select: { body: true },
    });
    const turnContext = { lastAssistant: lastAssistant?.body ?? null, profile };
    const gate = evaluateUniversalSarathiGate(customerText, turnContext);
    if (gate.action === "refuse") {
      usage.lastOverrideReason = "domain_boundary";
      await appendMessage(input.session.id, "saarathi", gate.facingText ?? "");
    } else {
      const pending = findUnconfirmedAmount(customerText, turnContext);
      if (pending) {
        const previousIncome = profile.monthlyIncome;
        const previousTurnover = profile.annualTurnover ?? null;
        const previousFunding = profile.additionalFunding;
        const previousLoans = profile.loans;
        profile = applySarthiDialogueFacts(profile, customerText, turnContext.lastAssistant);
        if (pending.field === "monthlyIncome") profile.monthlyIncome = previousIncome;
        if (pending.field === "annualTurnover") profile.annualTurnover = previousTurnover;
        if (pending.field === "additionalFunding") profile.additionalFunding = previousFunding;
        if (pending.field === "monthlyEmi" || pending.field === "outstanding") profile.loans = previousLoans;
        profile.pendingAmount = pending;
        usage.lastOverrideReason = "amount_confirmation";
        await appendMessage(input.session.id, "saarathi", amountConfirmPrompt(pending, language));
      } else {
        profile = applySarthiDialogueFacts(profile, customerText, turnContext.lastAssistant);
        profile = await applyPublicationAssistance(input.session.organizationId, profile);
        const replied = await appendUniversalDialogueReply({
          sessionId: input.session.id,
          organizationId: input.session.organizationId,
          profile,
          usage,
          customerText,
          language,
        });
        usage = replied.usage;
        profile = replied.profile;
      }
    }
  }

  let contactId = input.session.contactId;
  if (profile.fullName && profile.mobile) {
    contactId = await reconcileContact(input.session.organizationId, profile);
  }
  profile.nextStep = onboardingComplete(profile) ? "dialogue" : nextOnboardingStep(profile);
  usage.lastTurnLatencyMs = Date.now() - turnStarted;

  await prisma.quickCompareSession.update({
    where: { id: input.session.id },
    data: {
      contactId,
      status: contactId ? "soft_lead" : "anonymous",
      objective: profile.objective,
      employmentType: profile.employmentType,
      profileJson: profile as unknown as Prisma.InputJsonValue,
      usageJson: usage as unknown as Prisma.InputJsonValue,
      lastInteractionAt: new Date(),
      conversationStatus: "active",
    },
  });
  return toDto(input.session.id, input.sessionToken);
  } catch {
    usage.lastOverrideReason = "recoverable_turn_error";
    await appendMessage(input.session.id, "saarathi", continuityRecoveryCopy(language));
    await prisma.quickCompareSession.update({
      where: { id: input.session.id },
      data: {
        profileJson: profile as unknown as Prisma.InputJsonValue,
        usageJson: usage as unknown as Prisma.InputJsonValue,
        lastInteractionAt: new Date(),
        conversationStatus: "active",
      },
    });
    return toDto(input.session.id, input.sessionToken);
  }
}

export const quickCompareService = {
  async start(input: {
    attribution?: Record<string, string | undefined>;
    entry?: string;
    language?: string;
    referralRef?: string;
  }) {
    const organizationId = await resolveCompassGatewayOrganizationId();
    const sessionToken = randomBytes(24).toString("hex");
    const universal = input.entry === "universal";
    const language = normalizeSarthiLanguage(input.language);
    const profile = universal ? welcomeUniversalProfile(language) : welcomeProfile();
    const referralRef = sanitizeReferralRef(input.referralRef ?? input.attribution?.referralRef ?? input.attribution?.ref);
    const resolvedReferral = referralRef ? await resolveCompassReferralRef(organizationId, referralRef) : null;
    const session = await prisma.quickCompareSession.create({
      data: {
        organizationId,
        publicTokenHash: hashToken(sessionToken),
        profileJson: profile as unknown as Prisma.InputJsonValue,
        attributionJson: {
          ...(typeof input.attribution?.source === "string" && input.attribution.source.trim()
            ? { source: input.attribution.source.trim().slice(0, 80) }
            : { source: universal ? "compass-sarthi" : "compass-quick-compare" }),
          ...toQuickCompareAttributionJson(sanitizeDigitalAttribution(input.attribution ?? {})),
          ...(referralRef ? compassReferralSnapshotFields(referralRef, resolvedReferral) : {}),
        } as Prisma.InputJsonValue,
        usageJson: emptyQuickCompareUsage() as unknown as Prisma.InputJsonValue,
      },
    });
    if (universal) {
      await appendMessage(session.id, "saarathi", universalOpening(language));
    } else {
      await appendMessage(
        session.id,
        "saarathi",
        "Welcome to Loan Fitness Check. I am Sarthi, your loan specialist. I will ask one question at a time and will not invent missing figures.",
      );
      await appendMessage(session.id, "saarathi", promptForStep(profile));
    }
    return toDto(session.id, sessionToken);
  },

  async resume(sessionToken: string, attribution?: Record<string, unknown>) {
    const session = await findSessionByToken(sessionToken);
    const incoming = sanitizeDigitalAttribution(attribution ?? {});
    if (Object.keys(incoming).length) {
      const current =
        session.attributionJson && typeof session.attributionJson === "object" && !Array.isArray(session.attributionJson)
          ? (session.attributionJson as Record<string, unknown>)
          : {};
      const merged = mergeFirstTouchAttribution({
        current: {
          utmSource: current.utm_source ?? current.utmSource,
          utmMedium: current.utm_medium ?? current.utmMedium,
          utmCampaign: current.utm_campaign ?? current.utmCampaign,
          utmContent: current.utm_content ?? current.utmContent,
          utmTerm: current.utm_term ?? current.utmTerm,
          gclid: current.gclid,
          fbclid: current.fbclid,
          landingPath: current.landing_path ?? current.landingPath,
          entryPath: current.entry_path ?? current.entryPath,
          subsequentAttribution: current.subsequentAttribution,
        },
        incoming,
      });
      if (merged.wroteFirstTouch || merged.wroteSubsequent) {
        try {
          await prisma.quickCompareSession.update({
            where: { id: session.id },
            data: {
              attributionJson: {
                ...current,
                ...toQuickCompareAttributionJson(sanitizeDigitalAttribution(merged.snapshot)),
                ...(Array.isArray(merged.snapshot.subsequentAttribution)
                  ? { subsequentAttribution: merged.snapshot.subsequentAttribution }
                  : {}),
              } as Prisma.InputJsonValue,
            },
          });
        } catch {
          /* Attribution persistence must not block Quick Compare resume. */
        }
      }
    }
    const incomingRef = sanitizeReferralRef(
      attribution && typeof attribution === "object" ? (attribution as Record<string, unknown>).referralRef : null,
    );
    if (incomingRef) {
      const current =
        session.attributionJson && typeof session.attributionJson === "object" && !Array.isArray(session.attributionJson)
          ? (session.attributionJson as Record<string, unknown>)
          : {};
      if (typeof current.referralRef !== "string") {
        try {
          const resolved = await resolveCompassReferralRef(session.organizationId, incomingRef);
          await prisma.quickCompareSession.update({
            where: { id: session.id },
            data: {
              attributionJson: {
                ...current,
                ...compassReferralSnapshotFields(incomingRef, resolved),
              } as Prisma.InputJsonValue,
            },
          });
        } catch {
          /* Referral persistence must not block Quick Compare resume. */
        }
      }
    }
    return toDto(session.id, sessionToken);
  },

  async turn(input: {
    sessionToken: string;
    field?: string;
    value?: string;
    text?: string;
    consentContact?: boolean;
    consentPromo?: boolean;
    language?: string;
  }) {
    const session = await findSessionByToken(input.sessionToken);
    if (session.conversationStatus === "human") {
      if (input.text?.trim()) await appendMessage(session.id, "customer", input.text.trim());
      await prisma.quickCompareSession.update({
        where: { id: session.id },
        data: { lastInteractionAt: new Date() },
      });
      return toDto(session.id, input.sessionToken);
    }

    let profile = asProfile(session.profileJson);
    let usage = asUsage(session.usageJson);
    if (profile.entryMode === "universal") {
      return turnUniversal({
        session,
        sessionToken: input.sessionToken,
        profile,
        usage,
        text: input.text ?? input.value ?? "",
        language: input.language,
      });
    }
    const rawCustomer = (input.value ?? input.text ?? "").trim();
    const customerText = sanitizeQuickComparePrompt(
      input.field ? displayStructuredAnswer(input.field, rawCustomer) : rawCustomer,
    );
    if (customerText) await appendMessage(session.id, "customer", customerText);
    const messageCount = await prisma.quickCompareMessage.count({ where: { sessionId: session.id } });
    if (messageCount > QUICK_COMPARE_LIMITS.maxTurns * 2) {
      usage.lastOverrideReason = "legacy_turn_cap_continued";
    }

    let skipStructuredFollowOn = false;
    if (input.text && !input.field) {
      const gate = evaluateCustomerSarathiDomainGate((input.text ?? "").trim());
      if (gate.action === "refuse") {
        await appendMessage(session.id, "saarathi", gate.facingText ?? "");
        skipStructuredFollowOn = true;
      } else {
        profile = applyExtractedFacts(profile, extractNaturalFacts(customerText));
        if (gate.facingText) {
          await appendMessage(session.id, "saarathi", gate.facingText);
        } else {
          const spendToday = await organizationSpendToday(session.organizationId);
          if (
            usage.openaiCalls < 8 &&
            usage.promptTokens + usage.completionTokens < QUICK_COMPARE_LIMITS.maxSessionTokens &&
            spendToday < dailyBudgetInr()
          ) {
            try {
              const llm = await completeQuickCompareTurn({
                purpose: "dialogue",
                prompt: `Known profile: ${JSON.stringify({
                  objective: profile.objective,
                  employmentType: profile.employmentType,
                  monthlyIncome: profile.monthlyIncome,
                  nextStep: profile.nextStep,
                })}. Customer said: ${customerText}. Reply briefly and do not ask for information already known.`,
              });
              usage = {
                ...usage,
                provider: llm.usage.provider,
                promptTokens: usage.promptTokens + llm.usage.promptTokens,
                completionTokens: usage.completionTokens + llm.usage.completionTokens,
                reasoningTokens: (usage.reasoningTokens ?? 0) + (llm.usage.reasoningTokens ?? 0),
                dialoguePromptTokens: (usage.dialoguePromptTokens ?? 0) + llm.usage.promptTokens,
                dialogueCompletionTokens: (usage.dialogueCompletionTokens ?? 0) + llm.usage.completionTokens,
                estimatedCostInr: usage.estimatedCostInr + llm.usage.estimatedCostInr,
                openaiCalls: usage.openaiCalls + (llm.usage.liveOpenAi ? 1 : 0),
                liveOpenAi: llm.usage.liveOpenAi,
              };
              const publishedRates = await loadPublishedRates(session.organizationId);
              const authorised = publishedRates
                .map((row) => row.minRoiPercent)
                .filter((rate): rate is number => typeof rate === "number");
              const validated = validateCustomerSarathiFacingText(llm.text, authorised);
              await appendMessage(session.id, "saarathi", rewriteRepeatedConfirmedAsk(validated.facingText, profile));
            } catch {
              await appendMessage(
                session.id,
                "system",
                "Sarthi could not complete a live language turn. Please continue with the structured question, or ask for a banker.",
              );
            }
          }
        }
      }
    } else if (input.field) {
      if (input.field === "consentContact") {
        await prisma.quickCompareSession.update({
          where: { id: session.id },
          data: { consentContact: input.consentContact === true },
        });
      }
      if (input.field === "consentPromo") {
        await prisma.quickCompareSession.update({
          where: { id: session.id },
          data: { consentPromo: input.consentPromo === true },
        });
      }
      const applied = applyStructuredAnswer(profile, input.field, input.value ?? "");
      if (applied.error) {
        await appendMessage(session.id, "saarathi", applied.error);
        return toDto(session.id, input.sessionToken);
      }
      profile = applied.profile;
    }

    let contactId = session.contactId;
    if (profile.fullName && profile.mobile) {
      contactId = await reconcileContact(session.organizationId, profile);
      if (contactId && contactId !== session.contactId) {
        auditQuickCompare("quick_compare_soft_lead", contactId);
      }
    }

    let report = (session.reportJson as QuickCompareReport | null) ?? null;
    if (skipStructuredFollowOn) {
      // Prohibited free-text turns stop at the exact refusal.
    } else if (profile.nextStep === "report" && !report) {
      const published = await loadPublishedRates(session.organizationId);
      const publishedJourneys = await loadPublishedJourneyProductCodes(session.organizationId);
      report = buildQuickCompareReport(profile, published, publishedJourneys);
      try {
        const governed = await loadGovernedQuickCompareRecommendations({
          organizationId: session.organizationId,
          profile,
          publishedJourneyProductCodes: publishedJourneys,
        });
        report = {
          ...report,
          lenderRecommendations: governed.cards,
          recommendationClarification: governed.clarification,
        };
      } catch {
        report = {
          ...report,
          lenderRecommendations: [],
          recommendationClarification:
            "Published lender programme matching is unavailable. A Rupee Catalyst banker can assist.",
        };
      }
      try {
        const spendToday = await organizationSpendToday(session.organizationId);
        if (spendToday >= dailyBudgetInr()) throw new Error("SPEND_LIMIT");
        const llm = await completeQuickCompareTurn({
          purpose: "analysis",
          prompt: `Write a short indicative summary. Do not invent numbers. Report JSON: ${JSON.stringify(report)}`,
        });
        usage = {
          ...usage,
          provider: llm.usage.provider,
          promptTokens: usage.promptTokens + llm.usage.promptTokens,
          completionTokens: usage.completionTokens + llm.usage.completionTokens,
          reasoningTokens: (usage.reasoningTokens ?? 0) + (llm.usage.reasoningTokens ?? 0),
          analysisPromptTokens: (usage.analysisPromptTokens ?? 0) + llm.usage.promptTokens,
          analysisCompletionTokens: (usage.analysisCompletionTokens ?? 0) + llm.usage.completionTokens,
          estimatedCostInr: usage.estimatedCostInr + llm.usage.estimatedCostInr,
          openaiCalls: usage.openaiCalls + (llm.usage.liveOpenAi ? 1 : 0),
          liveOpenAi: llm.usage.liveOpenAi,
        };
        const authorised = published
          .map((row) => row.minRoiPercent)
          .filter((rate): rate is number => typeof rate === "number");
        const validated = validateCustomerSarathiFacingText(llm.text, authorised);
        await appendMessage(session.id, "saarathi", validated.facingText);
      } catch {
        await appendMessage(session.id, "system", "Live analysis was unavailable. The structured report remains available.");
      }
      await appendMessage(session.id, "saarathi", promptForStep(profile));
    } else if (profile.nextStep !== "report") {
      await appendMessage(session.id, "saarathi", promptForStep(profile));
    }

    await prisma.quickCompareSession.update({
      where: { id: session.id },
      data: {
        contactId,
        status: contactId ? "soft_lead" : "anonymous",
        objective: profile.objective,
        employmentType: profile.employmentType,
        profileJson: profile as unknown as Prisma.InputJsonValue,
        reportJson: report as unknown as Prisma.InputJsonValue,
        usageJson: usage as unknown as Prisma.InputJsonValue,
        lastInteractionAt: new Date(),
        conversationStatus: profile.nextStep === "report" ? "assessed" : "active",
      },
    });
    return toDto(session.id, input.sessionToken);
  },

  async requestAssist(input: { sessionToken: string; mode: "live" | "callback" | "message"; message?: string }) {
    const session = await findSessionByToken(input.sessionToken);
    if (!session.contactId) throw new Error("IDENTITY_REQUIRED");
    const available = bankerAvailable(session.organizationId);
    if (input.mode === "live" && !available) {
      await prisma.quickCompareSession.update({
        where: { id: session.id },
        data: { assistanceStatus: "unavailable", lastInteractionAt: new Date() },
      });
      await appendMessage(
        session.id,
        "system",
        "No investment banker is available to join live right now. You can continue with Sarthi, request a callback, or leave a message.",
      );
      return toDto(session.id, input.sessionToken);
    }

    const autoRuleId = `quick-compare-assist:${session.id}`;
    const durableExisting = await prisma.enterpriseEngineTask.findFirst({
      where: { organizationId: session.organizationId, autoRuleId, entityId: session.contactId },
    });
    const existing = listEteTasks().find((row) => row.autoRuleId === autoRuleId && row.status !== "cancelled");
    if (!existing && !durableExisting) {
      const task = registerEteTask({
        taskType: ETE_TASK_TYPES.INDEPENDENT,
        category: "workflow",
        assigneeRef: "unassigned",
        createdBy: "compass-quick-compare",
        contactId: session.contactId,
        entityKind: "Customer",
        entityId: session.contactId,
        workType: "Customer Call",
        predefinedDescription: "Call Customer",
        title: "COMPASS Quick Compare assistance",
        description: "Customer requested human assistance from Quick Compare.",
        priority: "high",
        autoRuleId,
        systemGenerated: true,
      });
      const { persistEnterpriseTasks } = await import("@server/services/enterprise-task-engine/ete-durable.store");
      await persistEnterpriseTasks({
        organizationId: session.organizationId,
        tasks: [task],
        businessEvent: "quick_compare_assist",
      });
    }
    if (input.message?.trim()) await appendMessage(session.id, "customer", input.message.trim());
    await prisma.quickCompareSession.update({
      where: { id: session.id },
      data: {
        assistanceStatus: input.mode === "live" ? "requested" : input.mode,
        lastInteractionAt: new Date(),
      },
    });
    await appendMessage(
      session.id,
      "system",
      input.mode === "live"
        ? "A live assistance request is waiting for an authorised banker to accept."
        : "Your request has been saved against this soft lead.",
    );
    auditQuickCompare("quick_compare_assist", session.id);
    return toDto(session.id, input.sessionToken);
  },

  async requestResumeOtp(mobile: string) {
    const requested = requestCompassCustomerOtp(mobile);
    return { sent: requested.sent === true };
  },

  async resumeByMobile(input: { mobile: string; otp: string }) {
    const verified = verifyCompassCustomerOtp({ mobile: input.mobile, otp: input.otp });
    if (!verified.verified) throw new Error("OTP_REJECTED");
    const organizationId = await resolveCompassGatewayOrganizationId();
    const contact = await ecmContactRepository.findIdentityByMobile(
      organizationId,
      normalizeEcmMobile(input.mobile),
    );
    if (!contact) throw new Error("CONTACT_NOT_FOUND");
    const session = await prisma.quickCompareSession.findFirst({
      where: { organizationId, contactId: contact.id },
      orderBy: { lastInteractionAt: "desc" },
    });
    if (!session) throw new Error("SESSION_NOT_FOUND");
    const sessionToken = randomBytes(24).toString("hex");
    await prisma.quickCompareSession.update({
      where: { id: session.id },
      data: { publicTokenHash: hashToken(sessionToken), lastInteractionAt: new Date() },
    });
    return toDto(session.id, sessionToken);
  },

  async listLeads(organizationId: string) {
    return prisma.quickCompareSession.findMany({
      where: { organizationId, contactId: { not: null } },
      include: {
        contact: { select: { id: true, name: true, mobilePrimary: true, personalEmail: true } },
        messages: { orderBy: { createdAt: "asc" }, take: 50 },
      },
      orderBy: { lastInteractionAt: "desc" },
      take: 100,
    });
  },

  setBankerAvailable(organizationId: string, available: boolean) {
    bankerAvailability.set(organizationId, available ? Date.now() + 30 * 60 * 1000 : 0);
  },

  async claim(sessionId: string, userId: string, organizationId: string) {
    const current = await prisma.quickCompareSession.findFirst({
      where: { id: sessionId, organizationId },
    });
    if (current?.claimedByUserId === userId) {
      return prisma.quickCompareSession.findUniqueOrThrow({
        where: { id: sessionId },
        include: { messages: { orderBy: { createdAt: "asc" } }, contact: true },
      });
    }
    const updated = await prisma.quickCompareSession.updateMany({
      where: {
        id: sessionId,
        organizationId,
        OR: [{ claimedByUserId: null }, { claimedByUserId: userId }],
      },
      data: {
        claimedByUserId: userId,
        conversationStatus: "human",
        assistanceStatus: "claimed",
        lastInteractionAt: new Date(),
      },
    });
    if (updated.count !== 1) throw new Error("ALREADY_CLAIMED");
    await appendMessage(sessionId, "system", "An investment banker has joined this conversation. Sarthi is paused.");
    auditQuickCompare("quick_compare_claim", sessionId, userId);
    return prisma.quickCompareSession.findUniqueOrThrow({
      where: { id: sessionId },
      include: { messages: { orderBy: { createdAt: "asc" } }, contact: true },
    });
  },

  async bankerMessage(sessionId: string, userId: string, organizationId: string, body: string) {
    const session = await prisma.quickCompareSession.findFirst({
      where: { id: sessionId, organizationId, claimedByUserId: userId },
    });
    if (!session) throw new Error("NOT_CLAIMED");
    await appendMessage(sessionId, "banker", body.trim());
    await prisma.quickCompareSession.update({
      where: { id: sessionId },
      data: { lastInteractionAt: new Date() },
    });
  },

  async releaseToSaarathi(sessionId: string, userId: string, organizationId: string) {
    const session = await prisma.quickCompareSession.findFirst({
      where: { id: sessionId, organizationId, claimedByUserId: userId },
    });
    if (!session) throw new Error("NOT_CLAIMED");
    await prisma.quickCompareSession.update({
      where: { id: sessionId },
      data: {
        claimedByUserId: null,
        conversationStatus: "active",
        assistanceStatus: "returned",
        lastInteractionAt: new Date(),
      },
    });
    await appendMessage(sessionId, "system", "The banker has returned this conversation to Sarthi.");
  },

  async recordHandoff(sessionToken: string, productCode: string) {
    const href = SARTHI_HANDOFF_HREFS[productCode] ?? QUICK_COMPARE_PRODUCT_HREFS[productCode as keyof typeof QUICK_COMPARE_PRODUCT_HREFS];
    const label = SARTHI_HANDOFF_LABELS[productCode] ?? QUICK_COMPARE_PRODUCT_LABELS[productCode as keyof typeof QUICK_COMPARE_PRODUCT_LABELS];
    if (!href || !label) throw new Error("PRODUCT_OUT_OF_SCOPE");
    const session = await findSessionByToken(sessionToken);
    const definition = getCompassProductDefinition(productCode as CompassProductCode);
    if ((await journeyPublicationState(session.organizationId, definition.enterpriseProductCode)) !== "effective") {
      throw new Error("PRODUCT_JOURNEY_UNAVAILABLE");
    }
    const profile = asProfile(session.profileJson);
    await appendMessage(
      session.id,
      "system",
      `Customer selected ${label} and continued into the existing ${href} journey.`,
    );
    await prisma.quickCompareSession.update({
      where: { id: session.id },
      data: {
        lastInteractionAt: new Date(),
        profileJson: {
          ...profile,
          requestedLaunchProduct: definition.enterpriseProductCode,
        } as unknown as Prisma.InputJsonValue,
      },
    });
    auditQuickCompare("quick_compare_handoff", session.id);
    return {
      href,
      productCode,
      label,
      confirmed: {
        fullName: profile.fullName,
        employmentType: profile.employmentType,
        monthlyIncome: profile.monthlyIncome,
        additionalFunding: profile.additionalFunding,
        monthlyEmi: profile.loans[0]?.monthlyEmi ?? null,
        outstanding: profile.loans[0]?.outstanding ?? null,
        ageYears: profile.ageYears ?? null,
        requestedTenureMonths: profile.requestedTenureMonths ?? null,
        mobile: profile.mobile,
        email: profile.email,
        city: profile.city,
        cityId: profile.cityId,
        mobileVerified: Boolean(profile.mobileVerified),
      },
    };
  },

  async redactSession(sessionId: string, organizationId: string) {
    const session = await prisma.quickCompareSession.findFirst({
      where: { id: sessionId, organizationId },
    });
    if (!session) throw new Error("SESSION_NOT_FOUND");
    const profile = asProfile(session.profileJson);
    await prisma.quickCompareMessage.deleteMany({ where: { sessionId } });
    await prisma.quickCompareSession.update({
      where: { id: sessionId },
      data: {
        profileJson: {
          ...emptyQuickCompareProfile(),
          objective: profile.objective,
          nextStep: "objective",
        } as unknown as Prisma.InputJsonValue,
        reportJson: Prisma.JsonNull,
        status: "redacted",
        conversationStatus: "closed",
        lastInteractionAt: new Date(),
      },
    });
    await appendMessage(sessionId, "system", "Conversation content was redacted under retention control.");
    auditQuickCompare("quick_compare_redact", sessionId);
  },
};
