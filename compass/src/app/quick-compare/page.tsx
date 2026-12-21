import type { Metadata } from "next";
import { QuickCompareExperience } from "@/components/quick-compare/quick-compare-experience";

export const metadata: Metadata = {
  title: "Loan Fitness Check",
  description: "SAARATHI — Your Loan Specialist. Guiding Every Loan Decision.",
};

export default function QuickComparePage() {
  return <QuickCompareExperience />;
}
