import type { Metadata } from "next";
import { HomeLoanPageContent } from "@/components/pages/home-loan-page-content";

const homeLoanDescription =
  "Find your best way home. COMPASS guides you through every step — with calm clarity, not pressure.";
const balanceTransferDescription =
  "Review your existing home loan and published transfer options. COMPASS guides you with calm clarity, not pressure.";

function isBalanceTransfer(product?: string | string[]) {
  const value = Array.isArray(product) ? product[0] : product;
  return value === "home-loan-balance-transfer";
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ product?: string | string[] }>;
}): Promise<Metadata> {
  const params = await searchParams;
  if (isBalanceTransfer(params.product)) {
    return {
      title: "Home Loan Balance Transfer | Review Your Existing Home Loan",
      description: balanceTransferDescription,
      alternates: { canonical: "/home-loan?product=home-loan-balance-transfer" },
      openGraph: {
        title: "Home Loan Balance Transfer | COMPASS",
        description: balanceTransferDescription,
        url: "/home-loan?product=home-loan-balance-transfer",
      },
    };
  }
  return {
    title: "Home Loan | Find Your Best Way Home",
    description: homeLoanDescription,
    alternates: { canonical: "/home-loan" },
    openGraph: {
      title: "Home Loan Coach | COMPASS",
      description: homeLoanDescription,
      url: "/home-loan",
    },
  };
}

export default async function HomeLoanPage({
  searchParams,
}: {
  searchParams: Promise<{ product?: string | string[] }>;
}) {
  const params = await searchParams;
  return (
    <HomeLoanPageContent
      launchProduct={isBalanceTransfer(params.product) ? "home-loan-balance-transfer" : undefined}
    />
  );
}
