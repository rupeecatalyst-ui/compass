import type { Metadata } from "next";
import { EducationLoanPageContent } from "@/components/pages/education-loan-page-content";

const description =
  "Education Loan information from COMPASS. The customer journey is not open yet. Talk to Saarathi for guidance.";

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
