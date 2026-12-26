/**
 * Isolated credit-intelligence runtime gate.
 * Live mailbox polling and real lender SMTP remain forbidden until Founder authorisation.
 */

export function isIsolatedCreditIntelligenceRuntime(): boolean {
  const url = process.env.DATABASE_URL || "";
  return url.includes("127.0.0.1:51081") && url.includes("c1_journey_cert");
}

export function isLiveOpenAiCredentialPresent(): boolean {
  return Boolean(
    process.env.CHANAKYA_CONVERSATION_API_KEY?.trim() ||
      process.env.OPENAI_API_KEY?.trim() ||
      process.env.QUICK_COMPARE_OPENAI_API_KEY?.trim() ||
      process.env.DOCUMENT_VISION_API_KEY?.trim(),
  );
}

export function assertIsolatedCreditIntelligenceRuntime(): void {
  if (!isIsolatedCreditIntelligenceRuntime()) {
    throw Object.assign(
      new Error("Credit intelligence lender submission is restricted to the isolated certification database."),
      { status: 403, code: "ISOLATED_RUNTIME_REQUIRED" },
    );
  }
}
