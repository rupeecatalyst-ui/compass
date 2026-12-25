"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { buildSaarathiAssessmentView } from "@/lib/digital-lead-workbench/saarathi-assessment-view";
import type { DigitalLeadAssessmentProfile } from "@/types/digital-lead-workbench";

function FactGrid({ rows }: { rows: { label: string; value: string }[] }) {
  return (
    <dl className="grid gap-2 sm:grid-cols-2">
      {rows.map((row) => (
        <div key={row.label} className="rounded-md border bg-muted/20 px-2.5 py-2">
          <dt className="text-[11px] text-muted-foreground">{row.label}</dt>
          <dd className="text-sm">{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2 rounded-lg border p-2.5">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h3>
      {children}
    </section>
  );
}

export function SaarathiAssessmentReport({
  report,
  profile,
  fallbackObjective,
  fallbackEmployment,
  converted,
}: {
  report: Record<string, unknown> | null;
  profile: DigitalLeadAssessmentProfile | null;
  fallbackObjective?: string | null;
  fallbackEmployment?: string | null;
  converted?: boolean;
}) {
  const view = buildSaarathiAssessmentView({
    report,
    profile,
    fallbackObjective,
    fallbackEmployment,
    converted,
  });

  if (!view) {
    return <p className="text-sm text-muted-foreground">No Saarathi assessment is available for this lead.</p>;
  }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={cn(
            "rounded-full border px-2 py-0.5 text-[11px] font-medium",
            view.statusTone === "indicative" && "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
            view.statusTone === "preliminary" && "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200",
            view.statusTone === "unknown" && "border-border bg-muted text-foreground",
          )}
        >
          {view.statusLabel}
        </span>
        <p className="text-xs text-muted-foreground">Employee-readable Saarathi assessment. Indicative guidance only.</p>
      </div>

      <Section title="Customer objective">
        <p className="text-sm">{view.objective}</p>
      </Section>

      <Section title="Employment and financial profile">
        <FactGrid rows={view.financialProfile} />
      </Section>

      <Section title="Loan requirement">
        <FactGrid rows={view.loanRequirement} />
      </Section>

      <Section title="Existing obligations">
        {view.obligations.length ? (
          <ul className="space-y-1.5 text-sm">
            {view.obligations.map((row) => (
              <li key={row.label}>
                <span className="text-xs text-muted-foreground">{row.label}: </span>
                {row.value}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No existing obligations were stored.</p>
        )}
      </Section>

      {view.currentPosition ? (
        <Section title="Current position">
          <p className="text-sm">{view.currentPosition}</p>
        </Section>
      ) : null}

      {view.calculations.length ? (
        <Section title="Financial calculations">
          <FactGrid rows={view.calculations} />
        </Section>
      ) : null}

      {view.strategies.length ? (
        <Section title="Financial strategies">
          <ul className="list-disc space-y-1 pl-4 text-sm">
            {view.strategies.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </Section>
      ) : null}

      {view.scenarios.length ? (
        <Section title="Calculated scenarios">
          <ul className="space-y-1.5 text-sm">
            {view.scenarios.map((item) => (
              <li key={item.label}>
                <p className="font-medium">{item.label}</p>
                <p className="text-muted-foreground">{item.detail}</p>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <Section title="Potential product pathways">
        <p className="text-xs text-muted-foreground">Preliminary pathways from the stored Saarathi assessment. These are not governed lender decisions.</p>
        {view.pathways.length ? (
          <ul className="space-y-1.5">
            {view.pathways.map((item) => (
              <li key={item.label} className="rounded-md border px-2.5 py-2">
                <p className="text-sm font-medium">{item.label}</p>
                <p className="text-xs text-muted-foreground">{item.reason}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No product pathways were stored.</p>
        )}
      </Section>

      <Section title="Governed eligibility and lender matches">
        {view.lenderMatches.length ? (
          <>
            <p className="text-xs text-muted-foreground">Stored published-programme matches only. Credit decisions remain with lenders.</p>
            <ul className="space-y-1.5">
              {view.lenderMatches.map((item) => (
                <li key={`${item.name}-${item.rate}`} className="rounded-md border px-2.5 py-2">
                  <p className="text-sm font-medium">{item.name}</p>
                  <p className="text-xs text-muted-foreground">{item.rate}</p>
                  <p className="text-xs">{item.reason}</p>
                </li>
              ))}
            </ul>
            {view.recommendationClarification ? <p className="text-xs text-muted-foreground">{view.recommendationClarification}</p> : null}
          </>
        ) : (
          <p className="text-sm text-muted-foreground">No governed lender recommendations are stored on this assessment.</p>
        )}
      </Section>

      <Section title="Missing information">
        {view.missing.length ? (
          <ul className="list-disc space-y-1 pl-4 text-sm">
            {view.missing.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No missing assessment fields were identified from the stored record.</p>
        )}
      </Section>

      <Section title="Recommended next action">
        <p className="text-sm">{view.nextAction}</p>
      </Section>

      {view.assumptions.length || view.limitations.length ? (
        <Section title="Assumptions and limitations">
          {view.assumptions.length ? (
            <div>
              <p className="text-[11px] text-muted-foreground">Assumptions</p>
              <ul className="list-disc space-y-1 pl-4 text-sm">
                {view.assumptions.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {view.limitations.length ? (
            <div>
              <p className="text-[11px] text-muted-foreground">Limitations</p>
              <ul className="list-disc space-y-1 pl-4 text-sm">
                {view.limitations.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </Section>
      ) : null}
    </div>
  );
}
