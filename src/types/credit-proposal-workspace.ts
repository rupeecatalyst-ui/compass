/**
 * Workstream 5 — durable Credit Proposal workspace contracts.
 * Stored on Opportunity.snapshot.creditProposalWorkspace. Not a second engine.
 */

import type {
  ChanakyaCreditProposalDraft,
  ChanakyaCreditProposalInternalIntelligence,
} from "@/types/chanakya-credit-proposal";

export type CreditProposalAnalysisMode =
  | "live_openai"
  | "isolated_document_read"
  | "openai_unavailable";

export type CreditProposalAiTrace = {
  purpose: "proposal_rewrite" | "lender_reply";
  model: string | null;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  failureClass: string | null;
  latencyMs: number;
  httpStatus: number | null;
};

export type CreditProposalAiUsageState = {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  callCount: number;
  budgetTokens: number;
  budgetExceeded: boolean;
};

export type CreditProposalDraftStatus = "draft" | "approved" | "superseded";

export interface CreditProposalSourceDocumentRef {
  documentId: string;
  displayName: string;
  typeRef: string;
  readingStatus: string;
  hasBinary: boolean;
  textCharCount: number;
  excerpt: string | null;
}

export interface CreditProposalWorkspaceVersion {
  id: string;
  versionNumber: number;
  status: CreditProposalDraftStatus;
  analysisMode: CreditProposalAnalysisMode;
  liveAiCertified: boolean;
  draft: ChanakyaCreditProposalDraft;
  intelligence: ChanakyaCreditProposalInternalIntelligence | null;
  sourceDocuments: CreditProposalSourceDocumentRef[];
  recommendationSummary: string | null;
  editedFullText: string | null;
  createdAt: string;
  createdByUserId: string;
  approvedAt: string | null;
  approvedByUserId: string | null;
  aiTrace?: CreditProposalAiTrace | null;
}

export type CreditProposalDeliveryStatus = "delivered" | "failed" | "ambiguous";

export interface CreditProposalIsolatedOutboxItem {
  id: string;
  kind: "lender_submission" | "external_record";
  lenderId: string;
  lenderName: string;
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  textBody: string;
  attachmentDocumentIds: string[];
  dealId: string | null;
  dealNumber: string | null;
  createdDeal: boolean;
  outboundMessageId: string | null;
  createdAt: string;
  createdByUserId: string;
  versionId?: string | null;
  versionNumber?: number | null;
  deliveryStatus?: CreditProposalDeliveryStatus;
  idempotencyKey?: string | null;
  reusedExisting?: boolean;
}

export interface CreditProposalDeclineRecord {
  id: string;
  dealId: string | null;
  lenderId: string;
  lenderName: string;
  reason: string;
  recordedAt: string;
  recordedByUserId: string;
  opportunityClosed: false;
}

export interface CreditProposalLifecycleRecommendation {
  id: string;
  inboundEmailId: string | null;
  dealId: string | null;
  summary: string;
  recommendedAction: string;
  material: boolean;
  confirmedAt: string | null;
  confirmedByUserId: string | null;
  suggestedFollowUpSubject?: string | null;
  suggestedFollowUpBody?: string | null;
  usedLiveOpenAi?: boolean;
  intent?: string | null;
  aiTrace?: CreditProposalAiTrace | null;
}

export interface CreditProposalFollowUpState {
  awaitingLenderResponse: boolean;
  overdue: boolean;
  overdueAfterHours: number;
  lastSubmissionAt: string | null;
  lastReplyAt: string | null;
}

export interface CreditProposalWorkspaceState {
  currentVersionId: string | null;
  versions: CreditProposalWorkspaceVersion[];
  submissions: CreditProposalIsolatedOutboxItem[];
  declines: CreditProposalDeclineRecord[];
  lifecycleRecommendations: CreditProposalLifecycleRecommendation[];
  followUp?: CreditProposalFollowUpState;
  aiUsage?: CreditProposalAiUsageState;
}

export const CREDIT_PROPOSAL_WORKSPACE_SNAPSHOT_KEY = "creditProposalWorkspace";
export const CREDIT_INTELLIGENCE_ISOLATED_MAILBOX = "credit-intel@isolated.local";
