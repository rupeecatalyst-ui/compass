"use client";

import { useEffect, useId, useState } from "react";
import { LivingCompassNeedle } from "@/components/living-compass/living-compass-svg";
import type { SarthiUiLanguage } from "@/config/sarthi-universal";

const CAPTION: Record<SarthiUiLanguage, string> = {
  en: "Finding the right direction",
  hi: "सही दिशा खोज रहे हैं",
  mr: "योग्य दिशा शोधत आहोत",
  gu: "યોગ્ય દિશા શોધી રહ્યા છીએ",
  hinglish: "Sahi direction dhoondh rahe hain",
};

export function SarthiNorthStar({
  language,
  reducedMotion,
}: {
  language: SarthiUiLanguage;
  reducedMotion: boolean;
}) {
  const instanceId = useId().replace(/:/g, "");
  const [phase, setPhase] = useState<"search" | "settle" | "glow">(reducedMotion ? "glow" : "search");

  useEffect(() => {
    if (reducedMotion) return;
    const settle = window.setTimeout(() => setPhase("settle"), 1400);
    const glow = window.setTimeout(() => setPhase("glow"), 2800);
    return () => {
      window.clearTimeout(settle);
      window.clearTimeout(glow);
    };
  }, [reducedMotion]);

  const needleClass = reducedMotion
    ? ""
    : phase === "search"
      ? "sarthi-north-star-search"
      : phase === "settle"
        ? "sarthi-north-star-settle"
        : "sarthi-north-star-hold";

  return (
    <div
      className="flex items-center gap-3 rounded-2xl bg-[#07111f] px-3 py-2"
      aria-live="polite"
      aria-label={CAPTION[language]}
    >
      <div className="relative h-16 w-16 shrink-0">
        <span
          className={`absolute left-1/2 top-0 h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-[#f3d48a] ${
            phase === "glow" && !reducedMotion ? "sarthi-north-star-pulse" : ""
          }`}
          style={{ boxShadow: phase === "glow" ? "0 0 10px rgba(243, 212, 138, 0.85)" : "0 0 4px rgba(243, 212, 138, 0.35)" }}
        />
        <svg viewBox="0 0 80 80" className="h-full w-full" aria-hidden>
          <circle cx="40" cy="40" r="34" fill="#07111f" stroke="#d4af6a" strokeWidth="1.4" />
          <circle cx="40" cy="40" r="28" fill="none" stroke="rgba(212,175,106,0.35)" strokeWidth="0.6" />
          {Array.from({ length: 12 }, (_, index) => {
            const deg = index * 30;
            const rad = (deg * Math.PI) / 180;
            const major = index % 3 === 0;
            const inner = major ? 24 : 26;
            return (
              <line
                key={deg}
                x1={40 + inner * Math.sin(rad)}
                y1={40 - inner * Math.cos(rad)}
                x2={40 + 30 * Math.sin(rad)}
                y2={40 - 30 * Math.cos(rad)}
                stroke={major ? "#d4af6a" : "rgba(212,175,106,0.45)"}
                strokeWidth={major ? 1.1 : 0.6}
                strokeLinecap="round"
              />
            );
          })}
          <g className={needleClass} style={{ transformOrigin: "40px 40px" }}>
            <LivingCompassNeedle glowFilterId={`${instanceId}-glow`} />
          </g>
        </svg>
      </div>
      <p className="text-xs tracking-wide text-[#f3d48a]">{CAPTION[language]}</p>
      <style>{`
        .sarthi-north-star-search { animation: sarthiNorthSearch 1.4s ease-in-out infinite; }
        .sarthi-north-star-settle { animation: sarthiNorthSettle 1.4s ease-out forwards; }
        .sarthi-north-star-hold { transform: rotate(0deg); }
        .sarthi-north-star-pulse { animation: sarthiNorthPulse 1.1s ease-in-out 1; }
        @keyframes sarthiNorthSearch {
          0% { transform: rotate(-18deg); }
          50% { transform: rotate(16deg); }
          100% { transform: rotate(-12deg); }
        }
        @keyframes sarthiNorthSettle {
          0% { transform: rotate(-12deg); }
          40% { transform: rotate(7deg); }
          100% { transform: rotate(0deg); }
        }
        @keyframes sarthiNorthPulse {
          0% { transform: translateX(-50%) scale(1); opacity: 0.7; }
          50% { transform: translateX(-50%) scale(1.18); opacity: 1; }
          100% { transform: translateX(-50%) scale(1); opacity: 1; }
        }
        @media (prefers-reduced-motion: reduce) {
          .sarthi-north-star-search,
          .sarthi-north-star-settle,
          .sarthi-north-star-pulse { animation: none; }
        }
      `}</style>
    </div>
  );
}
