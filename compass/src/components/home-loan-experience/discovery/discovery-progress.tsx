"use client";

import { Check } from "lucide-react";
import { discoveryProgressStages, questionStageIndex, stepToStageIndex } from "@/config/home-loan-discovery";
import { cn } from "@/lib/utils";

export function DiscoveryProgress({
  step,
  productCode,
  question,
}: {
  step: string;
  productCode?: string | null;
  question?: { fieldId: string; position: number; total: number } | null;
}) {
  const stages = discoveryProgressStages(productCode);
  const current = question && step !== "application"
    ? questionStageIndex(question.fieldId, productCode)
    : stepToStageIndex(step, productCode);

  return (
    <nav aria-label="Journey progress" className="min-w-0 flex-1">
      <p className="flex items-center justify-center gap-2 text-center text-xs font-medium text-foreground sm:hidden">
        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-primary/40 bg-primary/[0.1] text-[10px] text-primary">
          {Math.min(current + 1, stages.length)}
        </span>
        <span className="min-w-0">{stages[Math.min(current, stages.length - 1)]}</span>
      </p>
      <ol className="hidden flex-wrap items-center justify-center gap-1 pb-1 sm:flex">
        {stages.map((label, index) => {
          const done = index < current;
          const active = index === current;
          return (
            <li key={label} className="flex shrink-0 items-center gap-1">
              <div
                className={cn(
                  "flex items-center gap-1 rounded-full border px-1.5 py-1 sm:px-2",
                  active && "border-primary/40 bg-primary/[0.1]",
                  done && !active && "border-primary/25 bg-primary/[0.05]",
                  !done && !active && "border-white/[0.06] bg-white/[0.02]",
                )}
              >
                <span
                  className={cn(
                    "flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px]",
                    (done || active) && "text-primary",
                    !done && !active && "text-muted-foreground",
                  )}
                >
                  {done ? <Check className="h-3 w-3" /> : index + 1}
                </span>
                <span
                  className={cn(
                    "whitespace-nowrap text-[10px] font-medium",
                    active ? "text-foreground" : "hidden text-muted-foreground lg:inline",
                  )}
                >
                  {label}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
      {question ? (
        <div className="mx-auto mt-2 flex max-w-xs items-center gap-2" data-question-progress>
          <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/[0.08]">
            <div
              className="h-full rounded-full bg-primary/70 transition-[width] duration-300"
              style={{ width: `${Math.round((question.position / Math.max(question.total, 1)) * 100)}%` }}
            />
          </div>
          <span className="whitespace-nowrap text-[11px] tabular-nums text-muted-foreground">
            {question.position} of {question.total}
          </span>
        </div>
      ) : null}
    </nav>
  );
}
