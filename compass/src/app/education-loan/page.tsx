import type { Metadata } from "next";
import { EducationLoanPageContent } from "@/components/pages/education-loan-page-content";

const description =
  "Education Loan information from COMPASS. Talk to Sarthi for guidance.";

export const metadata: Metadata = {
  title: "Education Loan",
  description,
  alternates: { canonical: "/education-loan" },
  openGraph: {
    title: "Education Loan | COMPASS",
    description,
    url: "/education-loan",
  },
};

export default function EducationLoanPage() {
  return <EducationLoanPageContent />;
}
