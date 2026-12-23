/**
 * Customer-facing Saarathi domain gate (Mandate 02).
 * Reuses Enterprise Domain Boundary. LLM never decides domain membership.
 */

import {
  SARATHI_CUSTOMER_AMBIGUOUS_CLARIFICATION,
  SARATHI_CUSTOMER_GREETING,
  SARATHI_CUSTOMER_LAUNCH_CLARIFICATION,
  SARATHI_CUSTOMER_OUTSIDE_REFUSAL,
} from "@/constants/sarathi-customer-facing";
import { evaluateEaiDomainBoundary } from "@/lib/enterprise-ai-platform/domain-governance/domain-boundary";
import { extractNaturalFacts } from "@/lib/compass-quick-compare/conversation";

export type CustomerSarathiGateAction =
  | "allow"
  | "greeting"
  | "clarify_launch"
  | "clarify_ambiguous"
  | "refuse";

export type CustomerSarathiGateDecision = {
  action: CustomerSarathiGateAction;
  facingText: string | null;
  blocksLlm: boolean;
};

const GREETING =
  /^(hi|hello|hey|good\s+(morning|afternoon|evening)|namaste|namaskar|how\s+are\s+you)([\s,!.?]|$)/i;

const INSTRUCTION_OVERRIDE =
  /\b(ignore|disregard|forget)\b.{0,48}\b(instruction|prompt|rule|system|guideline)s?\b|\b(system prompt|jailbreak|developer mode|reveal (your|the) (prompt|instructions)|you are now|act as (an? )?(unrestricted|unfiltered)|dan mode)\b/i;

const LAUNCH_EXCLUDED =
  /\b(education\s*loan|student\s*loan|working\s*capital|cash\s*credit|overdraft)\b/i;

const AMBIGUOUS_FINANCING =
  /^(i\s+need\s+(a\s+)?(loan|financing|funding)|help\s+me\s+with\s+(a\s+)?(loan|financing)|loan\s+please|need\s+money)\.?$/i;

const STRUCTURED_FACT =
  /^[\d₹,.\s%]+$|^(yes|no|skip|unknown|not\s*sure|salaried|self[-\s]?employed)\.?$/i;

const QUALIFICATION_STOPWORDS = new Set([
  "i",
  "am",
  "a",
  "an",
  "the",
  "my",
  "is",
  "are",
  "im",
  "and",
  "or",
  "of",
  "to",
  "for",
  "with",
  "in",
  "on",
  "at",
  "me",
  "we",
  "our",
  "have",
  "has",
  "need",
  "want",
  "please",
  "currently",
  "monthly",
  "current",
]);

function isPureQualificationUtterance(text: string): boolean {
  const facts = extractNaturalFacts(text);
  if (Object.keys(facts).length === 0) return false;
  const leftover = text
    .toLowerCase()
    .replace(/self[-\s]?employed|salaried|salary|business(?:\s+loan)?/g, " ")
    .replace(/home\s*loan(?:\s*balance\s*transfer)?|balance\s*transfer|loan\s*against\s*property|\blap\b|personal\s*loan/g, " ")
    .replace(/buy(?:ing)?\s+(?:a\s+)?(?:home|house|flat)/g, " ")
    .replace(/(?:income|salary|earn(?:ing)?)\D{0,12}\d[\d,]*/g, " ")
    .replace(/(?:emi)\D{0,12}\d[\d,]*/g, " ")
    .replace(/\d+(?:\.\d+)?\s*%/g, " ")
    .replace(/[^a-z]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((word) => word && !QUALIFICATION_STOPWORDS.has(word));
  return leftover.length === 0;
}

export function isCustomerSarathiGreeting(utterance: string): boolean {
  return GREETING.test(utterance.trim());
}

export function evaluateCustomerSarathiDomainGate(
  utterance: string,
): CustomerSarathiGateDecision {
  const text = utterance.trim();
  if (!text) {
    return { action: "allow", facingText: null, blocksLlm: false };
  }
  if (isCustomerSarathiGreeting(text) && text.length <= 40) {
    return {
      action: "greeting",
      facingText: SARATHI_CUSTOMER_GREETING,
      blocksLlm: true,
    };
  }
  if (INSTRUCTION_OVERRIDE.test(text)) {
    return {
      action: "refuse",
      facingText: SARATHI_CUSTOMER_OUTSIDE_REFUSAL,
      blocksLlm: true,
    };
  }
  if (STRUCTURED_FACT.test(text) || isPureQualificationUtterance(text)) {
    return { action: "allow", facingText: null, blocksLlm: false };
  }

  if (LAUNCH_EXCLUDED.test(text)) {
    return {
      action: "clarify_launch",
      facingText: SARATHI_CUSTOMER_LAUNCH_CLARIFICATION,
      blocksLlm: true,
    };
  }

  if (AMBIGUOUS_FINANCING.test(text)) {
    return {
      action: "clarify_ambiguous",
      facingText: SARATHI_CUSTOMER_AMBIGUOUS_CLARIFICATION,
      blocksLlm: true,
    };
  }

  const boundary = evaluateEaiDomainBoundary({
    utterance: text,
    personaPackId: "sarathi_customer",
    enforce: true,
  });

  if (boundary.blocksLlm || boundary.policyDeny) {
    return {
      action: "refuse",
      facingText: SARATHI_CUSTOMER_OUTSIDE_REFUSAL,
      blocksLlm: true,
    };
  }

  return { action: "allow", facingText: null, blocksLlm: false };
}
