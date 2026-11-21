"use client";

import { useEffect, useState } from "react";
import { LineChart } from "lucide-react";
import { PageHeader } from "@/components/design-system/page-header";
import { authenticatedJsonFetch } from "@/lib/api-client";
import { PRESENTATION_DELIVERY_BLOCK, RECOMMENDATION_APPROVAL_BLOCK } from "@/lib/enterprise-investments/case-rules";

type CaseRow = {
  id: string;
  caseReference: string;
  requirementSummary: string;
  status: string;
  recommendationStatus: string;
  ownerName?: string | null;
  discoveryAnswers?: Record<string, string>;
  contact?: { name?: string; mobilePrimary?: string; roles?: string[] };
  transactions?: Array<{ id: string; schemeReference: string; status: string }>;
  recommendations?: Array<{ id: string; version: number; status: string }>;
};

type ListPayload = {
  success: boolean;
  data?: { cases: CaseRow[]; investors: Array<{ id: string; name: string; mobilePrimary: string }> };
  error?: { message?: string };
};

export default function InvestmentsPage() {
  const [search, setSearch] = useState("");
  const [cases, setCases] = useState<CaseRow[]>([]);
  const [investors, setInvestors] = useState<Array<{ id: string; name: string; mobilePrimary: string }>>([]);
  const [selected, setSelected] = useState<CaseRow | null>(null);
  const [message, setMessage] = useState("Signed-in employees can review investment cases here.");
  const [busy, setBusy] = useState(false);

  async function load(term = search) {
    setBusy(true);
    try {
      const response = await authenticatedJsonFetch(`/api/investments/cases?search=${encodeURIComponent(term)}`);
      const body = (await response.json()) as ListPayload;
      if (!response.ok || !body.success || !body.data) {
        setMessage(body.error?.message ?? "Investments could not be loaded.");
        setCases([]);
        setInvestors([]);
        return;
      }
      setCases(body.data.cases);
      setInvestors(body.data.investors);
      setSelected((current) => body.data?.cases.find((row) => row.id === current?.id) ?? body.data?.cases[0] ?? null);
      setMessage(`${body.data.cases.length} investment case(s). Recommendations stay draft. No customer email is sent.`);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void load("");
    // Initial desk load only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Investments"
        description="Mutual Fund cases for one investment requirement. These are not loan Opportunities or Deals."
      />
      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(event) => {
          event.preventDefault();
          void load(search);
        }}
      >
        <label className="sr-only" htmlFor="investment-search">Search investors or cases</label>
        <input
          id="investment-search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search investor, mobile, or case reference"
          className="h-10 flex-1 rounded-md border border-border bg-background px-3 text-sm text-foreground"
        />
        <button type="submit" className="h-10 rounded-md bg-primary px-4 text-sm text-primary-foreground" disabled={busy}>
          Search
        </button>
      </form>
      <p className="text-xs text-muted-foreground">{message}</p>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <section className="space-y-3 rounded-xl border border-border bg-card p-3">
          <h2 className="text-sm font-medium text-foreground">Investors</h2>
          {investors.length === 0 ? (
            <p className="text-xs text-muted-foreground">No investor contacts match this search.</p>
          ) : (
            <ul className="space-y-2">
              {investors.map((investor) => (
                <li key={investor.id} className="rounded-md border border-border px-3 py-2 text-sm">
                  <p className="font-medium text-foreground">{investor.name}</p>
                  <p className="text-xs text-muted-foreground">{investor.mobilePrimary}</p>
                </li>
              ))}
            </ul>
          )}
          <h2 className="text-sm font-medium text-foreground">Investment cases</h2>
          {cases.length === 0 ? (
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <LineChart className="h-4 w-4" aria-hidden />
              No cases yet. A Mutual Fund journey submission creates the first case.
            </p>
          ) : (
            <ul className="space-y-2">
              {cases.map((row) => (
                <li key={row.id}>
                  <button
                    type="button"
                    onClick={() => setSelected(row)}
                    className="w-full rounded-md border border-border px-3 py-2 text-left hover:bg-accent hover:text-accent-foreground"
                  >
                    <p className="text-sm font-medium">{row.caseReference}</p>
                    <p className="text-xs text-muted-foreground">{row.contact?.name} · {row.status}</p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="rounded-xl border border-border bg-card p-4">
          {!selected ? (
            <p className="text-sm text-muted-foreground">Select a case to see its requirement, recommendation status, and transactions.</p>
          ) : (
            <div className="space-y-3 text-sm">
              <div>
                <p className="text-xs text-muted-foreground">Case</p>
                <h2 className="text-lg font-semibold text-foreground">{selected.caseReference}</h2>
                <p>{selected.requirementSummary}</p>
              </div>
              <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div><dt className="text-xs text-muted-foreground">Status</dt><dd>{selected.status}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Assigned RM</dt><dd>{selected.ownerName || "Not assigned"}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Recommendation</dt><dd>{selected.recommendationStatus}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Transactions</dt><dd>{summarise(selected.transactions ?? [])}</dd></div>
              </dl>
              <div>
                <p className="text-xs text-muted-foreground">Journey answers</p>
                <ul className="mt-1 space-y-1">
                  {Object.entries(selected.discoveryAnswers ?? {}).map(([key, value]) => (
                    <li key={key}><span className="text-muted-foreground">{key}: </span>{value}</li>
                  ))}
                </ul>
              </div>
              <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">{RECOMMENDATION_APPROVAL_BLOCK}</p>
              <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">{PRESENTATION_DELIVERY_BLOCK}</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function summarise(rows: Array<{ status: string }>) {
  if (rows.length === 0) return "None";
  const counts = new Map<string, number>();
  for (const row of rows) counts.set(row.status, (counts.get(row.status) ?? 0) + 1);
  return [...counts.entries()].map(([status, count]) => `${status} ${count}`).join(", ");
}
