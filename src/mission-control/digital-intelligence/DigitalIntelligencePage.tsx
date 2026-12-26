"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { authenticatedJsonFetch } from "@/lib/api-client";
import { WorkspaceLoadingState } from "../shared/ui";
import type { MissionControlDigitalIntelligenceResponse } from "@/types/mission-control-digital-intelligence";

const EMPTY_FILTERS = {
  from: "",
  to: "",
  hour: "",
  product: "",
  geography: "",
  source: "",
  campaign: "",
  employee: "",
  eligibility: "",
  conversion: "",
};

function formatAmount(value: number | null): string {
  if (value == null) return "Unavailable";
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(value);
}

export function DigitalIntelligencePage() {
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [pack, setPack] = useState<MissionControlDigitalIntelligenceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const query = useMemo(() => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) {
      if (value) params.set(key, value);
    }
    return params.toString();
  }, [filters]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void authenticatedJsonFetch(`/api/mission-control/digital-intelligence${query ? `?${query}` : ""}`)
      .then(async (res) => {
        const body = (await res.json()) as {
          success?: boolean;
          data?: MissionControlDigitalIntelligenceResponse;
          error?: { message?: string };
        };
        if (cancelled) return;
        if (!res.ok || !body.data) {
          setPack(null);
          setError(body.error?.message || "Digital intelligence is unavailable.");
          setLoading(false);
          return;
        }
        setPack(body.data);
        setError(null);
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) {
          setPack(null);
          setError("Digital intelligence is unavailable.");
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [query]);

  if (loading && !pack) {
    return <WorkspaceLoadingState label="Loading digital intelligence…" />;
  }

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 pb-10">
      <div className="border-b border-zinc-800 pb-3">
        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-teal-500/80">
          Mission Control · Digital Business Intelligence
        </p>
        <h1 className="mt-1 text-lg font-semibold text-zinc-50">Digital acquisition and live enquiry register</h1>
        <p className="mt-0.5 text-[12px] text-zinc-500">
          Live operational visibility from Digital Lead Workbench, COMPASS journeys, Opportunity, and Deal records.
          Historical reconciliation and exports remain Milestone 06.
        </p>
      </div>

      {error ? (
        <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-4 text-sm text-zinc-300">{error}</div>
      ) : null}

      {pack ? (
        <>
          <p className="text-[12px] text-zinc-400">
            Scope: {pack.recordScope === "isolated_certification" ? "Isolated certification records — not commercial performance" : "Governed records"}
            {" · "}
            As of {new Date(pack.asOf).toLocaleString()}
            {" · "}
            Filtered enquiries {pack.filteredCount}
          </p>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["Identified enquiries", String(pack.identifiedEnquiries)],
              ["Unidentified journey starts", String(pack.unidentifiedJourneyStarts)],
              ["Opportunities created", String(pack.opportunitiesCreated)],
              ["Peak enquiry hour", pack.peakHourLabel],
              ["Assessments completed", String(pack.assessmentsCompleted)],
              ["Lender-match assessments", String(pack.lenderMatchAssessments)],
              ["Documents uploaded", String(pack.documentsUploaded)],
              ["Linked Deals", String(pack.dealsLinked)],
              ["Campaign spend", "Unavailable"],
              ["Marketing ROI", "Unavailable"],
              ["Locality / PIN", "Unavailable"],
              ["Page visits", "Unavailable"],
              ["Landing page", pack.availability.landingPage === "actual" ? "Captured" : "Unavailable"],
              ["Advertisement creative", pack.availability.advertisementCreative === "actual" ? "Captured" : "Unavailable"],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border border-zinc-800 bg-zinc-950 p-3">
                <p className="text-[11px] uppercase tracking-wide text-zinc-500">{label}</p>
                <p className="mt-1 text-sm font-semibold text-zinc-50">{value}</p>
              </div>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <SummaryList title="Sources" rows={pack.sources} />
            <SummaryList title="Products" rows={pack.products} />
            <SummaryList title="Geography (captured city / state)" rows={pack.geography} />
            <SummaryList title="Eligibility" rows={pack.eligibility} />
            <SummaryList title="Journey funnel" rows={pack.journeyFunnel} />
            <SummaryList title="Conversion funnel" rows={pack.conversionFunnel} />
          </div>

          <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">Management filters</p>
            <div className="mt-3 grid gap-2 md:grid-cols-5">
              <input className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100" type="date" value={filters.from} onChange={(e) => setFilters((prev) => ({ ...prev, from: e.target.value }))} />
              <input className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100" type="date" value={filters.to} onChange={(e) => setFilters((prev) => ({ ...prev, to: e.target.value }))} />
              <select className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100" value={filters.hour} onChange={(e) => setFilters((prev) => ({ ...prev, hour: e.target.value }))}>
                <option value="">All hours</option>
                {Array.from({ length: 24 }, (_, hour) => (
                  <option key={hour} value={String(hour)}>{`${String(hour).padStart(2, "0")}:00`}</option>
                ))}
              </select>
              <FilterSelect label="Product" value={filters.product} options={pack.filterOptions.products} onChange={(product) => setFilters((prev) => ({ ...prev, product }))} />
              <FilterSelect label="Geography" value={filters.geography} options={pack.filterOptions.geographies} onChange={(geography) => setFilters((prev) => ({ ...prev, geography }))} />
              <FilterSelect label="Source" value={filters.source} options={pack.filterOptions.sources} onChange={(source) => setFilters((prev) => ({ ...prev, source }))} />
              <FilterSelect label="Campaign" value={filters.campaign} options={pack.filterOptions.campaigns} onChange={(campaign) => setFilters((prev) => ({ ...prev, campaign }))} />
              <select className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100" value={filters.employee} onChange={(e) => setFilters((prev) => ({ ...prev, employee: e.target.value }))}>
                <option value="">All employees</option>
                {pack.filterOptions.employees.map((row) => (
                  <option key={row.id} value={row.id}>{row.label}</option>
                ))}
              </select>
              <FilterSelect label="Eligibility" value={filters.eligibility} options={pack.filterOptions.eligibility} onChange={(eligibility) => setFilters((prev) => ({ ...prev, eligibility }))} />
              <FilterSelect label="Conversion" value={filters.conversion} options={pack.filterOptions.conversion} onChange={(conversion) => setFilters((prev) => ({ ...prev, conversion }))} />
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-zinc-800">
            <table className="min-w-full text-left text-xs text-zinc-200">
              <thead className="bg-zinc-950 text-[11px] uppercase tracking-wide text-zinc-500">
                <tr>
                  {["Received", "Reference", "Product", "Amount", "Geography", "Source / campaign", "Status", "Eligibility", "Employee", "Last activity", "Links"].map((heading) => (
                    <th key={heading} className="px-3 py-2 font-medium">{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {pack.register.map((row) => (
                  <tr key={row.leadKey} className="border-t border-zinc-800">
                    <td className="whitespace-nowrap px-3 py-2">{new Date(row.receivedAt).toLocaleString()}</td>
                    <td className="px-3 py-2">{row.customerOrJourneyRef}</td>
                    <td className="px-3 py-2">{row.productLabel}</td>
                    <td className="px-3 py-2">{formatAmount(row.requestedAmount)}</td>
                    <td className="px-3 py-2">{row.geographyLabel}</td>
                    <td className="px-3 py-2">{row.sourceLabel}<br /><span className="text-zinc-500">{row.campaignLabel}</span></td>
                    <td className="px-3 py-2">{row.journeyOrOpportunityStatus}</td>
                    <td className="px-3 py-2">{row.eligibilityStatus}</td>
                    <td className="px-3 py-2">{row.assignedLabel}</td>
                    <td className="whitespace-nowrap px-3 py-2">{row.lastActivityAt ? new Date(row.lastActivityAt).toLocaleString() : "Unavailable"}</td>
                    <td className="px-3 py-2">
                      <Link className="text-teal-400 hover:underline" href={row.workbenchHref}>Workbench</Link>
                      {row.opportunityHref ? (
                        <>
                          {" · "}
                          <Link className="text-teal-400 hover:underline" href={row.opportunityHref}>Opportunity</Link>
                        </>
                      ) : null}
                      {row.dealRefs.map((deal) => (
                        <span key={deal.dealId}>
                          {" · "}
                          <Link className="text-teal-400 hover:underline" href={deal.href}>{deal.dealNumber}</Link>
                        </span>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {pack.register.length === 0 ? (
              <p className="px-3 py-4 text-sm text-zinc-500">No digital enquiries match the selected filters.</p>
            ) : null}
          </div>

          <ul className="space-y-1 text-[12px] text-zinc-500">
            {pack.commercialNotes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}

function SummaryList({ title, rows }: { title: string; rows: Array<{ name: string; value: number }> }) {
  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">{title}</p>
      <ul className="mt-2 space-y-1 text-xs text-zinc-200">
        {rows.slice(0, 8).map((row) => (
          <li key={row.name} className="flex justify-between gap-3">
            <span>{row.name}</span>
            <span className="tabular-nums text-zinc-400">{row.value}</span>
          </li>
        ))}
        {rows.length === 0 ? <li className="text-zinc-500">No captured values</li> : null}
      </ul>
    </div>
  );
}

function FilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  return (
    <select className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{`All ${label.toLowerCase()}`}</option>
      {options.map((option) => (
        <option key={option} value={option}>{option}</option>
      ))}
    </select>
  );
}
