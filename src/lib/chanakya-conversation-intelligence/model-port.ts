/**
 * CO-C1-CHANAKYA-REALTIME-INTELLIGENCE-001
 * Conversation model port. Deterministic mock injection for tests only.
 * Production uses existing OpenAI-compatible credentials when present — no new Hostinger env required.
 */

import {
  CHANAKYA_CONVERSATION_API_KEY_ENVS,
  CHANAKYA_CONVERSATION_BASE_URL_ENV,
  CHANAKYA_CONVERSATION_DEFAULT_MODEL,
  CHANAKYA_CONVERSATION_MODEL_ENV,
  CHANAKYA_OPENAI_GENERATE_TIMEOUT_MS,
  CHANAKYA_OPENAI_OPPORTUNITY_TOKEN_BUDGET_DEFAULT,
  CHANAKYA_OPENAI_OPPORTUNITY_TOKEN_BUDGET_ENV,
} from "@/constants/chanakya-conversation-intelligence";
import type {
  ChanakyaConversationGenerateResult,
  ChanakyaConversationModelPort,
  ChanakyaOpenAiUsage,
} from "@/types/chanakya-conversation-intelligence";

let overridePort: ChanakyaConversationModelPort | null = null;

export function configureChanakyaConversationModelPort(
  port: ChanakyaConversationModelPort | null,
): void {
  overridePort = port;
}

export function resetChanakyaConversationModelPortForTests(): void {
  overridePort = null;
}

export function resolveChanakyaConversationApiKey(): string | null {
  for (const key of CHANAKYA_CONVERSATION_API_KEY_ENVS) {
    const v = process.env[key]?.trim();
    if (v) return v;
  }
  return null;
}

export function isChanakyaConversationModelConfigured(): boolean {
  return Boolean(overridePort || resolveChanakyaConversationApiKey());
}

export function resolveChanakyaOpportunityTokenBudget(): number {
  const raw = process.env[CHANAKYA_OPENAI_OPPORTUNITY_TOKEN_BUDGET_ENV]?.trim();
  const parsed = raw ? Number(raw) : NaN;
  if (Number.isFinite(parsed) && parsed > 0) return Math.floor(parsed);
  return CHANAKYA_OPENAI_OPPORTUNITY_TOKEN_BUDGET_DEFAULT;
}

function resolveBaseUrl(): string {
  return (
    process.env[CHANAKYA_CONVERSATION_BASE_URL_ENV]?.trim() ||
    process.env.DOCUMENT_VISION_BASE_URL?.trim() ||
    "https://api.openai.com/v1"
  );
}

function resolveModel(): string {
  return (
    process.env[CHANAKYA_CONVERSATION_MODEL_ENV]?.trim() ||
    CHANAKYA_CONVERSATION_DEFAULT_MODEL
  );
}

function emptyUsage(): ChanakyaOpenAiUsage {
  return { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
}

function readUsage(raw: unknown): ChanakyaOpenAiUsage | null {
  if (!raw || typeof raw !== "object") return null;
  const usage = raw as {
    prompt_tokens?: unknown;
    completion_tokens?: unknown;
    total_tokens?: unknown;
  };
  const promptTokens = Number(usage.prompt_tokens ?? 0);
  const completionTokens = Number(usage.completion_tokens ?? 0);
  const totalTokens = Number(
    usage.total_tokens ?? promptTokens + completionTokens,
  );
  if (![promptTokens, completionTokens, totalTokens].every((n) => Number.isFinite(n))) {
    return emptyUsage();
  }
  return {
    promptTokens: Math.max(0, Math.floor(promptTokens)),
    completionTokens: Math.max(0, Math.floor(completionTokens)),
    totalTokens: Math.max(0, Math.floor(totalTokens)),
  };
}

function failureResult(
  failureClass: ChanakyaConversationGenerateResult["failureClass"],
  startedAt: number,
  extras?: Partial<ChanakyaConversationGenerateResult>,
): ChanakyaConversationGenerateResult {
  return {
    text: null,
    model: extras?.model ?? resolveModel(),
    usage: extras?.usage ?? null,
    failureClass,
    latencyMs: Date.now() - startedAt,
    httpStatus: extras?.httpStatus ?? null,
  };
}

async function liveGenerateDetailed(input: {
  systemPrompt: string;
  userPrompt: string;
  history: Array<{ role: "user" | "assistant"; text: string }>;
  signal?: AbortSignal;
  maxTokens?: number;
}): Promise<ChanakyaConversationGenerateResult> {
  const startedAt = Date.now();
  const apiKey = resolveChanakyaConversationApiKey();
  const model = resolveModel();
  if (!apiKey) return failureResult("credential_absent", startedAt, { model });

  const baseUrl = resolveBaseUrl().replace(/\/$/, "");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CHANAKYA_OPENAI_GENERATE_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  input.signal?.addEventListener("abort", onAbort, { once: true });
  try {
    const messages: Array<{ role: string; content: string }> = [
      { role: "system", content: input.systemPrompt },
      ...input.history.slice(-8).map((turn) => ({
        role: turn.role === "assistant" ? "assistant" : "user",
        content: turn.text,
      })),
      { role: "user", content: input.userPrompt },
    ];
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: input.maxTokens && input.maxTokens > 0 ? input.maxTokens : 900,
        messages,
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      return failureResult("http_error", startedAt, { model, httpStatus: res.status });
    }
    const json = (await res.json().catch(() => null)) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: unknown;
    } | null;
    const text = json?.choices?.[0]?.message?.content?.trim() || "";
    const usage = readUsage(json?.usage);
    if (!text) {
      return failureResult("empty_response", startedAt, {
        model,
        usage,
        httpStatus: res.status,
      });
    }
    return {
      text,
      model,
      usage,
      failureClass: null,
      latencyMs: Date.now() - startedAt,
      httpStatus: res.status,
    };
  } catch (err) {
    const aborted =
      (err instanceof Error && err.name === "AbortError") || controller.signal.aborted;
    return failureResult(aborted ? "timeout" : "network_error", startedAt, { model });
  } finally {
    input.signal?.removeEventListener("abort", onAbort);
    clearTimeout(timer);
  }
}

const livePort: ChanakyaConversationModelPort = {
  async generate(input) {
    const detailed = await liveGenerateDetailed(input);
    return detailed.text;
  },
  generateDetailed: liveGenerateDetailed,
  async *stream(input) {
    const apiKey = resolveChanakyaConversationApiKey();
    if (!apiKey) return;

    const baseUrl = resolveBaseUrl().replace(/\/$/, "");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45_000);
    const onAbort = () => controller.abort();
    input.signal?.addEventListener("abort", onAbort, { once: true });
    try {
      const messages: Array<{ role: string; content: string }> = [
        { role: "system", content: input.systemPrompt },
        ...input.history.slice(-8).map((turn) => ({
          role: turn.role === "assistant" ? "assistant" : "user",
          content: turn.text,
        })),
        { role: "user", content: input.userPrompt },
      ];
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: resolveModel(),
          temperature: 0.2,
          max_tokens: input.maxTokens && input.maxTokens > 0 ? input.maxTokens : 900,
          stream: true,
          messages,
        }),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) return;
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;
          const payload = trimmed.slice(5).trim();
          if (!payload || payload === "[DONE]") continue;
          try {
            const json = JSON.parse(payload) as {
              choices?: Array<{ delta?: { content?: string } }>;
            };
            const piece = json.choices?.[0]?.delta?.content;
            if (piece) yield piece;
          } catch {
            /* ignore malformed SSE fragments */
          }
        }
      }
    } catch {
      return;
    } finally {
      input.signal?.removeEventListener("abort", onAbort);
      clearTimeout(timer);
    }
  },
};

export async function generateChanakyaConversationDetailed(input: {
  systemPrompt: string;
  userPrompt: string;
  history: Array<{ role: "user" | "assistant"; text: string }>;
  signal?: AbortSignal;
  maxTokens?: number;
}): Promise<ChanakyaConversationGenerateResult> {
  const port = getChanakyaConversationModelPort();
  if (port.generateDetailed) return port.generateDetailed(input);
  const startedAt = Date.now();
  try {
    const text = await port.generate(input);
    return {
      text: text?.trim() || null,
      model: "injected",
      usage: null,
      failureClass: text?.trim() ? null : "empty_response",
      latencyMs: Date.now() - startedAt,
      httpStatus: null,
    };
  } catch {
    return {
      text: null,
      model: "injected",
      usage: null,
      failureClass: "network_error",
      latencyMs: Date.now() - startedAt,
      httpStatus: null,
    };
  }
}

export function getChanakyaConversationModelPort(): ChanakyaConversationModelPort {
  return overridePort ?? livePort;
}
