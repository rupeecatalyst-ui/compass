"use client";

import { useEffect, useState } from "react";
import { PageAmbientIntelligence } from "@/components/ambient-intelligence/home-loan-ambient";
import { HlBestMatch } from "@/components/home-loan-experience/hl-best-match";
import { HlDocumentsGate } from "@/components/home-loan-experience/hl-documents-gate";
import { HlFinalCta } from "@/components/home-loan-experience/hl-final-cta";
import { HlHero } from "@/components/home-loan-experience/hl-hero";
import { SaarathiBanner } from "@/components/saarathi/saarathi-banner";
import type { SaarathiContext } from "@/config/saarathi-entry";
import { HlIntro } from "@/components/home-loan-experience/hl-intro";
import { HlJourneyTimeline } from "@/components/home-loan-experience/hl-journey-timeline";
import { HlSarathiAdvisory } from "@/components/home-loan-experience/hl-sarathi-advisory";
import { HlTrust } from "@/components/home-loan-experience/hl-trust";

/** Premium Home Loan Product Experience — master template for COMPASS discovery. */
export function HomeLoanExperience({
  launchProduct,
}: {
  launchProduct?: "home-loan-balance-transfer";
}) {
  const [context, setContext] = useState<SaarathiContext>(
    launchProduct === "home-loan-balance-transfer" ? "home-loan-balance-transfer" : "home-loan",
  );
  useEffect(() => {
    const product = new URLSearchParams(window.location.search).get("product");
    if (product === "home-loan-balance-transfer") setContext("home-loan-balance-transfer");
  }, []);
  const preservedSearch =
    launchProduct === "home-loan-balance-transfer" ? "product=home-loan-balance-transfer" : "";
  return (
    <div className="bg-[#05070c]">
      <HlHero preservedSearch={preservedSearch} />
      <div className="mx-auto w-full max-w-6xl px-5 sm:px-8">
        <SaarathiBanner context={context} />
      </div>
      <HlIntro />
      <HlBestMatch />
      <HlJourneyTimeline />
      <HlTrust />
      <HlFinalCta preservedSearch={preservedSearch} />
      <HlSarathiAdvisory preservedSearch={preservedSearch} />
      <HlDocumentsGate />
      <PageAmbientIntelligence />
    </div>
  );
}
