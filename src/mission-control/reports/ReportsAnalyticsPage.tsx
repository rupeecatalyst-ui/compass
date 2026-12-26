"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { authenticatedJsonFetch } from "@/lib/api-client";
import { WorkspaceLoadingState } from "../shared/ui";
import type { MissionControlReportsPack } from "@/types/mission-control-reports";

const EMPTY = {
  from: "",
  to: "",
  product: "",
  lender: "",
  employee: "",
  team: "",
  source: "",
  campaign: "",
  geography: "",
  conversion: "",
};

function amount(value: number | null, availability?: string): string {
  if (availability === "restricted") return "Restricted";
  if (value == null || availability === "unavailable") return "Unavailable";
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(value);
}

export function ReportsAnalyticsPage() {
  const [filters, setFilters] = useState(EMPTY);
  const [pack, setPack] = useState<MissionControlReportsPack | null>(null);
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
    void authenticatedJsonFetch(`/api/mission-control/reports${query ? `?${query}` : ""}`)
      .then(async (res) => {
        const body = (await res.json()) as { data?: MissionControlReportsPack; error?: { message?: string } };
        if (cancelled) return;
        if (!res.ok || !body.data) {
          setPack(null);
          setError(body.error?.message || "Reports are unavailable.");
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
          setError("Reports are unavailable.");
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [query]);

  const exportCsv = () => {
    void authenticatedJsonFetch(`/api/mission-control/reports?export=csv${query ? `&${query}` : ""}`)
      .then(async (res) => {
        if (!res.ok) return;
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = "reports-analytics.csv";
        link.click();
        URL.revokeObjectURL(url);
      })
      .catch(() => undefined);
  };

  if (loading && !pack) return <WorkspaceLoadingState label="Loading reports…" />;

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 overflow-x-hidden pb-10">
      <div className="border-b border-zinc-800 pb-3">
        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-teal-500/80">
          Mission Control · Reports & Analytics
        </p>
        <h1 className="mt-1 text-lg font-semibold text-zinc-50">Historical business, digital, and commercial reports</h1>
        <p className="mt-0.5 text-[12px] text-zinc-500">
          Period analysis from Opportunity, Deal, Accounting, and commercial records. Live operational intelligence remains on Mission Control and Digital Intelligence.
        </p>
      </div>

      {error ? <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-4 text-sm text-zinc-300">{error}</div> : null}

      {pack ? (
        <>
          <p className="text-[12px] text-zinc-400">
            Scope: {pack.recordScope === "isolated_certification" ? "Isolated certification records — not commercial performance" : "Governed records"}
            {" · "}
            As of {new Date(pack.asOf).toLocaleString()}
          </p>

          <div className="grid gap-2 md:grid-cols-5">
            <input className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100" type="date" value={filters.from} onChange={(e) => setFilters((prev) => ({ ...prev, from: e.target.value }))} />
            <input className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100" type="date" value={filters.to} onChange={(e) => setFilters((prev) => ({ ...prev, to: e.target.value }))} />
            <FilterSelect label="Product" value={filters.product} options={pack.filterOptions.products} onChange={(product) => setFilters((prev) => ({ ...prev, product }))} />
            <FilterSelect label="Lender" value={filters.lender} options={pack.filterOptions.lenders} onChange={(lender) => setFilters((prev) => ({ ...prev, lender }))} />
            <FilterSelect label="Employee" value={filters.employee} options={pack.filterOptions.employees} onChange={(employee) => setFilters((prev) => ({ ...prev, employee }))} />
            <FilterSelect label="Team" value={filters.team} options={pack.filterOptions.teams} onChange={(team) => setFilters((prev) => ({ ...prev, team }))} />
            <FilterSelect label="Source" value={filters.source} options={pack.filterOptions.sources} onChange={(source) => setFilters((prev) => ({ ...prev, source }))} />
            <FilterSelect label="Campaign" value={filters.campaign} options={pack.filterOptions.campaigns} onChange={(campaign) => setFilters((prev) => ({ ...prev, campaign }))} />
            <FilterSelect label="Geography" value={filters.geography} options={pack.filterOptions.geographies} onChange={(geography) => setFilters((prev) => ({ ...prev, geography }))} />
            <FilterSelect label="Conversion" value={filters.conversion} options={pack.filterOptions.conversion} onChange={(conversion) => setFilters((prev) => ({ ...prev, conversion }))} />
            <button type="button" onClick={exportCsv} className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs text-zinc-100">
              Export CSV
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["Opportunities", String(pack.opportunityCount)],
              ["Deals", String(pack.dealCount)],
              ["Opportunities with multiple Deals", String(pack.opportunitiesWithMultipleDeals)],
              ["Opportunity to Deal conversion", pack.conversion.ratePct == null ? "Unavailable" : `${pack.conversion.ratePct}%`],
              ["Prior-period Opportunities", String(pack.comparison.opportunityCount)],
              ["Prior-period conversion", pack.comparison.conversion.ratePct == null ? "Unavailable" : `${pack.comparison.conversion.ratePct}%`],
              ["Requested loan amount", amount(pack.requestedAmountTotal, pack.requestedAmountAvailability)],
              ["Sanctioned loan amount", amount(pack.sanctionedAmountTotal, pack.sanctionedAmountAvailability)],
              ["Disbursed loan amount", amount(pack.disbursedAmountTotal, pack.disbursedAmountAvailability)],
              ["Sanctions", String(pack.sanctions)],
              ["Disbursements", String(pack.disbursements)],
              ["Lost Opportunities", String(pack.lostOpportunities)],
              ["Average turnaround days", pack.turnaroundDaysAverage == null ? "Unavailable" : String(pack.turnaroundDaysAverage)],
              ["Digital enquiries", String(pack.digital.identifiedEnquiries)],
              ["Unidentified journey starts", String(pack.digital.unidentifiedJourneyStarts)],
              ["Digital opportunities", String(pack.digital.opportunitiesCreated)],
              ["Assessments completed", String(pack.digital.assessmentsCompleted)],
              ["Digital Deal conversion", pack.digital.conversion.ratePct == null ? "Unavailable" : `${pack.digital.conversion.ratePct}%`],
              ["Campaign spend / ROI", "Unavailable"],
              ["Page visits / PIN", "Unavailable"],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border border-zinc-800 bg-zinc-950 p-3">
                <p className="text-[11px] uppercase tracking-wide text-zinc-500">{label}</p>
                <p className="mt-1 text-sm font-semibold text-zinc-50">{value}</p>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-zinc-500">{pack.conversion.definition}</p>

          <div className="grid gap-4 lg:grid-cols-2">
            <SummaryList title="Lead sources" rows={pack.sources} />
            <SummaryList title="Products" rows={pack.products} />
            <SummaryList title="Lenders" rows={pack.lenders} />
            <SummaryList title="Employees" rows={pack.employees} />
            <SummaryList title="Referral / partner" rows={pack.partners} />
            <SummaryList title="Geography" rows={pack.geography} />
            <SummaryList title="Deal stages" rows={pack.stages} />
            <SummaryList title="Lost reasons" rows={pack.lostReasons} />
            <SummaryList title="Digital sources" rows={pack.digital.sources} />
            <SummaryList title="Digital campaigns" rows={pack.digital.campaigns} />
            <SummaryList title="Digital eligibility" rows={pack.digital.eligibility} />
            <SummaryList title="Digital daily trend" rows={pack.digital.daily} />
            <SummaryList title="Digital hourly trend" rows={pack.digital.hourly} />
            <SummaryList title="Digital journey funnel" rows={pack.digital.journeyFunnel} />
          </div>

          <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">Financial recognition</p>
            <ul className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {pack.financialCategories.map((row) => (
                <li key={row.id} className="rounded border border-zinc-800 px-3 py-2">
                  <p className="text-[11px] text-zinc-500">{row.label}</p>
                  <p className="text-sm font-semibold text-zinc-50">{amount(row.amount, row.availability)}</p>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[11px] text-zinc-500">
              Profitability: {amount(pack.profitability, pack.profitabilityAvailability)}
            </p>
            <SummaryList title="Collection ageing" rows={pack.collectionAgeing} />
          </div>

          <div className="overflow-x-auto rounded-lg border border-zinc-800">
            <table className="min-w-full text-left text-xs text-zinc-200">
              <thead className="bg-zinc-950 text-[11px] uppercase tracking-wide text-zinc-500">
                <tr>
                  {["Record", "Kind", "Product", "Source / lender", "Status", "Amount", "Drill-down"].map((heading) => (
                    <th key={heading} className="px-3 py-2 font-medium">{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {pack.register.map((row) => (
                  <tr key={`${row.kind}-${row.id}`} className="border-t border-zinc-800">
                    <td className="px-3 py-2">{row.label}</td>
                    <td className="px-3 py-2">{row.kind}</td>
                    <td className="px-3 py-2">{row.productLabel}</td>
                    <td className="px-3 py-2">{row.sourceLabel}</td>
                    <td className="px-3 py-2">{row.status}</td>
                    <td className="px-3 py-2">{amount(row.amount, row.amountAvailability)}</td>
                    <td className="px-3 py-2">
                      <Link className="text-teal-400 hover:underline" href={row.href}>Open</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="space-y-1 text-[12px] text-zinc-500">
            {pack.notes.map((note) => (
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
