/**
 * Analyse authorised uploaded documents and compose an evidence-backed proposal.
 * Reuses CHANAKYA gather-context, document intelligence, proposal compose,
 * and the existing Chanakya conversation model port.
 * Live OpenAI is invoked only when a Chanakya/OpenAI credential is present.
 */

import "server-only";

import { gatherChanakyaCreditProposalContext } from "@/lib/chanakya-credit-proposal/gather-context";
import { composeChanakyaCreditProposalDraft } from "@/lib/chanakya-credit-proposal/compose-proposal";
import { generateChanakyaConversationDetailed } from "@/lib/chanakya-conversation-intelligence/model-port";
import { redactFacingIntelligenceText } from "@/lib/chanakya-conversation-intelligence/facing-redact";
import type {
  ChanakyaCreditProposalDraft,
  ChanakyaCreditProposalInternalIntelligence,
} from "@/types/chanakya-credit-proposal";
import type {
  CreditProposalAiTrace,
  CreditProposalAnalysisMode,
  CreditProposalSourceDocumentRef,
} from "@/types/credit-proposal-workspace";
import { isLiveOpenAiCredentialPresent } from "./isolation";
import {
  buildInternalCreditAssessment,
  openAiProposalLooksSafe,
  refineLenderFacingProposal,
} from "./refine-lender-proposal";
import {
  assertOpenAiPayloadHasNoContactPii,
  sanitizeAndRedactForOpenAi,
} from "./untrusted-text";

export type CreditProposalAnalysisResult = {
  draft: ChanakyaCreditProposalDraft;
  intelligence: ChanakyaCreditProposalInternalIntelligence;
  sourceDocuments: CreditProposalSourceDocumentRef[];
  analysisMode: CreditProposalAnalysisMode;
  liveAiCertified: boolean;
  recommendationSummary: string | null;
  aiTrace: CreditProposalAiTrace | null;
};

const CHANAKYA_PROPOSAL_ANALYSIS_SYSTEM_PROMPT = [
  "You are CHANAKYA, preparing a lender-facing credit proposal for an Indian lending institution.",
  "Rewrite only the supplied lender proposal.",
  "Use exclusively facts already present in the supplied proposal and fact list.",
  "Do not add sections that are absent from the supplied proposal.",
  "Do not mention missing information, unavailable parameters, or empty sections.",
  "Do not include raw excerpts, document identifiers, JSON, extraction metadata, or internal system names.",
  "Do not invent figures, income stability, eligibility, financial ratios, lender policy, or credit strengths.",
  "Keep verified figures in Indian financial formatting.",
  "Retain exactly one lender verification disclaimer.",
  "Never include customer mobile numbers, email addresses, or telephone numbers.",
  "Return markdown only. This is advisory and not a credit decision.",
].join(" ");

function sourceDocumentsFromPack(
  reads: ChanakyaCreditProposalInternalIntelligence["documentReading"],
  excerpts: Map<string, string | null>,
): CreditProposalSourceDocumentRef[] {
  return (reads?.reads ?? []).map((read) => ({
    documentId: read.documentId,
    displayName: read.displayName,
    typeRef: read.typeRef,
    readingStatus: read.status,
    hasBinary: read.hasBinary,
    textCharCount: read.textCharCount,
    excerpt: excerpts.get(read.documentId) ?? null,
  }));
}

function financialFactBlock(
  facts: NonNullable<ChanakyaCreditProposalInternalIntelligence["documentReading"]>["extractedFactSummaries"],
): string {
  if (!facts?.length) return "";
  return facts
    .slice(0, 24)
    .map((fact) => {
      const period = fact.periodLabel ? ` · ${fact.periodLabel}` : "";
      return sanitizeAndRedactForOpenAi(
        `- ${fact.label}: ${fact.value}${period} · source ${fact.documentName}`,
        400,
      );
    })
    .join("\n");
}

function sectionsFromMarkdown(markdown: string, fallback: ChanakyaCreditProposalDraft["sections"]) {
  const chunks = markdown.split(/^##\s+/m).map((chunk) => chunk.trim()).filter(Boolean);
  if (chunks.length < 2) return fallback;
  return chunks.map((chunk, index) => {
    const [titleLine, ...rest] = chunk.split("\n");
    const title = (titleLine || `Section ${index + 1}`).trim();
    const prior = fallback.find((row) => row.title.toLowerCase() === title.toLowerCase());
    return {
      id: prior?.id ?? fallback[Math.min(index, fallback.length - 1)]?.id ?? "executive_summary",
      title,
      body: rest.join("\n").trim(),
      evidenceSources: prior?.evidenceSources ?? ["chanakya_inference"],
      included: true,
    };
  });
}

async function maybeRewriteLenderProposalWithOpenAi(input: {
  draft: ChanakyaCreditProposalDraft;
  factBlock: string;
  remainingTokenBudget: number | null;
}): Promise<{
  draft: ChanakyaCreditProposalDraft;
  usedLiveOpenAi: boolean;
  aiTrace: CreditProposalAiTrace | null;
}> {
  if (!isLiveOpenAiCredentialPresent()) {
    return { draft: input.draft, usedLiveOpenAi: false, aiTrace: null };
  }
  if (input.remainingTokenBudget != null && input.remainingTokenBudget <= 0) {
    return {
      draft: input.draft,
      usedLiveOpenAi: false,
      aiTrace: {
        purpose: "proposal_rewrite",
        model: null,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        failureClass: "token_budget_exceeded",
        latencyMs: 0,
        httpStatus: null,
      },
    };
  }

  const userPrompt = sanitizeAndRedactForOpenAi(
    [
      "Lender-facing proposal to rewrite:",
      input.draft.fullText,
      "",
      "Verified facts:",
      input.factBlock || "No additional extracted facts.",
    ].join("\n"),
    12000,
  );

  const payload = {
    systemPrompt: CHANAKYA_PROPOSAL_ANALYSIS_SYSTEM_PROMPT,
    userPrompt,
  };
  assertOpenAiPayloadHasNoContactPii(payload);

  try {
    const generated = await generateChanakyaConversationDetailed({
      systemPrompt: CHANAKYA_PROPOSAL_ANALYSIS_SYSTEM_PROMPT,
      userPrompt,
      history: [],
      maxTokens: 1800,
    });
    const aiTrace: CreditProposalAiTrace = {
      purpose: "proposal_rewrite",
      model: generated.model,
      promptTokens: generated.usage?.promptTokens ?? 0,
      completionTokens: generated.usage?.completionTokens ?? 0,
      totalTokens: generated.usage?.totalTokens ?? 0,
      failureClass: generated.failureClass,
      latencyMs: generated.latencyMs,
      httpStatus: generated.httpStatus,
    };
    const rewritten = generated.text
      ? sanitizeAndRedactForOpenAi(redactFacingIntelligenceText(generated.text), 12000)
      : "";
    if (!rewritten) return { draft: input.draft, usedLiveOpenAi: false, aiTrace };
    assertOpenAiPayloadHasNoContactPii(rewritten);
    const evidenceCorpus = `${input.draft.fullText}\n${input.factBlock}`;
    if (
      !openAiProposalLooksSafe({
        candidate: rewritten,
        evidenceCorpus,
        requiredFiguresFrom: input.draft.fullText,
      })
    ) {
      return { draft: input.draft, usedLiveOpenAi: true, aiTrace };
    }
    const allowedTitles = new Set(input.draft.sections.map((row) => row.title.toLowerCase()));
    const sections = sectionsFromMarkdown(rewritten, input.draft.sections).filter(
      (row) =>
        row.body.trim() &&
        !/information was not available/i.test(row.body) &&
        allowedTitles.has(row.title.toLowerCase()),
    );
    if (sections.length !== input.draft.sections.length) {
      return { draft: input.draft, usedLiveOpenAi: true, aiTrace };
    }
    return {
      usedLiveOpenAi: true,
      aiTrace,
      draft: {
        ...input.draft,
        sections: sections.length ? sections : input.draft.sections,
        fullText: sections.length
          ? sections.map((row) => `## ${row.title}\n\n${row.body}`).join("\n\n")
          : rewritten,
      },
    };
  } catch {
    return {
      draft: input.draft,
      usedLiveOpenAi: false,
      aiTrace: {
        purpose: "proposal_rewrite",
        model: null,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        failureClass: "network_error",
        latencyMs: 0,
        httpStatus: null,
      },
    };
  }
}

export async function analyzeOpportunityDocumentsForProposal(input: {
  opportunityId: string;
  rmNote?: string | null;
  lenderName?: string | null;
  stated?: {
    statedIncomeMonthly?: string;
    statedObligations?: string;
    statedTurnover?: string;
    statedBusinessVintage?: string;
    statedNatureOfBusiness?: string;
    statedConstitution?: string;
    statedPropertyType?: string;
    statedPropertyValue?: string;
    statedPropertyLocation?: string;
    notes?: string;
  };
  remainingTokenBudget?: number | null;
}): Promise<CreditProposalAnalysisResult> {
  const ctx = await gatherChanakyaCreditProposalContext({
    opportunityId: input.opportunityId,
    rmNote: input.rmNote,
    lenderName: input.lenderName,
    stated: input.stated,
  });
  const composed = composeChanakyaCreditProposalDraft(ctx);

  const excerptById = new Map<string, string | null>();
  for (const read of ctx.documentIntelligence.reads) {
    excerptById.set(
      read.documentId,
      read.textExcerpt ? sanitizeAndRedactForOpenAi(read.textExcerpt, 800) : null,
    );
  }

  const sourceDocuments = sourceDocumentsFromPack(ctx.intelligence.documentReading, excerptById);
  const enterpriseFactBlock = (ctx.enterpriseContext?.facts ?? [])
    .slice(0, 40)
    .map((fact) =>
      sanitizeAndRedactForOpenAi(
        `- ${fact.label}: ${fact.value} · ${fact.sourceClass} · ${fact.sourceLabel}`,
        400,
      ),
    )
    .join("\n");
  const factBlock = [financialFactBlock(ctx.intelligence.documentReading?.extractedFactSummaries ?? []), enterpriseFactBlock]
    .filter(Boolean)
    .join("\n");
  const refined = refineLenderFacingProposal({
    ctx,
    composed,
    sourceDocuments,
  });
  const internalAssessment = buildInternalCreditAssessment({ ctx, sourceDocuments });

  const openai = await maybeRewriteLenderProposalWithOpenAi({
    draft: refined,
    factBlock,
    remainingTokenBudget: input.remainingTokenBudget ?? null,
  });
  const analysisMode: CreditProposalAnalysisMode = openai.usedLiveOpenAi
    ? "live_openai"
    : isLiveOpenAiCredentialPresent()
      ? "openai_unavailable"
      : "isolated_document_read";

  const recommendationSummary =
    typeof ctx.productLenderIntelligence?.summary === "string"
      ? String(ctx.productLenderIntelligence.summary)
      : ctx.programmeCitation
        ? `Published programme ${ctx.programmeCitation.programmeCode} v${ctx.programmeCitation.programmeVersion}`
        : null;

  return {
    draft: openai.draft,
    intelligence: {
      ...ctx.intelligence,
      internalAssessment,
    },
    sourceDocuments,
    analysisMode,
    liveAiCertified: openai.usedLiveOpenAi,
    recommendationSummary,
    aiTrace: openai.aiTrace,
  };
}
