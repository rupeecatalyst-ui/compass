import type { Metadata } from "next";
import { QuickCompareExperience } from "@/components/quick-compare/quick-compare-experience";
import { readSaarathiContext, SAARATHI_BRAND } from "@/config/saarathi-entry";

export const metadata: Metadata = {
  title: "Loan Fitness Check",
  description: `${SAARATHI_BRAND.name} — Your Loan Specialist. Guiding Every Loan Decision.`,
};

export default async function QuickComparePage({
  searchParams,
}: {
  searchParams: Promise<{ context?: string | string[] }>;
}) {
  const { context } = await searchParams;
  const resolved = readSaarathiContext((Array.isArray(context) ? context[0] : context) ?? null);
  return <QuickCompareExperience context={resolved} />;
}
