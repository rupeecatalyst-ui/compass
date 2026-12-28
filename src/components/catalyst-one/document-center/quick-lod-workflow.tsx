"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, FileText, Mail, Printer, Sparkles } from "lucide-react";
import { getEcmMasterLabel } from "@/constants/enterprise-contact-master";
import {
  PROGRAMME_LEGAL_CONSTITUTIONS,
} from "@/constants/product-programme-operations/controlled-masters";
import {
  DOCUMENT_REQUEST_EMAIL_SUBJECT,
  buildDocumentRequestEmailBody,
} from "@/constants/document-requests";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  enterpriseOpportunityApiClient,
  type EnterpriseOpportunityApiRecord,
} from "@/lib/enterprise-opportunity/opportunity-api-client";
import {
  buildCustomerUploadPortalPath,
  createOrRegenerateUploadSession,
  generateAndPersistLodAuthoritative,
  getDocumentRequestState,
  recordDocumentRequestCommunication,
} from "@/lib/document-requests/store";
import {
  previewDocumentRequestOperationalEmail,
  sendDocumentRequestOperationalEmail,
} from "@/lib/document-requests/operational-email-api";
import {
  buildQuickLodPdfBytes,
  deriveMandatoryLodCompletion,
  downloadQuickLodPdf,
  groupQuickLodItems,
  isStagingQuickLodHost,
  type QuickLodRow,
} from "@/lib/document-center/quick-lod";
import { cn } from "@/lib/utils";
import type { DocumentRequestItemState } from "@/types/document-requests";
import type { EnterpriseDocumentMasterRecord } from "@/types/enterprise-document-master";
import type { LoanFile } from "@/types/catalyst-one";
import type { LoanParticipant } from "@/types/loan-participant";

const CONSTITUTION_OPTIONS = PROGRAMME_LEGAL_CONSTITUTIONS.filter(
  (option) => option.id !== "individual",
);

function borrowerProfileLabel(employmentType?: string | null, kind?: string | null): string {
  if (kind === "company") return "Company";
  const value = (employmentType || "").toLowerCase();
  if (!value) return "Not specified";
  if (value.includes("self") || value.includes("business") || value.includes("professional")) {
    return "Self-employed";
  }
  return "Salaried";
}

function needsConstitution(profile: string): boolean {
  return profile === "Self-employed" || profile === "Company";
}

function constitutionLabel(value?: string | null): string {
  const raw = (value || "").trim();
  if (!raw) return "Not specified";
  return (
    PROGRAMME_LEGAL_CONSTITUTIONS.find((option) => option.id === raw)?.label ||
    getEcmMasterLabel("constitution", raw) ||
    raw
  );
}

export function QuickLodWorkflow({
  opportunityId,
  file,
  participants,
  persistedItems,
  masterRecords,
  actorName,
  onLodItems,
  onNotice,
}: {
  opportunityId: string;
  file: LoanFile;
  participants: LoanParticipant[];
  persistedItems: DocumentRequestItemState[] | null;
  masterRecords: EnterpriseDocumentMasterRecord[];
  actorName: string;
  onLodItems: (items: DocumentRequestItemState[]) => void;
  onNotice: (message: string) => void;
}) {
  const [opportunity, setOpportunity] = useState<EnterpriseOpportunityApiRecord | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [constitution, setConstitution] = useState("");
  const [emailPreview, setEmailPreview] = useState<{
    to: string[];
    cc: string[];
    sender: string;
    subject: string;
    body: string;
    alreadySent: boolean;
  } | null>(null);
  const [duplicateAck, setDuplicateAck] = useState(false);

  const lodLoading = persistedItems === null;
  const hasLod = Boolean(persistedItems?.length);
  const profile = borrowerProfileLabel(
    opportunity?.employmentTypeCode || file.employmentType,
    opportunity?.primaryBorrowerKind,
  );
  const showConstitution = needsConstitution(profile);
  const customerName =
    opportunity?.primaryContactName || file.customerName || "Customer";
  const opportunityReference =
    opportunity?.opportunityNumber ||
    (file as { opportunityNumber?: string }).opportunityNumber ||
    file.fileNumber ||
    opportunityId;
  const productLabel =
    opportunity?.productLabel || file.loanProduct || "Not specified";
  const rows = useMemo(
    () =>
      groupQuickLodItems({
        items: persistedItems ?? [],
        masterRecords,
        participants,
        primaryBorrowerKind: opportunity?.primaryBorrowerKind,
      }),
    [persistedItems, masterRecords, participants, opportunity?.primaryBorrowerKind],
  );
  const completion = deriveMandatoryLodCompletion(persistedItems ?? []);
  const individualCount = participants.filter((row) => row.entityType !== "company").length || 1;

  useEffect(() => {
    if (!opportunityId) return;
    let cancelled = false;
    void enterpriseOpportunityApiClient.getOpportunity(opportunityId).then((row) => {
      if (cancelled) return;
      setOpportunity(row);
      setConstitution(row.borrowerLegalConstitution || "");
    }).catch(() => {
      if (!cancelled) setOpportunity(null);
    });
    return () => {
      cancelled = true;
    };
  }, [opportunityId]);

  const generateLod = useCallback(
    async (regenerate: boolean) => {
      setBusy(true);
      setError(null);
      try {
        if (showConstitution && constitution && constitution !== opportunity?.borrowerLegalConstitution) {
          const updated = await enterpriseOpportunityApiClient.updateOpportunity(opportunityId, {
            borrowerLegalConstitution: constitution,
            rowVersion: opportunity?.rowVersion,
          });
          setOpportunity(updated);
        }
        const next = await generateAndPersistLodAuthoritative({
          opportunityId,
          regenerate,
        });
        onLodItems(next.lodItems);
        setConfirmOpen(false);
        setPreviewOpen(true);
        onNotice(regenerate ? "List of Documents revised." : "List of Documents generated.");
      } catch (err) {
        setError(err instanceof Error ? err.message : "The List of Documents could not be generated.");
      } finally {
        setBusy(false);
      }
    },
    [
      constitution,
      onLodItems,
      onNotice,
      opportunity?.borrowerLegalConstitution,
      opportunity?.rowVersion,
      opportunityId,
      showConstitution,
    ],
  );

  const openExisting = () => {
    if (hasLod) setPreviewOpen(true);
    else setConfirmOpen(true);
  };

  const prepareEmail = async () => {
    setBusy(true);
    setError(null);
    try {
      const preview = await previewDocumentRequestOperationalEmail(opportunityId);
      const state = getDocumentRequestState(opportunityId);
      const session =
        state.uploadSession?.token
          ? state.uploadSession
          : createOrRegenerateUploadSession({
              opportunityId,
              opportunityReference,
              customerName,
              loanProduct: productLabel,
              borrowerTypeLabel: profile,
              constitutionLabel: constitutionLabel(constitution || opportunity?.borrowerLegalConstitution),
              actor: actorName,
            }).uploadSession;
      const uploadUrl = `${window.location.origin}${buildCustomerUploadPortalPath(session?.token || "")}`;
      const subject = DOCUMENT_REQUEST_EMAIL_SUBJECT.replace("{{Loan Product}}", productLabel);
      const body = `${rows
        .map((row, index) => `${index + 1}. [${row.classification}] ${row.item.label}`)
        .join("\n")}\n\n${buildDocumentRequestEmailBody({
        customerName,
        loanProduct: productLabel,
        borrowerType: profile,
        constitution: constitutionLabel(constitution || opportunity?.borrowerLegalConstitution),
        opportunityReference,
        uploadUrl,
      })}`;
      const alreadySent =
        Boolean(preview.alreadySent) ||
        state.communications.some((event) => event.kind === "email_sent");
      setDuplicateAck(false);
      setEmailPreview({
        to: preview.recipientResolution.ok ? preview.recipientResolution.to : [],
        cc: preview.recipientResolution.ok ? preview.recipientResolution.cc : [],
        sender: preview.sender?.senderEmail || "Approved Connect sender",
        subject,
        body,
        alreadySent,
      });
      if (!preview.recipientResolution.ok) {
        setError(preview.recipientResolution.message || "Customer email could not be resolved.");
      }
      setEmailOpen(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Email preview failed.");
    } finally {
      setBusy(false);
    }
  };

  const sendEmail = async () => {
    if (!emailPreview) return;
    if (emailPreview.alreadySent && !duplicateAck) {
      setError("This List of Documents was already emailed. Confirm to send again.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const state = getDocumentRequestState(opportunityId);
      const token = state.uploadSession?.token;
      if (!token) throw new Error("Secure upload link is required before email.");
      const result = await sendDocumentRequestOperationalEmail({
        opportunityId,
        uploadUrl: `${window.location.origin}${buildCustomerUploadPortalPath(token)}`,
        customerDisplayName: customerName,
        loanProduct: productLabel,
        borrowerType: profile,
        constitution: constitutionLabel(constitution || opportunity?.borrowerLegalConstitution),
        opportunityReference,
        documentSummary: rows
          .map((row, index) => `${index + 1}. [${row.classification}] ${row.item.label}`)
          .join("\n"),
        sourceEventId: `quick-lod:${opportunityId}:${state.activeLodVersionId || "v1"}:${emailPreview.alreadySent && duplicateAck ? "resend" : "first"}`,
        confirmResend: Boolean(emailPreview.alreadySent && duplicateAck),
      });
      recordDocumentRequestCommunication(
        opportunityId,
        result.ok ? "email_sent" : "email_failed",
        actorName,
        result.message,
        opportunityReference,
        { timelineEmit: "edc-only", sourceEventId: result.sourceEventId },
      );
      if (!result.ok) throw new Error(result.message);
      setEmailOpen(false);
      onNotice(
        isStagingQuickLodHost()
          ? "LOD email captured on the isolated staging transport. Live customer mail was not sent."
          : "LOD email sent to the customer.",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Email could not be sent.");
    } finally {
      setBusy(false);
    }
  };

  const downloadPdf = () => {
    downloadQuickLodPdf(
      `${opportunityReference}-LOD.pdf`,
      buildQuickLodPdfBytes({
        customerName,
        opportunityReference,
        productLabel,
        applicantProfile: profile,
        constitutionLabel: showConstitution
          ? constitutionLabel(constitution || opportunity?.borrowerLegalConstitution)
          : "Not applicable",
        rows,
      }),
    );
  };

  return (
    <>
      <section
        data-surface="quick-lod-panel"
        className={cn(
          "rounded-2xl border px-4 py-4 shadow-sm transition-all",
          hasLod || lodLoading
            ? "border-teal-500/25 bg-teal-500/5"
            : "quick-lod-attention border-teal-400/50 bg-gradient-to-r from-teal-600/20 via-teal-500/10 to-cyan-500/10",
        )}
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-teal-700 dark:text-teal-200">
              First required action
            </p>
            <h2 className="mt-1 text-base font-semibold text-foreground">
              {lodLoading
                ? "Checking the List of Documents"
                : hasLod
                  ? "List of Documents is ready"
                  : "Generate the List of Documents"}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {lodLoading
                ? "Retrieving any List of Documents already saved for this Opportunity."
                : hasLod
                  ? `Review ${persistedItems?.length ?? 0} required documents, email the customer, then collect uploads. Mandatory completion ${completion.mandatoryComplete}/${completion.mandatoryTotal}.`
                  : "Confirm the applicant details, generate the LOD, review it, and email the customer before collecting documents."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {lodLoading ? (
              <p className="text-sm text-muted-foreground">Loading…</p>
            ) : hasLod ? (
              <>
                <Button type="button" className="h-10 bg-teal-600 text-white hover:bg-teal-500" onClick={openExisting}>
                  <FileText className="h-4 w-4" />
                  View LOD
                </Button>
                <Button type="button" variant="outline" className="h-10" onClick={() => void prepareEmail()} disabled={busy}>
                  <Mail className="h-4 w-4" />
                  Send LOD
                </Button>
                <Button type="button" variant="ghost" className="h-10" onClick={() => setConfirmOpen(true)}>
                  Revise LOD
                </Button>
              </>
            ) : (
              <Button
                type="button"
                className="h-11 bg-teal-600 px-5 text-sm font-semibold text-white hover:bg-teal-500"
                onClick={() => setConfirmOpen(true)}
              >
                <Sparkles className="h-4 w-4" />
                Generate Quick LOD
              </Button>
            )}
          </div>
        </div>
      </section>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{hasLod ? "Revise List of Documents" : "Confirm applicant details"}</DialogTitle>
            <DialogDescription>
              Available Opportunity information is already filled in. Confirm the details used by the document rules.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <Fact label="Loan product" value={productLabel} />
            <Fact label="Applicant profile" value={profile} />
            <Fact label="Individual applicants" value={String(individualCount)} />
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Applicants</p>
              <ul className="mt-1 space-y-1">
                {participants.map((participant) => (
                  <li key={participant.id} className="rounded-lg border border-border/60 px-2.5 py-1.5">
                    {participant.name} · {participant.role || participant.entityType}
                  </li>
                ))}
              </ul>
            </div>
            {showConstitution ? (
              <div>
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Business constitution
                </p>
                <Select value={constitution || undefined} onValueChange={setConstitution}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select constitution" />
                  </SelectTrigger>
                  <SelectContent>
                    {CONSTITUTION_OPTIONS.map((option) => (
                      <SelectItem key={option.id} value={option.id}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <Fact label="Business constitution" value="Not applicable for a salaried applicant" />
            )}
            {error ? <p className="text-sm text-rose-600">{error}</p> : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={busy || (showConstitution && !constitution && !hasLod)}
              onClick={() => void generateLod(hasLod)}
            >
              {busy ? "Generating…" : hasLod ? "Revise LOD" : "Generate LOD"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-2xl" data-surface="quick-lod-preview">
          <DialogHeader>
            <DialogTitle>List of Documents</DialogTitle>
            <DialogDescription>
              {customerName} · {opportunityReference} · {productLabel}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div className="grid gap-2 sm:grid-cols-2">
              <Fact label="Applicant profile" value={profile} />
              <Fact
                label="Business constitution"
                value={
                  showConstitution
                    ? constitutionLabel(constitution || opportunity?.borrowerLegalConstitution)
                    : "Not applicable"
                }
              />
            </div>
            <QuickLodPreviewGroups rows={rows} />
          </div>
          <DialogFooter className="flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => setPreviewOpen(false)}>
              Close
            </Button>
            <Button type="button" variant="outline" onClick={downloadPdf}>
              <Download className="h-4 w-4" />
              Download PDF
            </Button>
            <Button type="button" variant="outline" onClick={() => window.print()}>
              <Printer className="h-4 w-4" />
              Print
            </Button>
            <Button type="button" onClick={() => void prepareEmail()} disabled={busy}>
              <Mail className="h-4 w-4" />
              Send LOD by Email
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={emailOpen} onOpenChange={setEmailOpen}>
        <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-xl" data-surface="quick-lod-email-preview">
          <DialogHeader>
            <DialogTitle>Review LOD email</DialogTitle>
            <DialogDescription>
              Confirm recipient details and the message before sending. Staging uses isolated transport only.
            </DialogDescription>
          </DialogHeader>
          {emailPreview ? (
            <div className="space-y-2 text-sm">
              <Fact label="From" value={emailPreview.sender} />
              <Fact label="To" value={emailPreview.to.join(", ") || opportunity?.primaryContactEmail || "Unresolved"} />
              <Fact label="CC" value={emailPreview.cc.join(", ") || "None"} />
              <Fact label="Subject" value={emailPreview.subject} />
              <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-lg border border-border/70 bg-muted/20 p-3 text-xs">
                {emailPreview.body}
              </pre>
              {emailPreview.alreadySent ? (
                <label className="flex items-start gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={duplicateAck}
                    onChange={(event) => setDuplicateAck(event.target.checked)}
                  />
                  This LOD was already emailed. Send again only if required.
                </label>
              ) : null}
            </div>
          ) : null}
          {error ? <p className="text-sm text-rose-600">{error}</p> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setEmailOpen(false)}>
              Cancel
            </Button>
            <Button type="button" disabled={busy || !emailPreview?.to.length} onClick={() => void sendEmail()}>
              {busy ? "Sending…" : "Send LOD email"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="text-sm text-foreground">{value}</p>
    </div>
  );
}

function QuickLodPreviewGroups({ rows }: { rows: QuickLodRow[] }) {
  const groups = ["company", "applicant", "shared", "transaction"] as const;
  return (
    <div className="space-y-3">
      {groups.map((groupId) => {
        const groupRows = rows.filter((row) => row.groupId === groupId);
        if (!groupRows.length) return null;
        return (
          <section key={groupId} className="rounded-xl border border-border/70">
            <p className="border-b border-border/60 px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-teal-700 dark:text-teal-300">
              {groupRows[0]?.groupLabel}
            </p>
            <ul className="divide-y divide-border/50">
              {groupRows.map((row) => (
                <li key={row.item.requestRef || row.item.typeRef} className="flex items-start justify-between gap-3 px-3 py-2">
                  <div>
                    <p className="font-medium">{row.item.label}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {row.ownerLabel} · {row.classification}
                    </p>
                  </div>
                  <span className="text-[11px] font-semibold">{row.statusLabel}</span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
