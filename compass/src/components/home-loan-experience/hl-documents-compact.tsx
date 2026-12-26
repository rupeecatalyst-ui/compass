"use client";

import { HlChapter } from "@/components/home-loan-experience/hl-chapter";

export function HlDocumentsCompact() {
  return (
    <HlChapter id="documents" className="border-t border-white/[0.04] py-14 sm:py-16">
      <div className="mx-auto max-w-xl text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Documentation</p>
        <h2 className="mt-3 text-xl font-semibold tracking-tight text-foreground sm:text-2xl">You&apos;re covered</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          After you apply, Catalyst One generates your personalised list of documents from your product,
          borrower profile and constitution. Upload each requested item in the application.
        </p>
      </div>
    </HlChapter>
  );
}
