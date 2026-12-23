import { ConversationSiteChrome } from "@/components/layout/conversation-site-chrome";
import { ProductJourneyShell } from "@/components/product-journey/product-journey-shell";

export function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <ProductJourneyShell>
      <ConversationSiteChrome>{children}</ConversationSiteChrome>
    </ProductJourneyShell>
  );
}
