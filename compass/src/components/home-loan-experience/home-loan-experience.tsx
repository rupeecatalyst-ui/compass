"use client";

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
  // Derived from the route on every render so client navigation between products cannot keep stale content.
  const balanceTransfer = launchProduct === "home-loan-balance-transfer";
  const context: SaarathiContext = balanceTransfer ? "home-loan-balance-transfer" : "home-loan";
  const preservedSearch = balanceTransfer ? "product=home-loan-balance-transfer" : "";
  return (
    <div key={context} className="bg-[#05070c]" data-product-experience={context}>
      <HlHero preservedSearch={preservedSearch} balanceTransfer={balanceTransfer} />
      <div className="mx-auto w-full max-w-6xl px-5 sm:px-8">
        <SaarathiBanner context={context} />
      </div>
      <HlIntro balanceTransfer={balanceTransfer} />
      <HlBestMatch balanceTransfer={balanceTransfer} />
      <HlJourneyTimeline balanceTransfer={balanceTransfer} />
      <HlTrust />
      <HlFinalCta preservedSearch={preservedSearch} balanceTransfer={balanceTransfer} />
      <HlSarathiAdvisory preservedSearch={preservedSearch} />
      <HlDocumentsGate />
      <PageAmbientIntelligence />
    </div>
  );
}
