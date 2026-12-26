/**
 * Isolated lender-reply interpretation.
 * Live OpenAI is used only when a credential is present. Otherwise a deterministic
 * isolated parser reads the untrusted email body and never invents commercial terms.
 */

import { sanitizeAndRedactForOpenAi } from "./untrusted-text";

export type LenderReplyIntent =
  | "acknowledgement"
  | "decline"
  | "sanction"
  | "conditional_approval"
  | "query"
  | "documents_outstanding"
  | "eligibility_concern"
  | "commercial_terms"
  | "general";

export type LenderReplyInterpretation = {
  intent: LenderReplyIntent;
  summary: string;
  recommendedAction: string;
  material: boolean;
  declineReason: string | null;
  outstandingDocuments: string[];
  clarificationsRequired: string[];
  eligibilityConcerns: string[];
  proposedLoanAmount: string | null;
  proposedInterestRate: string | null;
  proposedTenure: string | null;
  processingFees: string | null;
  commercialTerms: string | null;
  sanctionConditions: string | null;
  acknowledgement: boolean;
  otherImportant: string[];
  lenderStatementsAreNotEnterpriseDecisions: true;
  suggestedFollowUpSubject: string;
  suggestedFollowUpBody: string;
  usedLiveOpenAi: boolean;
  aiTrace?: import("@/types/credit-proposal-workspace").CreditProposalAiTrace | null;
};

function factIfPresent(source: string, pattern: RegExp): string | null {
  const match = source.match(pattern);
  return match?.[0]?.trim() || null;
}

function emptyFacts(): Pick<
  LenderReplyInterpretation,
  | "clarificationsRequired"
  | "eligibilityConcerns"
  | "proposedLoanAmount"
  | "proposedInterestRate"
  | "proposedTenure"
  | "processingFees"
  | "acknowledgement"
  | "otherImportant"
  | "lenderStatementsAreNotEnterpriseDecisions"
  | "suggestedFollowUpSubject"
  | "suggestedFollowUpBody"
  | "usedLiveOpenAi"
> {
  return {
    clarificationsRequired: [],
    eligibilityConcerns: [],
    proposedLoanAmount: null,
    proposedInterestRate: null,
    proposedTenure: null,
    processingFees: null,
    acknowledgement: false,
    otherImportant: [],
    lenderStatementsAreNotEnterpriseDecisions: true,
    suggestedFollowUpSubject: "Follow-up on lender correspondence",
    suggestedFollowUpBody:
      "Please review the latest lender reply and confirm the next authorised action before any outbound response.",
    usedLiveOpenAi: false,
  };
}

export function interpretLenderReplyIsolated(input: {
  subject: string;
  textBody: string | null;
}): LenderReplyInterpretation {
  const body = sanitizeAndRedactForOpenAi(`${input.subject}\n${input.textBody || ""}`, 6000);
  const lower = body.toLowerCase();

  const facts = {
    ...emptyFacts(),
    proposedLoanAmount: factIfPresent(body, /(?:loan amount|sanction(?:ed)? amount|proposed amount)\s*[:\-]?\s*[₹]?\s*[\d,]+/i),
    proposedInterestRate: factIfPresent(body, /(?:interest rate|roi|rate of interest)\s*[:\-]?\s*[\d.]+%?/i),
    proposedTenure: factIfPresent(body, /(?:tenure|tenor)\s*[:\-]?\s*\d+\s*(?:months?)?/i),
    processingFees: factIfPresent(body, /(?:processing fee|processing charges)\s*[:\-]?\s*[\d.]+\s*(?:percent|%)?/i),
    acknowledgement: /\b(acknowledg|received your (proposal|email|application)|we have received)\b/.test(lower),
  };

  if (/\b(declin|reject|unable to (proceed|support)|not in a position)\b/.test(lower)) {
    return {
      intent: "decline",
      summary: "Lender reply indicates a decline. Opportunity remains open pending employee confirmation.",
      recommendedAction: "Record the lender-specific decline reason. Do not close the parent Opportunity automatically.",
      material: true,
      declineReason: body.slice(0, 500),
      outstandingDocuments: [],
      commercialTerms: null,
      sanctionConditions: null,
      ...facts,
    };
  }

  if (/\b(conditional(?:ly)? approv|subject to|approval in principle with conditions)\b/.test(lower)) {
    return {
      intent: "conditional_approval",
      summary: "Lender reply indicates a conditional approval. Lifecycle change requires employee confirmation.",
      recommendedAction: "Review the stated conditions and confirm any Deal stage change.",
      material: true,
      declineReason: null,
      outstandingDocuments: [],
      commercialTerms: facts.proposedInterestRate || facts.proposedLoanAmount,
      sanctionConditions: body.slice(0, 500),
      ...facts,
    };
  }

  if (/\b(sanction|approved in principle|credit approved)\b/.test(lower)) {
    return {
      intent: "sanction",
      summary: "Lender reply indicates a sanction or approval. Lifecycle change requires employee confirmation.",
      recommendedAction: "Review sanction conditions and confirm any Deal stage change.",
      material: true,
      declineReason: null,
      outstandingDocuments: [],
      commercialTerms: null,
      sanctionConditions: body.slice(0, 500),
      ...facts,
    };
  }

  if (/\b(eligib|cibil|credit score|policy exception|not eligible)\b/.test(lower)) {
    return {
      intent: "eligibility_concern",
      summary: "Lender reply raises an eligibility concern. No credit decision is applied automatically.",
      recommendedAction: "Review the eligibility concern with the assigned employee before any lender response.",
      material: true,
      declineReason: null,
      outstandingDocuments: [],
      commercialTerms: null,
      sanctionConditions: null,
      ...facts,
      eligibilityConcerns: [body.slice(0, 280)],
    };
  }

  if (/\b(document|itr|bank statement|pending papers|please (share|provide|send))\b/.test(lower)) {
    return {
      intent: "documents_outstanding",
      summary: "Lender reply requests outstanding documents or clarifications.",
      recommendedAction: "Collect the requested documents in Document Center and reply after employee review.",
      material: false,
      declineReason: null,
      outstandingDocuments: ["See lender reply for requested documents"],
      commercialTerms: null,
      sanctionConditions: null,
      ...facts,
    };
  }

  if (/\b(roi|interest rate|processing fee|tenure|ltv|foir)\b/.test(lower)) {
    return {
      intent: "commercial_terms",
      summary: "Lender reply discusses commercial terms. Figures are taken only from the email text.",
      recommendedAction: "Review the stated commercial terms against the published programme before confirming.",
      material: true,
      declineReason: null,
      outstandingDocuments: [],
      commercialTerms: body.slice(0, 500),
      sanctionConditions: null,
      ...facts,
    };
  }

  if (/\b(query|clarif|please confirm|need details)\b/.test(lower)) {
    return {
      intent: "query",
      summary: "Lender reply raises a query.",
      recommendedAction: "Assign a follow-up task and respond after employee review.",
      material: false,
      declineReason: null,
      outstandingDocuments: [],
      commercialTerms: null,
      sanctionConditions: null,
      ...facts,
      clarificationsRequired: [body.slice(0, 280)],
    };
  }

  if (facts.acknowledgement) {
    return {
      intent: "acknowledgement",
      summary: "Lender acknowledged the proposal. No lifecycle change was inferred.",
      recommendedAction: "Monitor for a substantive lender response and follow up if it becomes overdue.",
      material: false,
      declineReason: null,
      outstandingDocuments: [],
      commercialTerms: null,
      sanctionConditions: null,
      ...facts,
    };
  }

  return {
    intent: "general",
    summary: "Lender reply recorded. No material lifecycle change was inferred.",
    recommendedAction: "Review the correspondence and decide the next action.",
    material: false,
    declineReason: null,
    outstandingDocuments: [],
    commercialTerms: null,
    sanctionConditions: null,
    ...facts,
  };
}

export function retainOnlyFactsPresentInSource(
  interpretation: LenderReplyInterpretation,
  sourceText: string,
): LenderReplyInterpretation {
  const haystack = sourceText.toLowerCase();
  const keep = (value: string | null) => {
    if (!value) return null;
    const token = value.toLowerCase().replace(/[^a-z0-9.%]+/g, " ").trim();
    if (!token) return null;
    const digits = value.match(/\d[\d,.]*/)?.[0];
    if (digits && haystack.includes(digits.replace(/,/g, ""))) return value;
    if (digits && haystack.includes(digits)) return value;
    return haystack.includes(value.toLowerCase()) ? value : null;
  };
  return {
    ...interpretation,
    proposedLoanAmount: keep(interpretation.proposedLoanAmount),
    proposedInterestRate: keep(interpretation.proposedInterestRate),
    proposedTenure: keep(interpretation.proposedTenure),
    processingFees: keep(interpretation.processingFees),
    lenderStatementsAreNotEnterpriseDecisions: true,
  };
}
