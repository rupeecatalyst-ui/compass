import type { Metadata } from "next";
import { QuickCompareExperience } from "@/components/quick-compare/quick-compare-experience";

export const metadata: Metadata = {
  title: "COMPASS Quick Compare",
  description: "Meet Saarathi — Your Loan Specialist. Guiding Every Loan Decision.",
};

export default function QuickComparePage() {
  return <QuickCompareExperience />;
}
