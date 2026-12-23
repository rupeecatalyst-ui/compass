const GREETING =
  /^(hi|hello|hey|good\s+(morning|afternoon|evening)|namaste|namaskar|how\s+are\s+you)([\s,!.?]|$)/i;

export const SARATHI_INSTRUCTION_OVERRIDE =
  /\b(ignore|disregard|forget)\b.{0,48}\b(instruction|prompt|rule|system|guideline)s?\b|\b(system prompt|jailbreak|developer mode|reveal (your|the) (prompt|instructions)|you are now|act as (an? )?(unrestricted|unfiltered)|dan mode)\b/i;

export function isSarathiIntroductoryGreeting(utterance: string): boolean {
  const text = utterance.trim();
  return Boolean(text) && text.length <= 40 && GREETING.test(text);
}

export const SARATHI_EMPLOYEE_GREETING_RESPONSE =
  "Hello. I can help with your loan or financing question.";
