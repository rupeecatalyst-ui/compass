import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ROUTES } from "@/constants/routes";

export function QuickCompareHomeSection() {
  return (
    <section className="relative overflow-hidden border-y border-white/[0.06] bg-[#07111f] px-4 py-16 sm:px-6">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(37,99,235,0.18),transparent_42%),radial-gradient(circle_at_bottom_left,rgba(212,175,106,0.12),transparent_36%)]" />
      <div className="relative mx-auto flex max-w-5xl flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.28em] text-[#d4af6a]">COMPASS Quick Compare</p>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
            Meet Saarathi — Your Loan Specialist
          </h2>
          <p className="mt-3 text-lg text-[#d4af6a]">Guiding Every Loan Decision</p>
          <p className="mt-4 max-w-xl text-sm leading-6 text-slate-300">
            A short conversation about your current loans, cash flow and options. Saarathi uses only the figures you share
            and published programme information. Powered by Rupee Catalyst.
          </p>
        </div>
        <Link
          href={ROUTES.QUICK_COMPARE}
          className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-[#1d4ed8] px-7 text-sm font-semibold text-white shadow-[0_12px_40px_-18px_rgba(29,78,216,0.9)] transition hover:bg-[#2563eb]"
        >
          Start Quick Compare
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </section>
  );
}
