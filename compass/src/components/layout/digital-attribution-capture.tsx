"use client";

import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { rememberFirstTouchAttribution } from "@/lib/digital-attribution";

/** First-party session continuity for campaign landing attribution. No external pixels. */
export function DigitalAttributionCapture() {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => {
    if (typeof window === "undefined") return;
    rememberFirstTouchAttribution(window.sessionStorage, searchParams.toString(), pathname || "/");
  }, [pathname, searchParams]);

  return null;
}
