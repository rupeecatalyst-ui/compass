"use client";

import { HomeLoanExperience } from "@/components/home-loan-experience/home-loan-experience";

export function HomeLoanPageContent({
  launchProduct,
}: {
  launchProduct?: "home-loan-balance-transfer";
}) {
  return <HomeLoanExperience launchProduct={launchProduct} />;
}
