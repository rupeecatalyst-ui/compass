"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { SaarathiPortrait } from "@/components/saarathi/saarathi-portrait";
import { SAARATHI_BRAND, SAARATHI_OPENERS, saarathiHref, type SaarathiContext } from "@/config/saarathi-entry";

export function SaarathiBanner({
  context,
  action = "talk",
}: {
  context: SaarathiContext;
  action?: "talk" | "compare";
}) {
  const href = saarathiHref(context);
  const label = action === "compare" ? "Quick Compare" : SAARATHI_BRAND.cta;

  return (
    <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#071428] p-4 sm:p-6">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(45,212,191,0.16),transparent_42%),radial-gradient(circle_at_bottom_left,rgba(212,175,106,0.12),transparent_36%)]" />
      <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <SaarathiPortrait className="h-16 w-16 shrink-0 sm:h-20 sm:w-20" />
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[#d4af6a]">{SAARATHI_BRAND.name}</p>
            <p className="text-sm font-medium text-white">{SAARATHI_BRAND.title}</p>
            <p className="text-xs text-[#d4af6a]">{SAARATHI_BRAND.line}</p>
            <p className="mt-2 text-sm leading-6 text-slate-200">{SAARATHI_OPENERS[context]}</p>
          </div>
        </div>
        <Link
          href={href}
          className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-[#14b8a6] px-5 text-sm font-semibold text-[#04211c] transition hover:bg-[#2dd4bf]"
        >
          {label}
          <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>
    </section>
  );
}
