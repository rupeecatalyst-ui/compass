"use client";

import Link from "next/link";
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
  const prompt = action === "compare" ? "Not sure which loan is right for you?" : SAARATHI_OPENERS[context];

  return (
    <section className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#07182c]/90 px-3 py-3 sm:px-5">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_left,rgba(45,212,191,0.16),transparent_42%)]" />
      <div className="relative flex items-center gap-3 sm:gap-4">
        <SaarathiPortrait variant="full" className="h-16 w-12 shrink-0 sm:h-20 sm:w-16" />
        <div className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-4">
          <div className="shrink-0">
            <p className="text-base font-semibold text-white sm:text-lg">{SAARATHI_BRAND.name === "SAARATHI" ? "Saarathi" : SAARATHI_BRAND.name}</p>
            <p className="text-[11px] text-[#d4af6a]">{SAARATHI_BRAND.title}</p>
          </div>
          <p className="mt-1 min-w-0 text-sm leading-5 text-slate-200 sm:mt-0 sm:border-l sm:border-white/15 sm:pl-4">{prompt}</p>
        </div>
        <Link
          href={href}
          className="inline-flex h-10 shrink-0 items-center justify-center rounded-full bg-[#2dd4bf] px-4 text-sm font-semibold text-[#04211c] transition hover:bg-[#5eead4]"
        >
          {label}
        </Link>
      </div>
    </section>
  );
}
