"use client";

import { useEffect } from "react";
import { useParams } from "next/navigation";
import { useDiscovery } from "@/components/home-loan-experience/discovery/discovery-context";
import { COMPASS_PRODUCT_LABELS, isCompassCatalogProduct } from "@/config/compass-lending-products";

/**
 * Generic entry for a published Catalyst One product journey.
 * The product code selects the definition. The published journey decides the questions.
 * A campaign token on this route opens Let's begin without the product landing page.
 */
export default function ApplyProductJourneyPage() {
  const params = useParams<{ productCode: string }>();
  const { launchDiscovery } = useDiscovery();
  const productCode = decodeURIComponent(params.productCode ?? "");

  useEffect(() => {
    if (!productCode) return;
    launchDiscovery(productCode);
  }, [launchDiscovery, productCode]);

  const productLabel = isCompassCatalogProduct(productCode)
    ? COMPASS_PRODUCT_LABELS[productCode]
    : "Your application";

  return (
    <main className="mx-auto flex min-h-[50vh] max-w-lg flex-col items-center justify-center px-6 py-24 text-center">
      <h1 className="text-2xl font-semibold tracking-tight">{productLabel}</h1>
      <p className="mt-3 text-sm text-muted-foreground">
        Continue this {productLabel} application.
      </p>
    </main>
  );
}
