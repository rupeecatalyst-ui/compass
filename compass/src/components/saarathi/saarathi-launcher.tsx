"use client";

import { usePathname } from "next/navigation";
import { useDiscovery } from "@/components/home-loan-experience/discovery/discovery-context";
import { SaarathiLink } from "@/components/saarathi/saarathi-link";
import { SaarathiPortrait } from "@/components/saarathi/saarathi-portrait";
import { SAARATHI_BRAND } from "@/config/saarathi-entry";

const HIDDEN_PREFIXES = ["/quick-compare", "/apply", "/document-upload", "/sarthi"];

export function SaarathiLauncher() {
  const pathname = usePathname() || "/";
  const { isOpen } = useDiscovery();
  if (pathname === "/" || isOpen || HIDDEN_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return null;

  return (
    <SaarathiLink
      data-saarathi-entry="floating"
      className="fixed bottom-4 left-4 z-30 flex items-center gap-2 rounded-full border border-[#d4af6a]/40 bg-[#071428]/95 py-1.5 pl-1.5 pr-1.5 text-sm font-semibold text-white shadow-[0_16px_40px_-24px_rgba(0,0,0,0.8)] backdrop-blur sm:bottom-6 sm:left-auto sm:right-6 sm:pr-4"
    >
      <SaarathiPortrait className="h-10 w-10" />
      <span className="hidden sm:inline">{SAARATHI_BRAND.cta}</span>
      <span className="sr-only sm:hidden">{SAARATHI_BRAND.cta}</span>
    </SaarathiLink>
  );
}
