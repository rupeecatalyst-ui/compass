"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Copy, Download, FileText, Mail, Plus, Printer, Sparkles } from "lucide-react";
import { getEcmMasterLabel } from "@/constants/enterprise-contact-master";
import {
  PROGRAMME_EMPLOYMENT_TYPES,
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
import { Input } from "@/components/ui/input";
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
import { ecmApiClient } from "@/lib/enterprise-persistence/ecm-api-client";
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
  emptyQuickLodOverlay,
  governedDocumentPeriod,
  isDurationDocument,
  periodFromLabel,
  readQuickLodOverlay,
  type QuickLodCustomDocument,
  type QuickLodOverlay,
} from "@/lib/document-center/quick-lod-decisions";
import {
  buildQuickLodPdfBytes,
  customerFacingQuickLodRows,
  deriveMandatoryLodCompletion,
  downloadQuickLodPdf,
  formatQuickLodPlainText,
  groupQuickLodItems,
  isStagingQuickLodHost,
  type QuickLodRow,
} from "@/lib/document-center/quick-lod";
import { createParticipantId } from "@/lib/loan-participants";
import {
  buildLendingExtensionWithParticipants,
  readOpportunityParticipantsFromExtension,
} from "@/lib/lead-opportunity-journey/opportunity-loan-structure";
import { cn } from "@/lib/utils";
import type { DocumentRequestItemState } from "@/types/document-requests";
import type { EnterpriseDocumentMasterRecord } from "@/types/enterprise-document-master";
import type { LoanFile } from "@/types/catalyst-one";
import {
  LOAN_PARTICIPANT_ROLE_LABELS,
  MAX_LOAN_PARTICIPANTS,
  type LoanParticipant,
  type LoanParticipantRole,
} from "@/types/loan-participant";

const CONSTITUTION_OPTIONS = PROGRAMME_LEGAL_CONSTITUTIONS.filter(
  (option) => option.id !== "individual",
);
const EMPLOYMENT_OPTIONS = PROGRAMME_EMPLOYMENT_TYPES.filter((option) => option.id !== "not_applicable");
const ADDITIONAL_ROLES: LoanParticipantRole[] = ["co_applicant", "guarantor", "income_contributor"];

function employmentLabel(value?: string | null): string {
  const raw = (value || "").trim();
  if (!raw) return "Not specified";
  return PROGRAMME_EMPLOYMENT_TYPES.find((option) => option.id === raw)?.label || raw;
}

function needsConstitution(profile?: string | null, kind?: string | null): boolean {
  if (kind === "company") return true;
  const value = (profile || "").toLowerCase();
  return value.includes("self") || value.includes("business") || value.includes("professional");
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

function requestRefOf(item: DocumentRequestItemState): string {
  return item.requestRef || item.typeRef;
}

function overlayFromDraft(input: {
  items: DocumentRequestItemState[];
  included: Record<string, boolean>;
  reasons: Record<string, string>;
  periods: Record<string, string>;
  customDocuments: QuickLodCustomDocument[];
  actor: string;
}): QuickLodOverlay {
  const now = new Date().toISOString();
  const exclusions = input.items
    .filter((item) => input.included[requestRefOf(item)] === false)
    .map((item) => ({
      requestRef: requestRefOf(item),
      reason: (input.reasons[requestRefOf(item)] || "").trim() || "Excluded from the customer-facing List of Documents for this case.",
      actor: input.actor,
      at: now,
    }));
  const periods = Object.entries(input.periods)
    .filter(([, period]) => period.trim())
    .map(([requestRef, period]) => ({
      requestRef,
      period: period.trim(),
      actor: input.actor,
      at: now,
    }));
  const customDocuments = input.customDocuments.map((doc) => ({
    ...doc,
    period: input.periods[doc.requestRef] || doc.period,
    excluded: input.included[doc.requestRef] === false,
    exclusionReason:
      input.included[doc.requestRef] === false
        ? input.reasons[doc.requestRef] || doc.exclusionReason
        : undefined,
  }));
  return {
    ...emptyQuickLodOverlay(input.actor),
    exclusions,
    periods,
    customDocuments,
  };
}

export function QuickLodWorkflow({
  opportunityId,
  file,
  participants,
  persistedItems,
  masterRecords,
  actorName,
  onLodItems,
  onParticipants,
  onNotice,
}: {
  opportunityId: string;
  file: LoanFile;
  participants: LoanParticipant[];
  persistedItems: DocumentRequestItemState[] | null;
  masterRecords: EnterpriseDocumentMasterRecord[];
  actorName: string;
  onLodItems: (items: DocumentRequestItemState[]) => void;
  onParticipants?: (participants: LoanParticipant[]) => void;
  onNotice: (message: string) => void;
}) {
  const [opportunity, setOpportunity] = useState<EnterpriseOpportunityApiRecord | null>(null);
  const opportunityRef = useRef<EnterpriseOpportunityApiRecord | null>(null);
  const lodOverlayRef = useRef<QuickLodOverlay | null>(null);
  const lodParticipantsRef = useRef<LoanParticipant[]>([]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copyNotice, setCopyNotice] = useState<string | null>(null);
  const [draftParticipants, setDraftParticipants] = useState<LoanParticipant[]>([]);
  const [draftItems, setDraftItems] = useState<DocumentRequestItemState[]>([]);
  const [included, setIncluded] = useState<Record<string, boolean>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [periods, setPeriods] = useState<Record<string, string>>({});
  const [customDocuments, setCustomDocuments] = useState<QuickLodCustomDocument[]>([]);
  const [customDraft, setCustomDraft] = useState({
    label: "",
    ownerKey: "shared",
    mandatory: true,
    period: "",
    editingRef: "",
  });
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
  const customerName =
    opportunity?.primaryContactName || file.customerName || "Customer";
  const opportunityReference =
    opportunity?.opportunityNumber ||
    (file as { opportunityNumber?: string }).opportunityNumber ||
    file.fileNumber ||
    opportunityId;
  const productLabel =
    opportunity?.productLabel || file.loanProduct || "Not specified";
  const activeParticipants = draftParticipants.length ? draftParticipants : participants;
  const rows = useMemo(
    () =>
      groupQuickLodItems({
        items: persistedItems ?? [],
        masterRecords,
        participants: participants.length ? participants : activeParticipants,
        primaryBorrowerKind: opportunity?.primaryBorrowerKind,
      }),
    [persistedItems, masterRecords, participants, activeParticipants, opportunity?.primaryBorrowerKind],
  );
  const customerRows = useMemo(() => customerFacingQuickLodRows(rows), [rows]);
  const completion = deriveMandatoryLodCompletion(persistedItems ?? []);
  const plainText = formatQuickLodPlainText({
    customerName,
    opportunityReference,
    productLabel,
    applicantProfile: employmentLabel(
      draftParticipants.find((row) => row.role === "primary_applicant")?.employmentType ||
        opportunity?.employmentTypeCode ||
        file.employmentType,
    ),
    constitutionLabel: constitutionLabel(opportunity?.borrowerLegalConstitution),
    rows: customerRows,
  });
  const draftRows = useMemo(
    () =>
      groupQuickLodItems({
        items: draftItems,
        masterRecords,
        participants: draftParticipants,
        primaryBorrowerKind: opportunity?.primaryBorrowerKind,
      }),
    [draftItems, masterRecords, draftParticipants, opportunity?.primaryBorrowerKind],
  );
  const includedCount = draftItems.filter((item) => included[requestRefOf(item)] !== false).length;
  const excludedCount = draftItems.length - includedCount;

  const refreshLodSnapshot = useCallback(async () => {
    if (!opportunityId) return;
    const { authenticatedJsonFetch } = await import("@/lib/api-client");
    const res = await authenticatedJsonFetch(`/api/enterprise-opportunities/${encodeURIComponent(opportunityId)}/lod`);
    const json = (await res.json()) as {
      data?: { overlay?: QuickLodOverlay; participants?: LoanParticipant[] };
    };
    if (json.data?.overlay) lodOverlayRef.current = json.data.overlay;
    if (json.data?.participants?.length) lodParticipantsRef.current = json.data.participants;
  }, [opportunityId]);

  useEffect(() => {
    if (!opportunityId) return;
    let cancelled = false;
    void enterpriseOpportunityApiClient.getOpportunity(opportunityId).then((row) => {
      if (cancelled) return;
      opportunityRef.current = row;
      setOpportunity(row);
    }).catch(() => {
      if (!cancelled) setOpportunity(null);
    });
    void refreshLodSnapshot().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [opportunityId, refreshLodSnapshot]);

  const seedDraft = useCallback(() => {
    const stored = readOpportunityParticipantsFromExtension(opportunity?.lendingExtension);
    const source = stored.length
      ? stored
      : lodParticipantsRef.current.length
        ? lodParticipantsRef.current
        : participants;
    const primaryName = opportunity?.primaryContactName || file.customerName || "Applicant 1";
    const seeded = source.length
      ? source.map((participant, index) => ({
          ...participant,
          employmentType:
            participant.employmentType ||
            (participant.role === "primary_applicant" || index === 0
              ? opportunity?.employmentTypeCode || file.employmentType || undefined
              : participant.employmentType),
          constitution:
            participant.constitution ||
            (participant.role === "primary_applicant" || participant.entityType === "company"
              ? opportunity?.borrowerLegalConstitution || undefined
              : participant.constitution),
        }))
      : [
          {
            id: createParticipantId(),
            entityType: opportunity?.primaryBorrowerKind === "company" ? ("company" as const) : ("individual" as const),
            entityId: opportunity?.primaryContactId || opportunity?.companyId || opportunityId,
            name: opportunity?.companyName || primaryName,
            role: "primary_applicant" as const,
            status: "active" as const,
            employmentType: opportunity?.employmentTypeCode || file.employmentType || undefined,
            constitution: opportunity?.borrowerLegalConstitution || undefined,
          },
        ];
    const overlay = lodOverlayRef.current ?? readQuickLodOverlay(opportunity?.lendingExtension);
    const customFromItems = (persistedItems ?? [])
      .filter((item) => item.custom || item.typeRef.startsWith("custom:"))
      .map((item) => ({
        requestRef: requestRefOf(item),
        typeRef: item.typeRef,
        label: item.label.replace(/\s+—\s+.*$/, ""),
        mandatory: Boolean(item.mandatory || item.critical),
        participantId: item.participantId,
        ownerScope: item.ownerScope === "security" ? ("security" as const) : ("participant" as const),
        ownerName: item.ownerName || "Shared Opportunity",
        ownerRoleLabel: item.ownerRoleLabel || "Shared",
        ownerTypeLabel: item.ownerTypeLabel || "Opportunity",
        period: item.period,
        excluded: item.excluded,
        exclusionReason: item.exclusionReason,
      }));
    setDraftParticipants(seeded);
    setCustomDocuments(overlay.customDocuments.length ? overlay.customDocuments : customFromItems);
    setDraftItems(persistedItems ?? []);
    const nextIncluded: Record<string, boolean> = {};
    const nextReasons: Record<string, string> = {};
    const nextPeriods: Record<string, string> = {};
    for (const item of persistedItems ?? []) {
      const ref = requestRefOf(item);
      nextIncluded[ref] = !item.excluded;
      if (item.exclusionReason) nextReasons[ref] = item.exclusionReason;
      nextPeriods[ref] =
        governedDocumentPeriod(item.period) ||
        periodFromLabel(item.label) ||
        governedDocumentPeriod(masterRecords.find((record) => record.code === item.typeRef)?.requirementPeriod) ||
        "";
    }
    for (const exclusion of overlay.exclusions) {
      nextIncluded[exclusion.requestRef] = false;
      nextReasons[exclusion.requestRef] = exclusion.reason;
    }
    for (const period of overlay.periods) {
      const governed = governedDocumentPeriod(period.period);
      if (governed) nextPeriods[period.requestRef] = governed;
    }
    setIncluded(nextIncluded);
    setReasons(nextReasons);
    setPeriods(nextPeriods);
    setError(null);
  }, [file.customerName, file.employmentType, masterRecords, opportunity, opportunityId, participants, persistedItems]);

  const openEditor = async () => {
    await refreshLodSnapshot().catch(() => undefined);
    seedDraft();
    setConfirmOpen(true);
  };

  const setApplicantCount = (count: number) => {
    const individuals = draftParticipants.filter((row) => row.entityType !== "company" && row.status !== "inactive");
    const companies = draftParticipants.filter((row) => row.entityType === "company");
    const target = Math.min(Math.max(count, 1), MAX_LOAN_PARTICIPANTS - companies.length);
    if (target === individuals.length) return;
    if (target < individuals.length) {
      const keep = individuals.slice(0, target).map((row) => row.id);
      setDraftParticipants([
        ...individuals.map((row) => (keep.includes(row.id) ? row : { ...row, status: "inactive" as const })),
        ...companies,
      ]);
      return;
    }
    const extras: LoanParticipant[] = [];
    for (let index = individuals.length; index < target; index += 1) {
      extras.push({
        id: createParticipantId(),
        entityType: "individual",
        entityId: `qlod-pending-${Date.now()}-${index}`,
        name: "",
        role: "co_applicant",
        status: "active",
      });
    }
    setDraftParticipants([...individuals, ...extras, ...companies]);
  };

  const updateParticipant = (id: string, patch: Partial<LoanParticipant>) => {
    setDraftParticipants((current) => current.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  };

  const ensureGovernedParticipants = async (rowsToSave: LoanParticipant[]) => {
    const next: LoanParticipant[] = [];
    for (const participant of rowsToSave.filter((row) => row.status !== "inactive")) {
      if (!participant.name.trim()) {
        throw new Error("Each applicant needs a full name.");
      }
      if (participant.entityType !== "company" && !participant.employmentType) {
        throw new Error(`${participant.name} needs an employment or business profile.`);
      }
      if (
        needsConstitution(participant.employmentType, participant.entityType) &&
        !participant.constitution
      ) {
        throw new Error(`${participant.name} needs a business constitution.`);
      }
      if (participant.entityId && !participant.entityId.startsWith("qlod-pending-")) {
        next.push({ ...participant, name: participant.name.trim() });
        continue;
      }
      if (participant.entityType === "company") {
        const company = await ecmApiClient.createCompany({
          companyName: participant.name.trim(),
          constitution: participant.constitution,
          createdBy: actorName,
          status: "active",
        });
        next.push({ ...participant, entityId: company.id, name: company.companyName || participant.name.trim() });
        continue;
      }
      if (participant.mobile?.trim()) {
        const contact = await ecmApiClient.createContact({
          name: participant.name.trim(),
          mobilePrimary: participant.mobile.trim(),
          createdBy: actorName,
          employmentType: participant.employmentType,
          status: "provisional",
        });
        next.push({
          ...participant,
          entityId: contact.id,
          name: contact.name || participant.name.trim(),
          mobile: contact.mobilePrimary || participant.mobile,
        });
        continue;
      }
      next.push({ ...participant, entityId: participant.id, name: participant.name.trim() });
    }
    const currentOpportunity = opportunityRef.current;
    const lendingExtension = buildLendingExtensionWithParticipants(
      currentOpportunity?.lendingExtension,
      next,
    );
    const primary = next.find((row) => row.role === "primary_applicant") || next[0];
    const updated = await enterpriseOpportunityApiClient.updateOpportunity(opportunityId, {
      borrowerLegalConstitution: primary?.constitution || currentOpportunity?.borrowerLegalConstitution || undefined,
      employmentTypeCode: primary?.employmentType || currentOpportunity?.employmentTypeCode || undefined,
      lendingExtension,
      rowVersion: currentOpportunity?.rowVersion,
    });
    opportunityRef.current = updated;
    setOpportunity(updated);
    onParticipants?.(next);
    setDraftParticipants(next);
    return next;
  };

  const previewDocuments = async () => {
    setBusy(true);
    setError(null);
    try {
      const governed = await ensureGovernedParticipants(draftParticipants);
      const overlay = overlayFromDraft({
        items: draftItems,
        included,
        reasons,
        periods,
        customDocuments,
        actor: actorName,
      });
      const preview = await generateAndPersistLodAuthoritative({
        opportunityId,
        preview: true,
        regenerate: true,
        participants: governed,
        overlay,
      });
      setDraftItems(preview.lodItems);
      const nextIncluded = { ...included };
      const nextPeriods = { ...periods };
      for (const item of preview.lodItems) {
        const ref = requestRefOf(item);
        if (nextIncluded[ref] === undefined) nextIncluded[ref] = !item.excluded;
        if (!nextPeriods[ref]) {
          nextPeriods[ref] =
            governedDocumentPeriod(item.period) ||
            periodFromLabel(item.label) ||
            governedDocumentPeriod(masterRecords.find((record) => record.code === item.typeRef)?.requirementPeriod) ||
            "";
        }
      }
      setIncluded(nextIncluded);
      setPeriods(nextPeriods);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Applicable documents could not be reviewed.");
    } finally {
      setBusy(false);
    }
  };

  const generateLod = async (regenerate: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const governedPreview = await ensureGovernedParticipants(draftParticipants);
      const preview = await generateAndPersistLodAuthoritative({
        opportunityId,
        preview: true,
        regenerate: true,
        participants: governedPreview,
        overlay: overlayFromDraft({
          items: draftItems,
          included,
          reasons,
          periods,
          customDocuments,
          actor: actorName,
        }),
      });
      const reviewItems = preview.lodItems;
      setDraftItems(preview.lodItems);
      const nextIncluded = { ...included };
      for (const item of preview.lodItems) {
        const ref = requestRefOf(item);
        if (nextIncluded[ref] === undefined) nextIncluded[ref] = !item.excluded;
      }
      setIncluded(nextIncluded);
      const missingMandatoryReason = reviewItems.some((item) => {
        const ref = requestRefOf(item);
        return included[ref] === false && (item.mandatory || item.critical) && !(reasons[ref] || "").trim();
      });
      if (missingMandatoryReason) {
        throw new Error("Record a reason before excluding a governed mandatory document.");
      }
      const governed = await ensureGovernedParticipants(draftParticipants);
      const overlay = overlayFromDraft({
        items: reviewItems.length ? reviewItems : persistedItems ?? [],
        included: Object.fromEntries(
          (reviewItems.length ? reviewItems : persistedItems ?? []).map((item) => [
            requestRefOf(item),
            nextIncluded[requestRefOf(item)] !== false,
          ]),
        ),
        reasons,
        periods,
        customDocuments,
        actor: actorName,
      });
      const next = await generateAndPersistLodAuthoritative({
        opportunityId,
        regenerate: regenerate || hasLod,
        participants: governed,
        overlay,
      });
      const refreshed = await enterpriseOpportunityApiClient.getOpportunity(opportunityId).catch(() => null);
      if (refreshed) {
        opportunityRef.current = refreshed;
        setOpportunity(refreshed);
      }
      lodOverlayRef.current = overlay;
      await refreshLodSnapshot().catch(() => undefined);
      onLodItems(next.lodItems);
      setConfirmOpen(false);
      setPreviewOpen(true);
      onNotice(regenerate || hasLod ? "List of Documents revised." : "List of Documents generated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "The List of Documents could not be generated.");
    } finally {
      setBusy(false);
    }
  };

  const openExisting = () => {
    if (hasLod) setPreviewOpen(true);
    else void openEditor();
  };

  const addOrUpdateCustom = () => {
    const label = customDraft.label.trim();
    if (!label) {
      setError("Enter the custom document requirement.");
      return;
    }
    const owner =
      customDraft.ownerKey === "shared"
        ? {
            ownerScope: "security" as const,
            participantId: undefined,
            ownerName: "Shared Opportunity",
            ownerRoleLabel: "Shared",
            ownerTypeLabel: "Opportunity",
          }
        : (() => {
            const participant = draftParticipants.find((row) => row.id === customDraft.ownerKey);
            return {
              ownerScope: "participant" as const,
              participantId: participant?.id,
              ownerName: participant?.name || "Applicant",
              ownerRoleLabel: participant?.role || "Applicant",
              ownerTypeLabel: participant?.entityType === "company" ? "Company" : "Individual",
            };
          })();
    if (customDraft.editingRef) {
      const period = customDraft.period.trim() || undefined;
      setCustomDocuments((current) =>
        current.map((doc) =>
          doc.requestRef === customDraft.editingRef
            ? { ...doc, label, mandatory: customDraft.mandatory, period, ...owner }
            : doc,
        ),
      );
      setDraftItems((current) =>
        current.map((item) =>
          requestRefOf(item) === customDraft.editingRef
            ? {
                ...item,
                label: period ? `${label} — ${period}` : label,
                mandatory: customDraft.mandatory,
                critical: customDraft.mandatory,
                period,
                ...owner,
              }
            : item,
        ),
      );
    } else {
      const typeRef = `custom:${label.toLocaleLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40)}:${Date.now().toString(36)}`;
      const requestRef =
        owner.ownerScope === "participant" && owner.participantId
          ? `participant:${owner.participantId}:${typeRef}`
          : `security:${typeRef}`;
      setCustomDocuments((current) => [
        ...current,
        {
          requestRef,
          typeRef,
          label,
          mandatory: customDraft.mandatory,
          period: customDraft.period.trim() || undefined,
          ...owner,
        },
      ]);
      setIncluded((current) => ({ ...current, [requestRef]: true }));
      setDraftItems((current) => [
        ...current,
        {
          requestRef,
          typeRef,
          label: customDraft.period.trim() ? `${label} — ${customDraft.period.trim()}` : label,
          category: customDraft.mandatory ? "critical" : "journey",
          moduleId: "custom_requirement",
          moduleLabel: "Manual Requirement",
          mandatory: customDraft.mandatory,
          critical: customDraft.mandatory,
          ownerScope: owner.ownerScope,
          participantId: owner.participantId,
          ownerName: owner.ownerName,
          ownerRoleLabel: owner.ownerRoleLabel,
          ownerTypeLabel: owner.ownerTypeLabel,
          status: "pending",
          custom: true,
          period: customDraft.period.trim() || undefined,
        },
      ]);
    }
    setCustomDraft({ label: "", ownerKey: "shared", mandatory: true, period: "", editingRef: "" });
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
              borrowerTypeLabel: employmentLabel(opportunity?.employmentTypeCode || file.employmentType),
              constitutionLabel: constitutionLabel(opportunity?.borrowerLegalConstitution),
              actor: actorName,
            }).uploadSession;
      const uploadUrl = `${window.location.origin}${buildCustomerUploadPortalPath(session?.token || "")}`;
      const subject = DOCUMENT_REQUEST_EMAIL_SUBJECT.replace("{{Loan Product}}", productLabel);
      const body = `${plainText}\n\n${buildDocumentRequestEmailBody({
        customerName,
        loanProduct: productLabel,
        borrowerType: employmentLabel(opportunity?.employmentTypeCode || file.employmentType),
        constitution: constitutionLabel(opportunity?.borrowerLegalConstitution),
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
        borrowerType: employmentLabel(opportunity?.employmentTypeCode || file.employmentType),
        constitution: constitutionLabel(opportunity?.borrowerLegalConstitution),
        opportunityReference,
        documentSummary: plainText,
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
        applicantProfile: employmentLabel(opportunity?.employmentTypeCode || file.employmentType),
        constitutionLabel: constitutionLabel(opportunity?.borrowerLegalConstitution),
        rows: customerRows,
      }),
    );
  };

  const copyLod = async () => {
    try {
      try {
        await navigator.clipboard.writeText(plainText);
      } catch {
        const area = document.createElement("textarea");
        area.value = plainText;
        area.setAttribute("readonly", "");
        area.style.position = "fixed";
        area.style.left = "-9999px";
        document.body.appendChild(area);
        area.select();
        const copied = document.execCommand("copy");
        document.body.removeChild(area);
        if (!copied) throw new Error("copy failed");
      }
      setCopyNotice("List of Documents copied. You can paste it into WhatsApp.");
      onNotice("List of Documents copied.");
    } catch {
      setCopyNotice("The List of Documents could not be copied.");
    }
  };

  const individuals = draftParticipants.filter((row) => row.entityType !== "company" && row.status !== "inactive");
  const companies = draftParticipants.filter((row) => row.entityType === "company" && row.status !== "inactive");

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
                  ? `Review ${customerRows.length} customer-facing documents, email the customer, then collect uploads. Mandatory completion ${completion.mandatoryComplete}/${completion.mandatoryTotal}.`
                  : "Confirm the applicants, generate the LOD, review it, and email the customer before collecting documents."}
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
                <Button type="button" variant="ghost" className="h-10" onClick={() => void openEditor()}>
                  Revise LOD
                </Button>
              </>
            ) : (
              <Button
                type="button"
                className="h-11 bg-teal-600 px-5 text-sm font-semibold text-white hover:bg-teal-500"
                onClick={() => void openEditor()}
              >
                <Sparkles className="h-4 w-4" />
                Generate Quick LOD
              </Button>
            )}
          </div>
        </div>
      </section>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{hasLod ? "Revise List of Documents" : "Generate Quick LOD"}</DialogTitle>
            <DialogDescription>
              Confirm applicants, review applicable documents, and keep case-specific exclusions, periods and custom requirements on this Opportunity.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 text-sm">
            <Fact label="Loan product" value={productLabel} />
            <div>
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Individual applicants
              </p>
              <Select
                value={String(individuals.length || 1)}
                onValueChange={(value) => setApplicantCount(Number(value))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Array.from({ length: MAX_LOAN_PARTICIPANTS }, (_, index) => index + 1).map((count) => (
                    <SelectItem key={count} value={String(count)}>
                      {count}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {individuals.map((participant, index) => (
              <section key={participant.id} className="space-y-2 rounded-xl border border-border/70 p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-teal-700 dark:text-teal-300">
                  Applicant {index + 1}
                  {index === 0 ? " — retrieved from the Opportunity" : ""}
                </p>
                {index === 0 ? (
                  <Fact label="Full name" value={participant.name || customerName} />
                ) : (
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Full name</span>
                    <Input
                      value={participant.name}
                      onChange={(event) => updateParticipant(participant.id, { name: event.target.value })}
                    />
                  </label>
                )}
                {index === 0 ? null : (
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                      Mobile (optional unless creating a new Contact)
                    </span>
                    <Input
                      value={participant.mobile || ""}
                      onChange={(event) => updateParticipant(participant.id, { mobile: event.target.value })}
                    />
                  </label>
                )}
                <div>
                  <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Applicant role</p>
                  {index === 0 ? (
                    <Fact label="" value="Primary Applicant" />
                  ) : (
                    <Select
                      value={participant.role || "co_applicant"}
                      onValueChange={(value) => updateParticipant(participant.id, { role: value as LoanParticipantRole })}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {ADDITIONAL_ROLES.map((role) => (
                          <SelectItem key={role} value={role}>
                            {LOAN_PARTICIPANT_ROLE_LABELS[role]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>
                <div>
                  <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Employment or business profile
                  </p>
                  <Select
                    value={participant.employmentType || undefined}
                    onValueChange={(value) => updateParticipant(participant.id, { employmentType: value })}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select profile" />
                    </SelectTrigger>
                    <SelectContent>
                      {EMPLOYMENT_OPTIONS.map((option) => (
                        <SelectItem key={option.id} value={option.id}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {needsConstitution(participant.employmentType) ? (
                  <div>
                    <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                      Business constitution
                    </p>
                    <Select
                      value={participant.constitution || undefined}
                      onValueChange={(value) => updateParticipant(participant.id, { constitution: value })}
                    >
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
              </section>
            ))}
            {companies.map((company) => (
              <section key={company.id} className="space-y-2 rounded-xl border border-border/70 p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-teal-700 dark:text-teal-300">
                  Company
                </p>
                <Fact label="Company name" value={company.name} />
                <Fact label="Business constitution" value={constitutionLabel(company.constitution)} />
              </section>
            ))}
            {CONSTITUTION_OPTIONS.some((option) =>
              individuals.some((row) => row.constitution === option.id),
            ) && !companies.length ? (
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  setDraftParticipants((current) => [
                    ...current,
                    {
                      id: createParticipantId(),
                      entityType: "company",
                      entityId: `qlod-pending-company-${Date.now()}`,
                      name: opportunity?.companyName || `${customerName} business`,
                      role: "company",
                      status: "active",
                      constitution: individuals.find((row) => needsConstitution(row.employmentType))?.constitution,
                    },
                  ])
                }
              >
                Add company documents for this constitution
              </Button>
            ) : null}

            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" disabled={busy} onClick={() => void previewDocuments()}>
                {busy ? "Reviewing…" : "Review applicable documents"}
              </Button>
            </div>

            {draftRows.length ? (
              <div className="space-y-3">
                <p className="text-xs text-muted-foreground">
                  Included {includedCount} · Excluded {excludedCount}. All applicable documents start selected.
                </p>
                {[...new Set(draftRows.map((row) => row.groupLabel))].map((groupLabel) => (
                  <section key={groupLabel} className="rounded-xl border border-border/70">
                    <p className="border-b border-border/60 px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-teal-700 dark:text-teal-300">
                      {groupLabel}
                    </p>
                    <ul className="divide-y divide-border/50">
                      {draftRows
                        .filter((row) => row.groupLabel === groupLabel)
                        .map((row) => {
                          const ref = requestRefOf(row.item);
                          const master = masterRecords.find((record) => record.code === row.item.typeRef);
                          const duration = isDurationDocument({
                            typeRef: row.item.typeRef,
                            label: row.item.label,
                            period: periods[ref] || row.item.period,
                            masterPeriod: master?.requirementPeriod,
                          });
                          const checked = included[ref] !== false;
                          return (
                            <li key={ref} className="space-y-2 px-3 py-2">
                              <label className="flex items-start gap-2">
                                <input
                                  type="checkbox"
                                  className="mt-1"
                                  checked={checked}
                                  onChange={(event) =>
                                    setIncluded((current) => ({ ...current, [ref]: event.target.checked }))
                                  }
                                />
                                <span>
                                  <span className="font-medium">{row.item.label}</span>
                                  <span className="block text-[11px] text-muted-foreground">
                                    {row.classification}
                                    {row.item.custom ? " · Custom" : ""}
                                  </span>
                                </span>
                              </label>
                              {!checked && (row.item.mandatory || row.item.critical) ? (
                                <div className="space-y-1 pl-6">
                                  <p className="text-[11px] text-amber-800 dark:text-amber-200">
                                    Excluding this governed mandatory document does not waive the lender requirement or increase readiness.
                                  </p>
                                  <Input
                                    placeholder="Reason for excluding this mandatory document"
                                    value={reasons[ref] || ""}
                                    onChange={(event) =>
                                      setReasons((current) => ({ ...current, [ref]: event.target.value }))
                                    }
                                  />
                                </div>
                              ) : null}
                              {duration ? (
                                <label className="block space-y-1 pl-6">
                                  <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                                    Document period
                                  </span>
                                  <Input
                                    value={periods[ref] || ""}
                                    placeholder={governedDocumentPeriod(master?.requirementPeriod) || "e.g. last 12 months"}
                                    onChange={(event) =>
                                      setPeriods((current) => ({ ...current, [ref]: event.target.value }))
                                    }
                                  />
                                </label>
                              ) : null}
                              {row.item.custom ? (
                                <div className="flex gap-2 pl-6">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() => {
                                      const custom = customDocuments.find((doc) => doc.requestRef === ref);
                                      if (!custom) return;
                                      setCustomDraft({
                                        label: custom.label,
                                        ownerKey: custom.participantId || "shared",
                                        mandatory: custom.mandatory,
                                        period: custom.period || "",
                                        editingRef: custom.requestRef,
                                      });
                                    }}
                                  >
                                    Edit
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => {
                                      setCustomDocuments((current) => current.filter((doc) => doc.requestRef !== ref));
                                      setDraftItems((current) => current.filter((item) => requestRefOf(item) !== ref));
                                    }}
                                  >
                                    Remove
                                  </Button>
                                </div>
                              ) : null}
                            </li>
                          );
                        })}
                    </ul>
                  </section>
                ))}
              </div>
            ) : null}

            <section className="space-y-2 rounded-xl border border-dashed border-border/70 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-teal-700 dark:text-teal-300">
                Add Custom Document
              </p>
              <Input
                placeholder="Additional document requirement"
                value={customDraft.label}
                onChange={(event) => setCustomDraft((current) => ({ ...current, label: event.target.value }))}
              />
              <Select
                value={customDraft.ownerKey}
                onValueChange={(value) => setCustomDraft((current) => ({ ...current, ownerKey: value }))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {draftParticipants
                    .filter((row) => row.status !== "inactive")
                    .map((participant, index) => (
                      <SelectItem key={participant.id} value={participant.id}>
                        {participant.entityType === "company"
                          ? `Company — ${participant.name}`
                          : `Applicant ${Math.max(index, 0) + 1} — ${participant.name || "Unnamed"}`}
                      </SelectItem>
                    ))}
                  <SelectItem value="shared">Shared Opportunity</SelectItem>
                </SelectContent>
              </Select>
              <Select
                value={customDraft.mandatory ? "mandatory" : "optional"}
                onValueChange={(value) => setCustomDraft((current) => ({ ...current, mandatory: value === "mandatory" }))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="mandatory">Mandatory</SelectItem>
                  <SelectItem value="optional">Optional</SelectItem>
                </SelectContent>
              </Select>
              <Input
                placeholder="Document period, where applicable"
                value={customDraft.period}
                onChange={(event) => setCustomDraft((current) => ({ ...current, period: event.target.value }))}
              />
              <Button type="button" variant="outline" onClick={addOrUpdateCustom}>
                <Plus className="h-4 w-4" />
                {customDraft.editingRef ? "Save custom document" : "Add Custom Document"}
              </Button>
            </section>
            {error ? <p className="text-sm text-rose-600">{error}</p> : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button type="button" disabled={busy} onClick={() => void generateLod(hasLod)}>
              {busy ? "Saving…" : hasLod ? "Revise LOD" : "Generate LOD"}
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
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-teal-700 dark:text-teal-300">
              Rupee Catalyst
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <Fact label="Customer" value={customerName} />
              <Fact label="Opportunity" value={opportunityReference} />
              <Fact label="Product" value={productLabel} />
              <Fact
                label="Business constitution"
                value={constitutionLabel(opportunity?.borrowerLegalConstitution) || "Not applicable"}
              />
            </div>
            <QuickLodPreviewGroups rows={customerRows} />
          </div>
          <DialogFooter className="sticky bottom-0 flex-wrap gap-2 bg-background pt-2">
            {copyNotice ? (
              <p className="w-full text-xs font-medium text-teal-700 dark:text-teal-200">{copyNotice}</p>
            ) : null}
            <Button type="button" variant="outline" onClick={() => setPreviewOpen(false)}>
              Close
            </Button>
            <Button type="button" variant="outline" onClick={() => void openEditor()}>
              Revise LOD
            </Button>
            <Button type="button" variant="outline" onClick={() => void prepareEmail()} disabled={busy}>
              <Mail className="h-4 w-4" />
              Send LOD by Email
            </Button>
            <Button type="button" onClick={() => void copyLod()}>
              <Copy className="h-4 w-4" />
              Copy LOD
            </Button>
            <Button type="button" variant="outline" onClick={downloadPdf}>
              <Download className="h-4 w-4" />
              Download PDF
            </Button>
            <Button type="button" variant="outline" onClick={() => window.print()}>
              <Printer className="h-4 w-4" />
              Print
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
      {label ? (
        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      ) : null}
      <p className="text-sm text-foreground">{value}</p>
    </div>
  );
}

function QuickLodPreviewGroups({ rows }: { rows: QuickLodRow[] }) {
  const groups = [...new Set(rows.map((row) => row.groupLabel))];
  return (
    <div className="space-y-3">
      {groups.map((groupLabel) => {
        const groupRows = rows.filter((row) => row.groupLabel === groupLabel);
        return (
          <section key={groupLabel} className="rounded-xl border border-border/70">
            <p className="border-b border-border/60 px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-teal-700 dark:text-teal-300">
              {groupLabel}
            </p>
            <p className="px-3 pt-2 text-[11px] text-muted-foreground">{groupRows[0]?.ownerLabel}</p>
            <ul className="divide-y divide-border/50">
              {groupRows.map((row) => (
                <li key={row.item.requestRef || row.item.typeRef} className="flex items-start justify-between gap-3 px-3 py-2">
                  <div>
                    <p className="font-medium">{row.item.label}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {row.classification}
                      {row.item.period ? ` · ${row.item.period}` : ""}
                      {row.item.custom ? " · Custom" : ""}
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
