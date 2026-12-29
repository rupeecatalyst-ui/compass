"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { SkipToContent } from "@/components/a11y/skip-to-content";
import { PwaShell } from "@/components/pwa/pwa-shell";
import { SaarathiLauncher } from "@/components/saarathi/saarathi-launcher";

export function ConversationSiteChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "";
  const conversation =
    pathname.startsWith("/quick-compare") || pathname.startsWith("/apply") || pathname.startsWith("/sarthi");
  const sarthi = pathname.startsWith("/sarthi");
  const [viewportHeight, setViewportHeight] = useState<number | null>(null);

  useEffect(() => {
    if (!conversation) return;
    const html = document.documentElement;
    const body = document.body;
    const previousHtml = html.style.overflow;
    const previousBody = body.style.overflow;
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";

    const viewport = window.visualViewport;
    const sync = () => {
      const height = viewport?.height ?? window.innerHeight;
      setViewportHeight(height);
      const inset = viewport
        ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)
        : 0;
      html.style.setProperty("--qc-keyboard-inset", `${inset}px`);
    };
    sync();
    viewport?.addEventListener("resize", sync);
    viewport?.addEventListener("scroll", sync);
    window.addEventListener("resize", sync);
    return () => {
      html.style.overflow = previousHtml;
      body.style.overflow = previousBody;
      html.style.removeProperty("--qc-keyboard-inset");
      viewport?.removeEventListener("resize", sync);
      viewport?.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
    };
  }, [conversation]);

  if (!conversation) {
    return (
      <div className="flex min-h-screen flex-col bg-background">
        <PwaShell />
        <SkipToContent />
        <SiteHeader />
        <main id="main-content" className="flex-1 pb-20" tabIndex={-1}>
          {children}
        </main>
        <SiteFooter />
        <SaarathiLauncher />
      </div>
    );
  }

  return (
    <div
      className="flex h-dvh max-h-dvh flex-col overflow-hidden bg-[#07111f]"
      style={viewportHeight ? { height: viewportHeight, maxHeight: viewportHeight } : undefined}
    >
      <PwaShell />
      <SkipToContent />
      {sarthi ? null : <SiteHeader />}
      <main id="main-content" className="flex min-h-0 flex-1 flex-col overflow-hidden" tabIndex={-1}>
        {children}
      </main>
    </div>
  );
}
