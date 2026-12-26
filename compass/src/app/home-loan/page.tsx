import type { Metadata } from "next";
import { HomeLoanPageContent } from "@/components/pages/home-loan-page-content";

const description =
  "Find your best way home. COMPASS guides you through every step — with calm clarity, not pressure.";

export const metadata: Metadata = {
  title: "Home Loan | Find Your Best Way Home",
  description,
  alternates: { canonical: "/home-loan" },
  openGraph: {
    title: "Home Loan Coach | COMPASS",
    description,
    url: "/home-loan",
  },
};

export default async function HomeLoanPage({
  searchParams,
}: {
  searchParams: Promise<{ product?: string | string[] }>;
}) {
  const params = await searchParams;
  const product = Array.isArray(params.product) ? params.product[0] : params.product;
  return (
    <HomeLoanPageContent
      launchProduct={product === "home-loan-balance-transfer" ? "home-loan-balance-transfer" : undefined}
    />
  );
}
