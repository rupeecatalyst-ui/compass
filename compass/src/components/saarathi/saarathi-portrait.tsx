"use client";

import { useState } from "react";
import { SAARATHI_BRAND } from "@/config/saarathi-entry";
import { cn } from "@/lib/utils";

/** Renders the Founder-approved character file. Does not draw a substitute face. */
export function SaarathiPortrait({ className }: { className?: string }) {
  const [ready, setReady] = useState(true);

  return (
    <div className={cn("relative overflow-hidden rounded-full bg-[#071428]", className)}>
      {ready ? (
        // The approved transparent asset is supplied at this path. It is not generated here.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={SAARATHI_BRAND.asset}
          alt="Saarathi, Your Loan Specialist"
          className="h-full w-full object-cover object-top"
          onError={() => setReady(false)}
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center border border-[#d4af6a]/40 text-xs font-semibold tracking-[0.2em] text-[#d4af6a]">
          S
        </div>
      )}
    </div>
  );
}
