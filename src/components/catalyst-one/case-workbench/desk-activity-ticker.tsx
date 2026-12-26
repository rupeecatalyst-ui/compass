"use client";

import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";

export function DeskActivityTicker({
  dateLabel,
  items,
  expanded,
}: {
  dateLabel: string;
  items: string[];
  expanded?: boolean;
}) {
  const lines = useMemo(() => {
    const texts = items.map((item) => item.trim()).filter(Boolean);
    return texts.length ? texts : [dateLabel || "Not Specified"];
  }, [dateLabel, items]);
  const lineKey = lines.join("|");
  const [index, setIndex] = useState(0);

  useEffect(() => {
    setIndex(0);
  }, [lineKey]);

  useEffect(() => {
    if (lines.length < 2) return;
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % lines.length);
    }, 4200);
    return () => window.clearInterval(timer);
  }, [lines]);

  const fullText = [dateLabel, ...lines.filter((line) => line !== dateLabel)].filter(Boolean).join(" · ");

  return (
    <div className="h-5 overflow-hidden" title={fullText} aria-label={fullText}>
      <div
        className="transition-transform duration-500"
        style={{ transform: `translateY(-${index * 1.25}rem)` }}
      >
        {lines.map((line) => (
          <p
            key={line}
            className={cn(
              "h-5 truncate text-[11px] leading-5 text-muted-foreground",
              expanded ? "max-w-full" : "max-w-[14rem]",
            )}
          >
            <span className="text-foreground/80">{dateLabel}</span>
            {line !== dateLabel ? <span>{` · ${line}`}</span> : null}
          </p>
        ))}
      </div>
    </div>
  );
}
