/**
 * CO-CHANAKYA-CREDIT-INTELLIGENCE-006 — Vision credential resolution (no value logging).
 */

import {
  CHANAKYA_DOCUMENT_VISION_BASE_URL_ENV,
  CHANAKYA_DOCUMENT_VISION_DEFAULT_MODEL,
  CHANAKYA_DOCUMENT_VISION_ENV_KEYS,
  CHANAKYA_DOCUMENT_VISION_MODEL_ENV,
} from "@/constants/chanakya-document-intelligence";
import { CHANAKYA_CONVERSATION_DEFAULT_MODEL } from "@/constants/chanakya-conversation-intelligence";

export function resolveDocumentVisionApiKey(): string | null {
  for (const key of CHANAKYA_DOCUMENT_VISION_ENV_KEYS) {
    const v = process.env[key]?.trim();
    if (v) return v;
  }
  return null;
}

export function isDocumentVisionConfigured(): boolean {
  return Boolean(resolveDocumentVisionApiKey());
}

export function resolveDocumentVisionBaseUrl(): string {
  return (
    process.env[CHANAKYA_DOCUMENT_VISION_BASE_URL_ENV]?.trim() ||
    "https://api.openai.com/v1"
  );
}

export function resolveDocumentVisionModel(): string {
  const explicit = process.env[CHANAKYA_DOCUMENT_VISION_MODEL_ENV]?.trim();
  if (explicit) return explicit;
  const dedicatedVisionKey = Boolean(
    process.env.DOCUMENT_VISION_API_KEY?.trim() || process.env.OPENAI_API_KEY?.trim(),
  );
  if (!dedicatedVisionKey && process.env.CHANAKYA_CONVERSATION_API_KEY?.trim()) {
    return (
      process.env.CHANAKYA_CONVERSATION_MODEL?.trim() ||
      CHANAKYA_CONVERSATION_DEFAULT_MODEL
    );
  }
  return CHANAKYA_DOCUMENT_VISION_DEFAULT_MODEL;
}
