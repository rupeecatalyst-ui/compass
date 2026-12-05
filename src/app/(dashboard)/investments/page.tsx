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
  contact?: { name?: string; mobilePrimary?: string };
  transactions?: Array<{ id: string; schemeReference: string; status: string }>;
  recommendations?: Array<{
    id: string;
    version: number;
    status: string;
    lines?: Array<{ id: string; schemeLabel: string; allocationAmount: string; allocationPercent?: string | null }>;
  }>;
  audits?: Array<{ id: string; action: string; createdAt: string }>;
  suitabilityAssessments?: Array<{ id: string; version: number; status: string }>;
  presentations?: Array<{ id: string; version: number; approvalStatus: string; deliveryStatus: string }>;
};

type ListPayload = {
  success: boolean;
  data?: {
    cases: CaseRow[];
    investors: Array<{ id: string; name: string; mobilePrimary: string }>;
    page: number;
    pageSize: number;
    total: number;
  };
  error?: { message?: string };
};

export default function InvestmentsPage() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const [cases, setCases] = useState<CaseRow[]>([]);
  const [investors, setInvestors] = useState<Array<{ id: string; name: string; mobilePrimary: string }>>([]);
  const [selected, setSelected] = useState<CaseRow | null>(null);
  const [message, setMessage] = useState("Loading investment cases you are allowed to see.");
  const [busy, setBusy] = useState(false);

  async function load(term = search, nextPage = page) {
    setBusy(true);
    try {
      const response = await authenticatedJsonFetch(
        `/api/investments/cases?search=${encodeURIComponent(term)}&page=${nextPage}&pageSize=25`,
      );
      const body = (await response.json()) as ListPayload;
      if (!response.ok || !body.success || !body.data) {
        setMessage(body.error?.message ?? "Investments could not be loaded.");
        setCases([]);
        setInvestors([]);
        setSelected(null);
        return;
      }
      setCases(body.data.cases);
      setInvestors(body.data.investors);
      setPage(body.data.page);
      setPageSize(body.data.pageSize);
      setTotal(body.data.total);
      setSelected((current) => body.data?.cases.find((row) => row.id === current?.id) ?? body.data?.cases[0] ?? null);
      setMessage(
        body.data.total === 0
          ? "No investment cases are visible for your access."
          : `${body.data.total} visible case(s). Recommendations stay draft. No customer email is sent.`,
      );
    } catch {
      setMessage("Investments could not be loaded.");
      setCases([]);
      setSelected(null);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void load("", 1);
    // Initial desk load only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const latestLines = selected?.recommendations?.[0]?.lines ?? [];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Investments"
        description="Internal preview. Mutual Fund cases you are assigned, or that sit in your reporting line. These are not loan Opportunities or Deals."
      />
      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(event) => {
          event.preventDefault();
          void load(search, 1);
        }}
      >
        <label className="sr-only" htmlFor="investment-search">Search visible investors or cases</label>
        <input
          id="investment-search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search a visible investor, mobile, or case reference"
          className="h-10 flex-1 rounded-md border border-border bg-background px-3 text-sm text-foreground"
        />
        <button type="submit" className="h-10 rounded-md bg-primary px-4 text-sm text-primary-foreground" disabled={busy}>
          {busy ? "Searching" : "Search"}
        </button>
      </form>
      <p className="text-xs text-muted-foreground">{message}</p>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <section className="space-y-3 rounded-xl border border-border bg-card p-3">
          <h2 className="text-sm font-medium text-foreground">Investors on this page</h2>
          {investors.length === 0 ? (
            <p className="text-xs text-muted-foreground">No visible investor matches this search.</p>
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
              {busy ? "Loading cases." : "Nothing to show for this page."}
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
          <div className="flex items-center justify-between gap-2 text-xs">
            <button type="button" className="rounded-md border border-border px-3 py-2" disabled={busy || page <= 1} onClick={() => void load(search, page - 1)}>Previous</button>
            <span className="text-muted-foreground">Page {page} of {pageCount}</span>
            <button type="button" className="rounded-md border border-border px-3 py-2" disabled={busy || page >= pageCount} onClick={() => void load(search, page + 1)}>Next</button>
          </div>
        </section>
        <section className="rounded-xl border border-border bg-card p-4">
          {!selected ? (
            <p className="text-sm text-muted-foreground">Select a case to see its requirement, recommendation lines, and transactions.</p>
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
                <div><dt className="text-xs text-muted-foreground">Suitability</dt><dd>{selected.suitabilityAssessments?.[0]?.status || "Not recorded"}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Presentation</dt><dd>{selected.presentations?.[0] ? `v${selected.presentations[0].version} · ${selected.presentations[0].approvalStatus} · ${selected.presentations[0].deliveryStatus}` : "Not prepared"}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Transactions</dt><dd>{summarise(selected.transactions ?? [])}</dd></div>
              </dl>
              <div>
                <p className="text-xs text-muted-foreground">Proposed lines</p>
                {latestLines.length === 0 ? <p>No draft lines.</p> : (
                  <ul className="mt-1 space-y-1">
                    {latestLines.map((line) => (
                      <li key={line.id}>{line.schemeLabel} · {String(line.allocationAmount)}{line.allocationPercent ? ` · ${line.allocationPercent}%` : ""}</li>
                    ))}
                  </ul>
                )}
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Journey answers</p>
                <ul className="mt-1 space-y-1">
                  {Object.entries(selected.discoveryAnswers ?? {}).map(([key, value]) => (
                    <li key={key}><span className="text-muted-foreground">{key}: </span>{String(value)}</li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Activity</p>
                {(selected.audits ?? []).length === 0 ? <p>No activity yet.</p> : (
                  <ul className="mt-1 space-y-1">
                    {(selected.audits ?? []).map((audit) => (
                      <li key={audit.id}>{audit.action}</li>
                    ))}
                  </ul>
                )}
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
