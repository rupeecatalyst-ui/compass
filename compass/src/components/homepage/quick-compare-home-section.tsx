import { ArrowRight } from "lucide-react";
import { SaarathiLink } from "@/components/saarathi/saarathi-link";
import { SaarathiPortrait } from "@/components/saarathi/saarathi-portrait";
import { SAARATHI_BRAND } from "@/config/saarathi-entry";

export function QuickCompareHomeSection() {
  return (
    <section className="relative overflow-hidden border-y border-white/[0.06] bg-[#07111f] px-4 py-16 sm:px-6">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(37,99,235,0.18),transparent_42%),radial-gradient(circle_at_bottom_left,rgba(212,175,106,0.12),transparent_36%)]" />
      <div className="relative mx-auto flex max-w-5xl flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
        <SaarathiPortrait className="h-24 w-24 shrink-0" />
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.28em] text-[#d4af6a]">LOAN FITNESS CHECK</p>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
            {SAARATHI_BRAND.name}
          </h2>
          <p className="mt-2 text-lg text-white">{SAARATHI_BRAND.title}</p>
          <p className="mt-1 text-lg text-[#d4af6a]">{SAARATHI_BRAND.line}</p>
          <p className="mt-4 max-w-xl text-sm leading-6 text-slate-300">
            A short conversation about your current loans, cash flow and options. {SAARATHI_BRAND.name} uses only the figures you share
            and published programme information. Powered by Rupee Catalyst.
          </p>
        </div>
        <SaarathiLink
          context="home"
          className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-[#14b8a6] px-7 text-sm font-semibold text-[#04211c] transition hover:bg-[#2dd4bf]"
        >
          Loan Fitness Check
          <ArrowRight className="h-4 w-4" />
        </SaarathiLink>
      </div>
    </section>
  );
}
