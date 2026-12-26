"use client";

/**
 * Credit Proposal workspace — durable draft, version history, approval, and isolated lender send.
 * Analysis reads authorised uploaded documents. Copy/download never create a Deal.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  Copy,
  Download,
  Eye,
  Loader2,
  Printer,
  SendHorizonal,
  Sparkles,
  X,
} from "lucide-react";
import { authenticatedJsonFetch } from "@/lib/api-client";
import {
  CHANAKYA_CREDIT_PROPOSAL_BOUNDARY,
  CHANAKYA_CREDIT_PROPOSAL_SPRINT,
  CHANAKYA_EVIDENCE_VISIBILITY_LABEL,
} from "@/constants/chanakya-credit-proposal";
import type {
  ChanakyaCreditProposalDraft,
  ChanakyaCreditProposalInternalIntelligence,
  ChanakyaCreditProposalStreamRequest,
} from "@/types/chanakya-credit-proposal";
import type {
  CreditProposalWorkspaceState,
  CreditProposalWorkspaceVersion,
} from "@/types/credit-proposal-workspace";
import { CREDIT_INTELLIGENCE_ISOLATED_MAILBOX } from "@/types/credit-proposal-workspace";
import type { CreditProposalFollowUpState } from "@/types/credit-proposal-workspace";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { EcwProposalDocumentView } from "./ecw-proposal-document-view";
import { sanitizeLenderExportMarkdown } from "@/lib/chanakya-credit-proposal/lender-proposal-export";
import "@/styles/ecw-proposal-workspace.css";

type LenderOption = { id: string; label: string };
type LenderContact = { id: string; name: string; email?: string | null; enabled?: boolean };
type AttachmentOption = { id: string; displayName: string };

async function apiJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await authenticatedJsonFetch(path, init);
  const payload = (await res.json().catch(() => ({}))) as {
    success?: boolean;
    data?: T;
    error?: { message?: string };
  };
  if (!res.ok) {
    throw new Error(payload.error?.message || `Request failed (${res.status})`);
  }
  return payload.data as T;
}

function currentVersion(workspace: CreditProposalWorkspaceState | null): CreditProposalWorkspaceVersion | null {
  if (!workspace) return null;
  return workspace.versions.find((row) => row.id === workspace.currentVersionId) ?? workspace.versions.at(-1) ?? null;
}

function proposalText(version: CreditProposalWorkspaceVersion | null, draft: ChanakyaCreditProposalDraft | null) {
  return version?.editedFullText || version?.draft.fullText || draft?.fullText || "";
}

function downloadProposalMarkdown(text: string, opportunityRef: string, borrowerName: string) {
  const slug = opportunityRef.replace(/[^\w-]+/g, "_");
  const lenderBody = sanitizeLenderExportMarkdown(text.trim());
  const blob = new Blob([lenderBody], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `Credit-Proposal-${slug}-${borrowerName.replace(/\s+/g, "-")}.md`;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function EcwProposalGenerationPanel({
  opportunityId,
  opportunityNumber,
  borrowerName,
  stated,
  rmNote,
  lenderName,
  lenderContactName,
  lenderSendEnabled,
  documentPresence,
  canGenerate,
  onClose,
  onSent,
}: {
  opportunityId: string;
  opportunityNumber?: string | null;
  borrowerName?: string | null;
  stated: ChanakyaCreditProposalStreamRequest["stated"];
  rmNote?: string | null;
  lenderName?: string | null;
  lenderContactName?: string | null;
  lenderSendEnabled?: boolean;
  documentPresence?: ChanakyaCreditProposalStreamRequest["documentPresence"];
  canGenerate: boolean;
  onClose: () => void;
  onSent?: (message: string) => void;
}) {
  void documentPresence;
  void lenderContactName;
  void lenderSendEnabled;

  const [running, setRunning] = useState(false);
  const [workspace, setWorkspace] = useState<CreditProposalWorkspaceState | null>(null);
  const [draft, setDraft] = useState<ChanakyaCreditProposalDraft | null>(null);
  const [intelligence, setIntelligence] =
    useState<ChanakyaCreditProposalInternalIntelligence | null>(null);
  const [editedText, setEditedText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [internalOpen, setInternalOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [workspaceToast, setWorkspaceToast] = useState<string | null>(null);
  const [lenders, setLenders] = useState<LenderOption[]>([]);
  const [selectedLenderId, setSelectedLenderId] = useState("");
  const [contacts, setContacts] = useState<LenderContact[]>([]);
  const [selectedTo, setSelectedTo] = useState<string[]>([]);
  const [ccText, setCcText] = useState("");
  const [bccText, setBccText] = useState("");
  const [emailSubject, setEmailSubject] = useState("");
  const [emailBody, setEmailBody] = useState("");
  const [attachments, setAttachments] = useState<AttachmentOption[]>([]);
  const [selectedAttachments, setSelectedAttachments] = useState<string[]>([]);
  const [declineReason, setDeclineReason] = useState("");
  const [followUp, setFollowUp] = useState<CreditProposalFollowUpState | null>(null);
  const startedRef = useRef(false);
  const runningRef = useRef(false);
  const documentRef = useRef<HTMLDivElement>(null);

  const displayBorrower = borrowerName?.trim() || "Borrower";
  const displayLender = lenderName?.trim() || "Not selected";
  const version = currentVersion(workspace);
  const sendSubjectDefault = useMemo(() => {
    const ref = opportunityNumber || opportunityId;
    return `Credit Proposal — ${displayBorrower} — ${ref}`;
  }, [displayBorrower, opportunityId, opportunityNumber]);

  const applyWorkspace = useCallback((next: CreditProposalWorkspaceState) => {
    setWorkspace(next);
    setFollowUp(next.followUp ?? null);
    const current = currentVersion(next);
    if (current) {
      setDraft(current.draft);
      setIntelligence(current.intelligence);
      setEditedText(proposalText(current, current.draft));
      setDone(true);
    }
  }, []);

  const loadWorkspace = useCallback(async () => {
    const data = await apiJson<{ workspace: CreditProposalWorkspaceState }>(
      `/api/enterprise-opportunities/${encodeURIComponent(opportunityId)}/credit-proposal`,
    );
    applyWorkspace(data.workspace);
    return data.workspace;
  }, [applyWorkspace, opportunityId]);

  const start = useCallback(async () => {
    if (!canGenerate || !opportunityId || runningRef.current) return;
    runningRef.current = true;
    setRunning(true);
    setDone(false);
    setError(null);
    try {
      const data = await apiJson<{
        workspace: CreditProposalWorkspaceState;
        version: CreditProposalWorkspaceVersion;
      }>(`/api/enterprise-opportunities/${encodeURIComponent(opportunityId)}/credit-proposal/analyze`, {
        method: "POST",
        body: JSON.stringify({
          rmNote: rmNote?.trim() || null,
          lenderName: lenderName?.trim() || null,
          stated: stated ?? null,
        }),
      });
      applyWorkspace(data.workspace);
      setDraft(data.version.draft);
      setIntelligence(data.version.intelligence);
      setEditedText(proposalText(data.version, data.version.draft));
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to analyse authorised documents.");
    } finally {
      runningRef.current = false;
      setRunning(false);
    }
  }, [applyWorkspace, canGenerate, lenderName, opportunityId, rmNote, stated]);

  useEffect(() => {
    if (startedRef.current) return;
    if (!canGenerate || !opportunityId) return;
    startedRef.current = true;
    void (async () => {
      try {
        const existing = await loadWorkspace();
        if (!currentVersion(existing)) {
          await start();
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "Unable to load proposal workspace.");
        await start();
      }
    })();
  }, [canGenerate, loadWorkspace, opportunityId, start]);

  const readiness = intelligence?.readiness;
  const canSend = Boolean(
    version?.status === "approved" &&
      editedText &&
      !running &&
      version.intelligence?.internalAssessment?.readyForLenderSubmission !== false,
  );
  const canDownload = Boolean(editedText);
  const approved = version?.status === "approved";

  const handlePrintPdf = () => {
    document.body.classList.add("ecw-proposal-print-active");
    const cleanup = () => {
      document.body.classList.remove("ecw-proposal-print-active");
    };
    window.addEventListener("afterprint", cleanup, { once: true });
    window.print();
    window.setTimeout(cleanup, 2_000);
  };

  const flash = (message: string) => {
    setWorkspaceToast(message);
    window.setTimeout(() => setWorkspaceToast(null), 3600);
  };

  const saveEdit = async () => {
    if (!version) return;
    const data = await apiJson<{ workspace: CreditProposalWorkspaceState }>(
      `/api/enterprise-opportunities/${encodeURIComponent(opportunityId)}/credit-proposal`,
      {
        method: "PATCH",
        body: JSON.stringify({ versionId: version.id, editedFullText: editedText }),
      },
    );
    applyWorkspace(data.workspace);
    flash("Proposal draft saved.");
  };

  const approve = async () => {
    if (!version) return;
    await saveEdit();
    const data = await apiJson<{ workspace: CreditProposalWorkspaceState }>(
      `/api/enterprise-opportunities/${encodeURIComponent(opportunityId)}/credit-proposal/approve`,
      { method: "POST", body: JSON.stringify({ versionId: version.id }) },
    );
    applyWorkspace(data.workspace);
    flash("Proposal approved. Lender submission still requires confirmation.");
  };

  const copyProposal = async () => {
    if (!editedText) return;
    await navigator.clipboard.writeText(sanitizeLenderExportMarkdown(editedText));
    flash("Proposal copied. Copying does not create a Deal.");
  };

  const openSend = async () => {
    setSendOpen(true);
    setEmailSubject(sendSubjectDefault);
    setEmailBody(sanitizeLenderExportMarkdown(editedText));
    setCcText("");
    setBccText("");
    try {
      const lenderPayload = await apiJson<{ items?: Array<{ id: string; label?: string; displayName?: string }> }>(
        "/api/lender-registry/lenders?pageSize=100",
      );
      const items = (lenderPayload.items ?? []).map((row) => ({
        id: row.id,
        label: row.label || row.displayName || row.id,
      }));
      setLenders(items);
      const preferred =
        items.find((row) => row.label === displayLender)?.id || items[0]?.id || "";
      setSelectedLenderId(preferred);
      const docs = await apiJson<{ items?: Array<{ id: string; displayName: string }> }>(
        `/api/enterprise-transaction-documents?opportunityId=${encodeURIComponent(opportunityId)}`,
      );
      setAttachments((docs.items ?? []).map((row) => ({ id: row.id, displayName: row.displayName })));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load lender recipients.");
    }
  };

  useEffect(() => {
    if (!selectedLenderId) {
      setContacts([]);
      return;
    }
    void apiJson<LenderContact[] | { items?: LenderContact[] }>(
      `/api/lender-registry/lenders/${encodeURIComponent(selectedLenderId)}/contacts`,
    )
      .then((payload) => {
        const rows = Array.isArray(payload) ? payload : payload.items ?? [];
        setContacts(rows.filter((row) => row.enabled !== false && row.email));
        setSelectedTo([]);
      })
      .catch(() => setContacts([]));
  }, [selectedLenderId]);

  const selectedLender = lenders.find((row) => row.id === selectedLenderId);

  const confirmSend = async (externalRecord = false) => {
    if (!selectedLenderId || !selectedTo.length) {
      setError("Select an authorised lender and at least one Contact Registry recipient.");
      return;
    }
    const data = await apiJson<{ submission: { createdDeal: boolean; dealNumber: string | null } }>(
      `/api/enterprise-opportunities/${encodeURIComponent(opportunityId)}/credit-proposal/submit`,
      {
        method: "POST",
        body: JSON.stringify({
          lenderId: selectedLenderId,
          lenderName: selectedLender?.label || displayLender,
          to: selectedTo,
          cc: ccText.split(",").map((v) => v.trim()).filter(Boolean),
          bcc: bccText.split(",").map((v) => v.trim()).filter(Boolean),
          subject: emailSubject,
          textBody: emailBody,
          attachmentDocumentIds: selectedAttachments,
          confirmed: true,
          externalRecord,
        }),
      },
    );
    setSendOpen(false);
    const message = externalRecord
      ? `External lender proposal recorded. Isolated mailbox CC applied. Deal ${data.submission.dealNumber || "linked"}.`
      : `Isolated lender submission recorded for ${selectedLender?.label || displayLender}. No live email was sent. Deal ${data.submission.createdDeal ? "created" : "reused"}${data.submission.dealNumber ? ` (${data.submission.dealNumber})` : ""}.`;
    flash(message);
    onSent?.(message);
    await loadWorkspace();
  };

  const recordDecline = async () => {
    if (!selectedLenderId && !lenders.length) {
      await openSend();
    }
    if (!declineReason.trim()) {
      setError("Enter the lender-specific decline reason.");
      return;
    }
    const lender = selectedLender || lenders[0];
    if (!lender) {
      setError("Select a lender before recording a decline.");
      return;
    }
    await apiJson(
      `/api/enterprise-opportunities/${encodeURIComponent(opportunityId)}/credit-proposal/decline`,
      {
        method: "POST",
        body: JSON.stringify({
          lenderId: lender.id,
          lenderName: lender.label,
          reason: declineReason.trim(),
          dealId: workspace?.submissions.at(-1)?.dealId ?? null,
        }),
      },
    );
    setDeclineReason("");
    flash("Lender decline recorded. Parent Opportunity was not closed.");
    await loadWorkspace();
  };

  const confirmRecommendation = async (recommendationId: string) => {
    await apiJson(
      `/api/enterprise-opportunities/${encodeURIComponent(opportunityId)}/credit-proposal/confirm-lifecycle`,
      { method: "POST", body: JSON.stringify({ recommendationId }) },
    );
    flash("Lifecycle recommendation confirmed. No automatic Opportunity close was applied.");
    await loadWorkspace();
  };

  return (
    <div
      className="flex h-full min-h-[min(78vh,860px)] min-w-0 flex-col overflow-x-hidden bg-muted/10 lg:min-h-[min(82vh,920px)]"
      data-sprint={CHANAKYA_CREDIT_PROPOSAL_SPRINT}
      data-proposal-sprint="CO-CHANAKYA-028"
      data-workspace="proposal"
      data-proposal-viewport-share="70"
      data-read-only="false"
    >
      <div
        className="sticky top-0 z-20 flex flex-wrap items-center gap-2 border-b border-border/60 bg-background/95 px-3 py-2 backdrop-blur-sm sm:px-4 print:hidden"
        data-proposal-action-bar="true"
      >
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-teal-700 dark:text-teal-300">
            <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden />
            Proposal Workspace
          </p>
          <p className="truncate text-[11px] text-muted-foreground">
            {opportunityNumber || opportunityId} · {displayBorrower}
            {version ? ` · v${version.versionNumber} · ${version.status}` : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            className="h-8 gap-1.5 text-xs"
            disabled={!canSend}
            onClick={() => void openSend()}
            data-proposal-action="send-to-lender"
          >
            <SendHorizonal className="h-3.5 w-3.5" />
            Send to Lender
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="h-8 gap-1.5 text-xs"
            disabled={!canDownload}
            onClick={() => void copyProposal()}
            data-proposal-action="copy-proposal"
          >
            <Copy className="h-3.5 w-3.5" />
            Copy Proposal
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="h-8 gap-1.5 text-xs"
            disabled={!canDownload}
            onClick={() => downloadProposalMarkdown(editedText, opportunityNumber || opportunityId, displayBorrower)}
          >
            <Download className="h-3.5 w-3.5" />
            Download
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="h-8 gap-1.5 text-xs"
            disabled={!canDownload}
            onClick={handlePrintPdf}
          >
            <Printer className="h-3.5 w-3.5" />
            Print / PDF
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 gap-1.5 text-xs"
            disabled={!editedText}
            onClick={() => setPreviewOpen(true)}
          >
            <Eye className="h-3.5 w-3.5" />
            Preview
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 text-xs"
            disabled={!version || approved || running}
            onClick={() => void saveEdit()}
          >
            Save draft
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 text-xs"
            disabled={!version || approved || running}
            onClick={() => void approve()}
            data-proposal-action="approve"
          >
            Approve
          </Button>
          {!running && (done || error) ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 text-xs"
              disabled={!canGenerate}
              onClick={() => {
                startedRef.current = false;
                void start();
              }}
              data-proposal-action="reanalyse"
            >
              Re-analyse
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-8 gap-1 text-xs text-muted-foreground"
            onClick={() => setInternalOpen((v) => !v)}
          >
            Internal review
            <ChevronDown
              className={cn("h-3.5 w-3.5 transition-transform", internalOpen && "rotate-180")}
            />
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 gap-1 text-xs"
            onClick={onClose}
          >
            <X className="h-3.5 w-3.5" />
            Close
          </Button>
        </div>
      </div>

      {workspaceToast ? (
        <div
          className="border-b border-teal-500/25 bg-teal-500/10 px-4 py-1.5 text-[11px] text-teal-950 dark:text-teal-100 print:hidden"
          data-proposal-workspace-toast="true"
        >
          {workspaceToast}
        </div>
      ) : null}

      {running ? (
        <div className="flex items-center gap-2 border-b border-border/40 bg-teal-500/5 px-4 py-1.5 text-[11px] text-muted-foreground print:hidden">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-700" />
          <span>Analysing authorised uploaded documents…</span>
        </div>
      ) : null}

      {error ? (
        <div className="border-b border-rose-500/30 bg-rose-500/5 px-4 py-2 text-sm text-rose-700 dark:text-rose-300 print:hidden">
          {error}
        </div>
      ) : null}

      {workspace?.versions.length ? (
        <div className="flex flex-wrap gap-2 border-b border-border/40 px-4 py-2 text-[11px] print:hidden">
          {workspace.versions.map((row) => (
            <button
              key={row.id}
              type="button"
              className={cn(
                "rounded-md border px-2 py-1",
                row.id === workspace.currentVersionId
                  ? "border-teal-600 bg-teal-500/10"
                  : "border-border/60",
              )}
              onClick={() => {
                setWorkspace({ ...workspace, currentVersionId: row.id });
                setDraft(row.draft);
                setIntelligence(row.intelligence);
                setEditedText(proposalText(row, row.draft));
              }}
            >
              v{row.versionNumber} · {row.status} · {row.analysisMode}
              {row.aiTrace?.totalTokens
                ? ` · ${row.aiTrace.totalTokens} tokens`
                : row.aiTrace?.failureClass
                  ? ` · ${row.aiTrace.failureClass}`
                  : ""}
            </button>
          ))}
        </div>
      ) : null}

      <div
        ref={documentRef}
        className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden bg-gradient-to-b from-muted/20 to-background px-2 py-4 sm:px-4 sm:py-6 lg:px-6 print:overflow-visible print:bg-white print:p-0"
        data-proposal-document-canvas="true"
      >
        <EcwProposalDocumentView
          draft={draft}
          streamText={editedText}
          streaming={running}
          borrowerName={displayBorrower}
        />
        <label className="mt-4 block print:hidden">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            Editable draft
          </span>
          <textarea
            className="mt-1 min-h-[180px] w-full rounded-md border border-border/70 bg-background p-3 text-xs"
            value={editedText}
            disabled={approved || running}
            onChange={(event) => setEditedText(event.target.value)}
            data-proposal-editor="true"
          />
        </label>
      </div>

      {internalOpen ? (
        <div
          className="max-h-[34vh] shrink-0 overflow-y-auto border-t border-amber-500/20 bg-amber-500/5 px-4 py-3 print:hidden"
          data-print-exclude="true"
          data-proposal-internal-only="true"
        >
          <p className="text-[10px] font-semibold uppercase tracking-wide text-amber-900 dark:text-amber-200">
            Internal review only — not included in lender proposal
          </p>
          {readiness ? (
            <p className="mt-2 text-sm font-semibold">
              {CHANAKYA_EVIDENCE_VISIBILITY_LABEL[readiness.overall]}
            </p>
          ) : null}
          {intelligence?.internalAssessment ? (
            <div className="mt-3 space-y-2 text-[11px]" data-proposal-internal-assessment="true">
              <p className="font-semibold">{intelligence.internalAssessment.readinessSummary}</p>
              {intelligence.internalAssessment.dataInconsistencies.length ? (
                <div>
                  <p className="font-semibold">Data inconsistencies</p>
                  <ul className="mt-1 list-disc pl-4">
                    {intelligence.internalAssessment.dataInconsistencies.map((row) => (
                      <li key={row}>{row}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {intelligence.internalAssessment.missingDocuments.length ? (
                <div>
                  <p className="font-semibold">Missing documents</p>
                  <ul className="mt-1 list-disc pl-4">
                    {intelligence.internalAssessment.missingDocuments.map((row) => (
                      <li key={row}>{row}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {intelligence.internalAssessment.unsupportedFinancialConclusions.length ? (
                <div>
                  <p className="font-semibold">Unsupported conclusions</p>
                  <ul className="mt-1 list-disc pl-4">
                    {intelligence.internalAssessment.unsupportedFinancialConclusions.map((row) => (
                      <li key={row}>{row}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {intelligence.internalAssessment.mandatoryVerificationRequirements.length ? (
                <div>
                  <p className="font-semibold">Mandatory verification</p>
                  <ul className="mt-1 list-disc pl-4">
                    {intelligence.internalAssessment.mandatoryVerificationRequirements.map((row) => (
                      <li key={row}>{row}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {intelligence.internalAssessment.creditConcerns.length ? (
                <div>
                  <p className="font-semibold">Credit concerns</p>
                  <ul className="mt-1 list-disc pl-4">
                    {intelligence.internalAssessment.creditConcerns.map((row) => (
                      <li key={row}>{row}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {intelligence.internalAssessment.recommendedNextActions.length ? (
                <div>
                  <p className="font-semibold">Recommended next actions</p>
                  <ul className="mt-1 list-disc pl-4">
                    {intelligence.internalAssessment.recommendedNextActions.map((row) => (
                      <li key={row}>{row}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {intelligence.internalAssessment.sourceEvidence.length ? (
                <div>
                  <p className="font-semibold">Source evidence</p>
                  <ul className="mt-1 list-disc pl-4">
                    {intelligence.internalAssessment.sourceEvidence.map((row) => (
                      <li key={`${row.label}-${row.source}`}>
                        {row.label}: {row.value} · {row.source}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : null}
          {version?.sourceDocuments.length ? (
            <ul className="mt-2 space-y-1">
              {version.sourceDocuments.map((doc) => (
                <li key={doc.documentId} className="text-[10px] text-muted-foreground">
                  {doc.displayName} · {doc.readingStatus} · binary={doc.hasBinary ? "yes" : "no"}
                </li>
              ))}
            </ul>
          ) : null}
          {version?.recommendationSummary ? (
            <p className="mt-2 text-[10px] text-muted-foreground">{version.recommendationSummary}</p>
          ) : null}
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <label className="text-[10px]">
              Decline reason
              <input
                className="mt-1 block h-8 w-64 rounded-md border border-border/70 bg-background px-2"
                value={declineReason}
                onChange={(event) => setDeclineReason(event.target.value)}
              />
            </label>
            <Button type="button" size="sm" variant="outline" className="h-8 text-xs" onClick={() => void recordDecline()}>
              Record lender decline
            </Button>
          </div>
          {followUp?.awaitingLenderResponse ? (
            <p className="mt-2 text-[10px] text-muted-foreground">
              Awaiting lender response
              {followUp.overdue ? " · Overdue" : ""}.
            </p>
          ) : null}
          {workspace?.lifecycleRecommendations.length ? (
            <ul className="mt-3 space-y-2">
              {workspace.lifecycleRecommendations.map((row) => (
                <li key={row.id} className="rounded-md border border-border/60 bg-background/80 p-2 text-[10px]">
                  <p>{row.summary}</p>
                  <p className="text-muted-foreground">{row.recommendedAction}</p>
                  {row.suggestedFollowUpBody ? (
                    <p className="mt-1 text-muted-foreground">
                      Suggested follow-up (employee approval required): {row.suggestedFollowUpSubject} —{" "}
                      {row.suggestedFollowUpBody}
                    </p>
                  ) : null}
                  {row.material && !row.confirmedAt ? (
                    <Button
                      type="button"
                      size="sm"
                      className="mt-1 h-7 text-[10px]"
                      onClick={() => void confirmRecommendation(row.id)}
                    >
                      Confirm lifecycle change
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
          <p className="mt-2 text-[9px] text-muted-foreground">
            Forbidden: {CHANAKYA_CREDIT_PROPOSAL_BOUNDARY.mustNot.slice(0, 3).join(", ")}…
          </p>
        </div>
      ) : null}

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent
          className="flex max-h-[90vh] max-w-4xl flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl print:hidden"
          data-print-exclude="true"
        >
          <DialogHeader className="border-b border-border/60 px-4 py-3">
            <DialogTitle className="text-base">Proposal preview</DialogTitle>
            <DialogDescription className="text-xs">
              Lender-facing content only — internal recommendations are excluded.
            </DialogDescription>
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto bg-muted/20 p-4">
            <pre className="whitespace-pre-wrap text-xs">{sanitizeLenderExportMarkdown(editedText)}</pre>
          </div>
          <DialogFooter className="border-t border-border/60 px-4 py-3">
            <Button type="button" variant="outline" size="sm" onClick={() => setPreviewOpen(false)}>
              Close preview
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={sendOpen} onOpenChange={setSendOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg print:hidden" data-print-exclude="true">
          <DialogHeader>
            <DialogTitle className="text-sm">Send proposal to lender</DialogTitle>
            <DialogDescription className="text-xs">
              Isolated certification transport only. Confirm recipients, CC/BCC, and attachments before recording submission.
              Isolated mailbox {CREDIT_INTELLIGENCE_ISOLATED_MAILBOX} is added automatically. No live lender email is sent.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 text-xs">
            <label className="block">
              Lender
              <select
                className="mt-1 h-8 w-full rounded-md border border-border/70 bg-background px-2"
                value={selectedLenderId}
                onChange={(event) => setSelectedLenderId(event.target.value)}
              >
                {lenders.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.label}
                  </option>
                ))}
              </select>
            </label>
            <div>
              <p className="mb-1">Authorised Contact Registry recipients</p>
              {contacts.length ? (
                contacts.map((row) => (
                  <label key={row.id} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={selectedTo.includes(String(row.email))}
                      onChange={(event) => {
                        const email = String(row.email);
                        setSelectedTo((prev) =>
                          event.target.checked ? [...prev, email] : prev.filter((item) => item !== email),
                        );
                      }}
                    />
                    {row.name}
                    {row.email ? ` · ${row.email}` : ""}
                  </label>
                ))
              ) : (
                <p className="text-muted-foreground">No authorised lender contacts with email are available.</p>
              )}
            </div>
            <label className="block">
              CC
              <input
                className="mt-1 h-8 w-full rounded-md border border-border/70 bg-background px-2"
                value={ccText}
                onChange={(event) => setCcText(event.target.value)}
                placeholder="Comma-separated Contact Registry emails"
              />
            </label>
            <label className="block">
              BCC
              <input
                className="mt-1 h-8 w-full rounded-md border border-border/70 bg-background px-2"
                value={bccText}
                onChange={(event) => setBccText(event.target.value)}
              />
            </label>
            <label className="block">
              Subject
              <input
                className="mt-1 h-8 w-full rounded-md border border-border/70 bg-background px-2"
                value={emailSubject}
                onChange={(event) => setEmailSubject(event.target.value)}
              />
            </label>
            <label className="block">
              Message
              <textarea
                className="mt-1 min-h-[120px] w-full rounded-md border border-border/70 bg-background p-2"
                value={emailBody}
                onChange={(event) => setEmailBody(event.target.value)}
              />
            </label>
            <div>
              <p className="mb-1">Attachments</p>
              {attachments.map((row) => (
                <label key={row.id} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={selectedAttachments.includes(row.id)}
                    onChange={(event) => {
                      setSelectedAttachments((prev) =>
                        event.target.checked ? [...prev, row.id] : prev.filter((item) => item !== row.id),
                      );
                    }}
                  />
                  {row.displayName}
                </label>
              ))}
            </div>
            <div className="rounded-md border border-border/60 bg-muted/20 p-2">
              <p className="font-medium">Preview</p>
              <p>To: {selectedTo.join(", ") || "None selected"}</p>
              <p>
                CC: {[ccText, CREDIT_INTELLIGENCE_ISOLATED_MAILBOX].filter(Boolean).join(", ")}
              </p>
              <p>BCC: {bccText || "None"}</p>
              <p>Attachments: {selectedAttachments.length}</p>
              <p>Subject: {emailSubject}</p>
              <pre className="mt-2 max-h-32 overflow-y-auto whitespace-pre-wrap text-[10px]">{emailBody}</pre>
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" size="sm" onClick={() => setSendOpen(false)}>
              Cancel
            </Button>
            <Button type="button" variant="secondary" size="sm" onClick={() => void confirmSend(true)}>
              Record external send
            </Button>
            <Button type="button" size="sm" disabled={!canSend} onClick={() => void confirmSend(false)}>
              Confirm send to lender
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
