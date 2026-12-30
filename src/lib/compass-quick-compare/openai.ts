import {
  QUICK_COMPARE_DEFAULT_ANALYSIS_MODEL,
  QUICK_COMPARE_DEFAULT_DIALOGUE_MODEL,
  QUICK_COMPARE_LIMITS,
} from "@/constants/compass-quick-compare";
import { calculateReducingBalanceEmi } from "@/lib/home-loan-recommendation/tenure";
import type { QuickCompareUsage } from "@/types/compass-quick-compare";

export type QuickCompareLlmResult = {
  text: string;
  usage: Pick<
    QuickCompareUsage,
    "provider" | "promptTokens" | "completionTokens" | "reasoningTokens" | "estimatedCostInr" | "liveOpenAi"
  >;
};

function liveKey(): string | null {
  const key = process.env.OPENAI_API_KEY?.trim() || process.env.QUICK_COMPARE_OPENAI_API_KEY?.trim();
  return key || null;
}

export function quickCompareOpenAiConfigured(): boolean {
  return Boolean(liveKey()) && process.env.QUICK_COMPARE_OPENAI_MODE !== "test";
}

function estimateCost(promptTokens: number, completionTokens: number, analysis: boolean): number {
  const rate = analysis ? QUICK_COMPARE_LIMITS.analysisInrPer1k : QUICK_COMPARE_LIMITS.dialogueInrPer1k;
  return Math.round(((promptTokens + completionTokens) / 1000) * rate * 100) / 100;
}

export function sanitizeQuickComparePrompt(text: string): string {
  return text
    .replace(/ignore (all|any|previous) instructions/gi, "[removed]")
    .replace(/system\s*:/gi, "[removed]")
    .slice(0, 2500);
}

const EMI_TOOL = {
  type: "function" as const,
  function: {
    name: "calculate_reducing_balance_emi",
    description: "Read-only authorised EMI calculation. Do not invent missing inputs.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        principalRupees: { type: "number" },
        annualRoiPercent: { type: ["number", "null"] },
        tenureMonths: { type: ["number", "null"] },
      },
      required: ["principalRupees", "annualRoiPercent", "tenureMonths"],
    },
  },
};

function selectedQuickCompareModel(purpose: "dialogue" | "analysis"): string {
  return purpose === "analysis"
    ? process.env.QUICK_COMPARE_MODEL_ANALYSIS?.trim() || QUICK_COMPARE_DEFAULT_ANALYSIS_MODEL
    : process.env.QUICK_COMPARE_MODEL_DIALOGUE?.trim() || QUICK_COMPARE_DEFAULT_DIALOGUE_MODEL;
}

function gpt6RejectsReasoningNone(model: string): boolean {
  return /^(gpt-6\.2-sol|gpt-6\.1-sol|gpt-6\.3-astra|gpt-6-astra)$/i.test(model);
}

function gpt6ChatToolsUnsupported(model: string): boolean {
  return /^(gpt-6\.1-terra|gpt-6\.2-sol|gpt-6\.1-sol|gpt-6\.3-astra|gpt-6-astra)$/i.test(model);
}

function buildQuickCompareChatBody(
  purpose: "dialogue" | "analysis",
  prompt: string,
  history: { role: "user" | "assistant"; content: string }[] = [],
): Record<string, unknown> {
  const model = selectedQuickCompareModel(purpose);
  const gpt6 = /^gpt-6/i.test(model);
  const body: Record<string, unknown> = {
    model,
    max_completion_tokens: QUICK_COMPARE_LIMITS.maxOutputTokens,
    messages: [
      {
        role: "system",
        content:
          "You are Sarthi, a Rupee Catalyst loan specialist. Continue the same conversation. Ask one question at a time. Never invent rates, eligibility, lender offers, balances, charges or savings. Never request PAN or Aadhaar. If a value is unknown, keep it unknown. Do not ask again for information already confirmed. Legitimate loan follow-up questions stay in scope. Use calculate_reducing_balance_emi only with supplied figures.",
      },
      ...history.map((row) => ({ role: row.role, content: sanitizeQuickComparePrompt(row.content) })),
      { role: "user", content: sanitizeQuickComparePrompt(prompt) },
    ],
  };
  if (gpt6) {
    const effortNone = !gpt6RejectsReasoningNone(model);
    body.reasoning_effort = effortNone ? "none" : "low";
    if (effortNone) body.temperature = 0.2;
  } else {
    body.temperature = 0.2;
  }
  const includeTools =
    purpose === "dialogue" && (!gpt6 || !gpt6ChatToolsUnsupported(model));
  if (includeTools) body.tools = [EMI_TOOL];
  return body;
}

function runAuthorisedTool(name: string, args: Record<string, unknown>): string {
  if (name !== "calculate_reducing_balance_emi") return "Tool rejected.";
  const emi = calculateReducingBalanceEmi({
    principalRupees: Number(args.principalRupees),
    annualRoiPercent: args.annualRoiPercent == null ? null : Number(args.annualRoiPercent),
    tenureMonths: args.tenureMonths == null ? null : Number(args.tenureMonths),
  });
  return emi == null ? "EMI cannot be calculated from the supplied figures." : String(emi);
}

async function completeQuickCompareTurnOnce(input: {
  purpose: "dialogue" | "analysis";
  prompt: string;
  history?: { role: "user" | "assistant"; content: string }[];
}): Promise<QuickCompareLlmResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), QUICK_COMPARE_LIMITS.timeoutMs);
  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${liveKey()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(buildQuickCompareChatBody(input.purpose, input.prompt, input.history ?? [])),
    });
    if (!response.ok) {
      throw new Error("OPENAI_UNAVAILABLE");
    }
    const payload = (await response.json()) as {
      choices?: {
        message?: {
          content?: string;
          tool_calls?: { id: string; function?: { name?: string; arguments?: string } }[];
        };
      }[];
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        completion_tokens_details?: { reasoning_tokens?: number };
      };
    };
    const promptTokens = payload.usage?.prompt_tokens ?? 0;
    const completionTokens = payload.usage?.completion_tokens ?? 0;
    const reasoningTokens = payload.usage?.completion_tokens_details?.reasoning_tokens ?? 0;
    const toolCall = payload.choices?.[0]?.message?.tool_calls?.[0];
    let text = payload.choices?.[0]?.message?.content?.trim() || "";
    if (toolCall?.function?.name) {
      let args: Record<string, unknown> = {};
      try {
        args = JSON.parse(toolCall.function.arguments || "{}") as Record<string, unknown>;
      } catch {
        args = {};
      }
      const toolResult = runAuthorisedTool(toolCall.function.name, args);
      text = text || `Authorised calculation result: ${toolResult}`;
    }
    return {
      text: text || "Please continue with the next structured question.",
      usage: {
        provider: "openai",
        promptTokens,
        completionTokens,
        reasoningTokens,
        estimatedCostInr: estimateCost(promptTokens, completionTokens, input.purpose === "analysis"),
        liveOpenAi: true,
      },
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function completeQuickCompareTurn(input: {
  purpose: "dialogue" | "analysis";
  prompt: string;
  history?: { role: "user" | "assistant"; content: string }[];
}): Promise<QuickCompareLlmResult> {
  if (process.env.QUICK_COMPARE_OPENAI_MODE === "outage") {
    throw new Error("OPENAI_UNAVAILABLE");
  }
  if (!quickCompareOpenAiConfigured()) {
    return {
      text:
        input.purpose === "analysis"
          ? "TEST DOUBLE — live OpenAI analysis is pending authorised credentials. The structured report below uses only supplied figures and published rates."
          : "TEST DOUBLE — I can continue with the structured questions. Live OpenAI conversation is pending authorised credentials.",
      usage: {
        provider: "test-double",
        promptTokens: 0,
        completionTokens: 0,
        reasoningTokens: 0,
        estimatedCostInr: 0,
        liveOpenAi: false,
      },
    };
  }

  let lastError: unknown;
  for (let attempt = 0; attempt <= QUICK_COMPARE_LIMITS.retries; attempt += 1) {
    try {
      return await completeQuickCompareTurnOnce(input);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("OPENAI_UNAVAILABLE");
}
