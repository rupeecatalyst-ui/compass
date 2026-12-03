"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  Download,
  Expand,
  Maximize2,
  RotateCw,
  Shrink,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  canPreviewDocument,
  downloadDocumentFromRegistry,
  getDocumentPreviewUrl,
} from "@/lib/document-registry";
import { revokeDocumentObjectUrl } from "@/lib/document-registry/blob-store";
import { documentWorkspaceReviewLabel } from "@/lib/document-workspace/review-status";
import type { DocumentWorkspaceRow } from "@/lib/document-workspace";
import { cn } from "@/lib/utils";

const EMPTY_VERSIONS: NonNullable<DocumentWorkspaceRow["record"]>["versions"] = [];

export function DocumentWorkspacePreview({
  row,
  canReview,
  onClose,
  onAccept,
  onReject,
  onRequestReplacement,
  fullscreen,
  onToggleFullscreen,
  onPrevious,
  onNext,
}: {
  row: DocumentWorkspaceRow;
  canReview: boolean;
  onClose: () => void;
  onAccept: () => void;
  onReject: (reason: string) => void;
  onRequestReplacement: (reason: string) => void;
  fullscreen: boolean;
  onToggleFullscreen: () => void;
  onPrevious?: () => void;
  onNext?: () => void;
}) {
  const [zoom, setZoom] = useState(100);
  const [rotation, setRotation] = useState(0);
  const [fit, setFit] = useState(true);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewPending, setPreviewPending] = useState(false);
  const recordRef = useRef(row.record);
  recordRef.current = row.record;
  const [versionId, setVersionId] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const versions = row.record?.versions ?? EMPTY_VERSIONS;
  const currentVersionId = versions.find((v) => v.isCurrent)?.id ?? versions[0]?.id ?? null;
  const version =
    versions.find((v) => v.id === versionId) ??
    versions.find((v) => v.isCurrent) ??
    versions[0];

  useEffect(() => {
    setZoom(100);
    setRotation(0);
    setFit(true);
    setReason("");
    setVersionId(currentVersionId);
  }, [row.id, currentVersionId]);

  const versionKey = version?.id ?? null;
  const recordId = row.record?.id ?? null;
  const opportunityId = row.record?.links.opportunityId ?? null;
  const dealId = row.record?.links.dealId ?? null;

  useEffect(() => {
    const record = recordRef.current;
    if (!record || !versionKey) {
      setPreviewUrl(null);
      setPreviewPending(false);
      return;
    }
    let revoked: string | null = null;
    let cancelled = false;
    setPreviewPending(true);
    void getDocumentPreviewUrl(record, versionKey).then((url) => {
      if (cancelled) {
        if (url) revokeDocumentObjectUrl(url);
        return;
      }
      revoked = url;
      setPreviewUrl(url);
      setPreviewPending(false);
    });
    return () => {
      cancelled = true;
      if (revoked) revokeDocumentObjectUrl(revoked);
    };
  }, [recordId, versionKey, opportunityId, dealId]);

  const previewable =
    version && previewUrl && canPreviewDocument(version.mimeType, version.originalFilename);
  const isImage = Boolean(version?.mimeType.startsWith("image/"));

  return (
    <aside
      data-document-workspace-preview-pane=""
      data-document-workspace-preview-share="half"
      className={cn(
        "flex min-h-0 flex-1 flex-col border-t border-border/70 bg-background md:border-t min-[1280px]:border-l min-[1280px]:border-t-0",
        fullscreen && "fixed inset-0 z-[90] min-h-0 border-l-0 border-t-0",
      )}
      aria-label="Document preview"
    >
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border/60 px-3 py-2">
        <div className="min-w-0">
          <p className="break-words text-sm font-semibold">{version?.originalFilename || row.typeLabel}</p>
          <p className="text-[10px] text-muted-foreground">
            {documentWorkspaceReviewLabel(row.reviewStatus)}
            {version ? ` · v${version.version}` : " · No file"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={onPrevious} disabled={!onPrevious}>
            Prev
          </Button>
          <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={onNext} disabled={!onNext}>
            Next
          </Button>
          <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={() => setZoom((z) => Math.max(50, z - 10))}>
            <ZoomOut className="h-3.5 w-3.5" />
          </Button>
          <span className="text-[10px] tabular-nums text-muted-foreground">{zoom}%</span>
          <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={() => setZoom((z) => Math.min(200, z + 10))}>
            <ZoomIn className="h-3.5 w-3.5" />
          </Button>
          <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={() => { setFit(true); setZoom(100); }}>
            Fit
          </Button>
          <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={() => setRotation((r) => (r + 90) % 360)}>
            <RotateCw className="h-3.5 w-3.5" />
          </Button>
          <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={onToggleFullscreen}>
            {fullscreen ? <Shrink className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </Button>
          {row.record ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2"
              onClick={() => void downloadDocumentFromRegistry(row.record!, version?.id)}
            >
              <Download className="h-3.5 w-3.5" />
              Download
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 px-2 md:hidden"
            onClick={onClose}
          >
            Back
          </Button>
          <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={onClose}>
            <X className="h-3.5 w-3.5" />
            <span className="sr-only">Close preview</span>
          </Button>
        </div>
      </header>
      <div className="flex min-h-0 flex-1">
        <div className="min-w-0 flex-1 overflow-auto bg-muted/20 p-3">
          {previewable ? (
            isImage ? (
              <Image
                src={previewUrl!}
                alt={row.typeLabel}
                width={1600}
                height={2200}
                unoptimized
                className="mx-auto h-auto w-auto origin-center"
                style={{
                  transform: `rotate(${rotation}deg) scale(${fit ? zoom / 100 : zoom / 100})`,
                  maxWidth: fit ? "100%" : "none",
                }}
              />
            ) : (
              <iframe
                title={row.typeLabel}
                src={previewUrl!}
                className="h-[min(82vh,calc(100dvh-12rem))] min-h-[24rem] w-full rounded-md border border-border/50 bg-white"
                style={{ transform: `rotate(${rotation}deg) scale(${zoom / 100})`, transformOrigin: "top center" }}
              />
            )
          ) : (
            <p className="text-sm text-muted-foreground">
              {previewPending
                ? "Loading the current document…"
                : version && canPreviewDocument(version.mimeType, version.originalFilename)
                  ? "This document is not available."
                  : "Preview is unavailable for this file. Use Download to open the original."}
            </p>
          )}
        </div>
      </div>
      <footer className="space-y-2 border-t border-border/60 p-3">
        <Textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Reject / replacement reason (required for reject)"
          className="min-h-[4rem] text-xs"
        />
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" disabled={!canReview || !row.record} onClick={onAccept}>
            Accept
          </Button>
          <Button
            type="button"
            size="sm"
            variant="destructive"
            disabled={!canReview || !row.record || !reason.trim()}
            onClick={() => onReject(reason.trim())}
          >
            Reject
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!canReview}
            onClick={() => onRequestReplacement(reason.trim())}
          >
            Request Replacement
          </Button>
          <span className="ml-auto hidden text-[10px] text-muted-foreground min-[1280px]:inline">
            <Expand className="mr-1 inline h-3 w-3" />
            Preview occupies about half of the document desk.
          </span>
        </div>
      </footer>
    </aside>
  );
}
