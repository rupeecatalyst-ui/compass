import { Suspense } from "react";
import { ConversationSiteChrome } from "@/components/layout/conversation-site-chrome";
import { DigitalAttributionCapture } from "@/components/layout/digital-attribution-capture";
import { ProductJourneyShell } from "@/components/product-journey/product-journey-shell";

export function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <ProductJourneyShell>
      <Suspense fallback={null}>
        <DigitalAttributionCapture />
      </Suspense>
      <ConversationSiteChrome>{children}</ConversationSiteChrome>
    </ProductJourneyShell>
  );
}
