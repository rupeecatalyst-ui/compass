"use client";

import { useCallback, useEffect, useState } from "react";
import { formatInr, formatPercent, explainNetUnavailable } from "@/lib/enterprise-commercial-accounting";
import {
  commercialAccountingClient,
  type CommercialMetricsResponse,
  type RevenueAccountRow,
} from "@/lib/enterprise-commercial-accounting/client";

type View = "overview" | "revenue" | "partner" | "advantage";

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border bg-card px-3 py-2">
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-sm font-semibold text-foreground">{value}</p>
    </div>
  );
}

function money(value: number | null | undefined) {
  return formatInr(value);
}

export function CommercialAccountingPanels(props: {
  view: View;
  canApprove: boolean;
  focusCaseId?: string | null;
}) {
  const [metrics, setMetrics] = useState<CommercialMetricsResponse | null>(null);
  const [financialYear, setFinancialYear] = useState("");
  const [rows, setRows] = useState<RevenueAccountRow[]>([]);
  const [obligations, setObligations] = useState<Array<Record<string, unknown>>>([]);
  const [detail, setDetail] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      if (props.view === "overview") setMetrics(await commercialAccountingClient.metrics({ financialYear: financialYear || undefined }));
      if (props.view === "revenue") {
        const result = await commercialAccountingClient.registry({
          ...(query ? { q: query } : {}),
          ...(status ? { status } : {}),
        });
        setRows(result.items);
      }
      if (props.view === "partner" || props.view === "advantage") {
        const result = await commercialAccountingClient.obligations();
        setObligations(result.items);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Commercial accounting is unavailable");
    }
  }, [props.view, query, status, financialYear]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (props.focusCaseId) void openCase(props.focusCaseId);
  }, [props.focusCaseId]);

  async function openCase(caseId: string) {
    setError(null);
    try {
      setDetail(await commercialAccountingClient.caseDetail(caseId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Account could not be opened");
    }
  }

  async function act(body: Record<string, unknown>) {
    setMessage(null);
    setError(null);
    try {
      const result = await commercialAccountingClient.post(body);
      setMessage("Saved.");
      if (Array.isArray(result.settlements)) setDetail(result);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed");
    }
  }

  function exportRows() {
    const header = ["Customer", "Deal", "Product", "Lender", "Owner", "Disbursement date", "Disbursed", "Commission %", "Gross revenue", "Billing party", "Settled", "Outstanding", "Status"];
    const lines = rows.map((row) =>
      [row.customerName, row.dealNumber, row.product, row.lender, row.ownerName, row.disbursementDate, row.actualDisbursed, row.commissionPercent, row.grossCommercialRevenue, row.billingParty, row.revenueSettled, row.revenueOutstanding, row.status]
        .map((value) => `"${String(value ?? "").replace(/"/g, '""')}"`)
        .join(","),
    );
    const blob = new Blob([[header.join(","), ...lines].join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "revenue-accounts.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  const period = metrics?.period;
  const organisation = metrics?.organisation;

  return (
    <div className="min-w-0 space-y-3">
      {error ? <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p> : null}
      {message ? <p className="text-xs text-muted-foreground">{message}</p> : null}
      {props.view === "overview" && period && organisation ? (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <input value={financialYear} onChange={(event) => setFinancialYear(event.target.value)} placeholder="Financial year 2025-26" className="h-8 w-40 rounded-md border border-border bg-background px-2 text-xs" />
          </div>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            <Metric label="Total business disbursed" value={money(period.totalBusinessDisbursed)} />
            <Metric label="Revenue pending confirmation" value={money(period.revenuePendingConfirmation)} />
            <Metric label="Gross commercial revenue" value={money(period.grossCommercialRevenue)} />
            <Metric label="Revenue settled" value={money(period.revenueSettled)} />
            <Metric label="Revenue outstanding" value={money(period.revenueOutstanding)} />
            <Metric label="Partner commitments" value={money(organisation.partnerPayoutCommitments)} />
            <Metric label="Partner settled" value={money(organisation.partnerPayoutsSettled)} />
            <Metric label="Partner outstanding" value={money(organisation.partnerPayoutsOutstanding)} />
            <Metric label="Advantage commitments" value={money(organisation.advantageCommitments)} />
            <Metric label="Advantage settled" value={money(organisation.advantageSettlements)} />
            <Metric label="Advantage outstanding" value={money(organisation.advantageOutstanding)} />
            <Metric label="Net commercial revenue" value={organisation.netCommercialRevenue == null ? "Unavailable" : money(organisation.netCommercialRevenue)} />
            <Metric label="Collection efficiency" value={period.collectionEfficiency == null ? "Not available" : `${(period.collectionEfficiency * 100).toFixed(2)}%`} />
          </div>
          {organisation.netCommercialRevenue == null ? (
            <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-foreground">{explainNetUnavailable(organisation.netUnavailableReason)}</p>
          ) : null}
          <p className="text-xs text-muted-foreground">
            Figures use the commercial derivation as of {metrics.asOf} ({metrics.timeZone}). Revenue stays with the Deal owner. Historical invoice receipts are not included in revenue settled. {period.historical.limitation}
          </p>
        </section>
      ) : null}
      {props.view === "revenue" ? (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search customer, deal, product, lender" className="h-8 min-w-56 rounded-md border border-border bg-background px-2 text-xs" />
            <select value={status} onChange={(event) => setStatus(event.target.value)} className="h-8 rounded-md border border-border bg-background px-2 text-xs">
              <option value="">All statuses</option>
              {["Confirmation Pending", "Revenue Pending", "Billing Pending", "Payment Pending", "Partially Paid", "Closed", "Historical invoice"].map((item) => <option key={item}>{item}</option>)}
            </select>
            <button type="button" onClick={() => void load()} className="h-8 rounded-md bg-teal-700 px-3 text-xs text-white">Apply</button>
            <button type="button" onClick={exportRows} className="h-8 rounded-md border border-border px-3 text-xs">Export</button>
          </div>
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full min-w-[72rem] text-left text-xs">
              <thead className="bg-muted/40 text-muted-foreground">
                <tr>
                  {["Customer", "Deal", "Product", "Lender", "Owner", "Disbursement date", "Disbursed", "Commission", "Gross revenue", "Billing party", "Settled", "Outstanding", "Status", ""].map((heading) => (
                    <th key={heading} className="px-2 py-2 font-medium">{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="border-t border-border">
                    <td className="px-2 py-2">{row.customerName ?? "—"}</td>
                    <td className="px-2 py-2">{row.dealNumber ?? "—"}</td>
                    <td className="px-2 py-2">{row.product ?? "—"}</td>
                    <td className="px-2 py-2">{row.lender ?? "—"}</td>
                    <td className="px-2 py-2">{row.ownerName ?? row.ownerUserId ?? "—"}</td>
                    <td className="px-2 py-2">{row.disbursementDate ?? "—"}</td>
                    <td className="px-2 py-2">{row.actualDisbursed == null ? "Not confirmed" : money(row.actualDisbursed)}</td>
                    <td className="px-2 py-2">{formatPercent(row.commissionPercent)}</td>
                    <td className="px-2 py-2">{money(row.grossCommercialRevenue)}</td>
                    <td className="px-2 py-2">{row.billingParty ?? "Not selected"}</td>
                    <td className="px-2 py-2">{money(row.revenueSettled)}</td>
                    <td className="px-2 py-2">{money(row.revenueOutstanding)}</td>
                    <td className="px-2 py-2">{row.status}</td>
                    <td className="px-2 py-2"><button type="button" className="text-teal-700 underline" onClick={() => void openCase(row.id)}>Open Account</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {detail ? <AccountDetail detail={detail} canApprove={props.canApprove} onAct={act} /> : null}
        </section>
      ) : null}
      {props.view === "partner" || props.view === "advantage" ? (
        <ObligationList kind={props.view} items={obligations} canApprove={props.canApprove} onAct={act} />
      ) : null}
    </div>
  );
}

function AccountDetail(props: {
  detail: Record<string, unknown>;
  canApprove: boolean;
  onAct: (body: Record<string, unknown>) => Promise<void>;
}) {
  const detail = props.detail;
  const partner = detail.partner as Record<string, unknown> | null;
  const advantage = detail.advantage as Record<string, unknown> | null;
  const net = detail.opportunityNet as Record<string, unknown> | null;
  const settlements = Array.isArray(detail.settlements) ? detail.settlements as Array<Record<string, unknown>> : [];
  return (
    <div className="grid gap-3 rounded-lg border border-border p-3 lg:grid-cols-2">
      <section>
        <h2 className="text-sm font-semibold">Transaction</h2>
        <p className="text-xs text-muted-foreground">{String(detail.customerName ?? "")} · {String(detail.dealNumber ?? "")} · {String(detail.product ?? "")} · {String(detail.lender ?? "")}</p>
        <p className="text-xs">Disbursed {money(detail.actualDisbursed as number | null)} on {String(detail.disbursementDate ?? "—")}. Owner {String(detail.ownerName ?? detail.ownerUserId ?? "—")}.</p>
      </section>
      <section>
        <h2 className="text-sm font-semibold">Revenue</h2>
        <p className="text-xs">Commission {formatPercent(detail.commissionPercent as number | null)} · Gross {money(detail.grossCommercialRevenue as number | null)}</p>
        <p className="text-xs">Billing party {String(detail.billingParty ?? "Not selected")} · Reference {String(detail.externalBillingReference ?? "Optional")} · Billing {detail.billingCompleted ? "complete" : "not complete"}</p>
        <RevenueForm caseId={String(detail.id)} onAct={props.onAct} />
      </section>
      <section className="lg:col-span-2">
        <h2 className="text-sm font-semibold">Settlements</h2>
        <p className="text-xs">Settled {money(detail.revenueSettled as number)} · Outstanding {money(detail.revenueOutstanding as number | null)} · {String(detail.status)}</p>
        <ul className="mt-1 space-y-1 text-xs">
          {settlements.map((item) => (
            <li key={String(item.id)} className="flex flex-wrap items-center gap-2">
              <span>{money(Number(item.amount))} · {String(item.status)} · {String(item.externalReference ?? "No reference")}</span>
              {props.canApprove && item.status === "submitted" ? (
                <>
                  <button type="button" className="underline" onClick={() => void props.onAct({ action: "post-revenue-settlement", settlementId: item.id })}>Post</button>
                  <button type="button" className="underline" onClick={() => void props.onAct({ action: "reject-revenue-settlement", settlementId: item.id, reason: "Rejected" })}>Reject</button>
                </>
              ) : null}
              {props.canApprove && item.status === "posted" ? (
                <button type="button" className="underline" onClick={() => void props.onAct({ action: "void-revenue-settlement", settlementId: item.id, reason: "Reversed" })}>Reverse</button>
              ) : null}
            </li>
          ))}
        </ul>
        <SettlementForm caseId={String(detail.id)} onAct={props.onAct} />
      </section>
      <section>
        <h2 className="text-sm font-semibold">Partner payout</h2>
        <p className="text-xs">Opportunity commitment {money(partner?.commitment as number | null)} · Outstanding {money(partner?.outstanding as number | null)}. This is shared by the sibling lender Deals.</p>
      </section>
      <section>
        <h2 className="text-sm font-semibold">Customer Advantage</h2>
        <p className="text-xs">Opportunity commitment {advantage?.missing ? "Not committed" : money(advantage?.commitment as number | null)} · Outstanding {money(advantage?.outstanding as number | null)}.</p>
      </section>
      <section className="lg:col-span-2">
        <h2 className="text-sm font-semibold">Opportunity net commercial revenue</h2>
        <p className="text-xs">{net?.net == null ? "Unavailable until both commitments are known." : money(net.net as number)}. Combined gross {money(net?.combinedConfirmedGross as number | null)}. This is not deducted again from each lender Deal.</p>
      </section>
    </div>
  );
}

function RevenueForm(props: { caseId: string; onAct: (body: Record<string, unknown>) => Promise<void> }) {
  const [percent, setPercent] = useState("");
  const [reference, setReference] = useState("");
  return (
    <form className="mt-2 flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); void props.onAct({ action: "confirm-revenue", caseId: props.caseId, commissionPercent: Number(percent) }); }}>
      <input value={percent} onChange={(event) => setPercent(event.target.value)} placeholder="Commission %" className="h-8 w-28 rounded-md border border-border bg-background px-2 text-xs" />
      <button type="submit" className="h-8 rounded-md bg-teal-700 px-3 text-xs text-white">Confirm revenue</button>
      <input value={reference} onChange={(event) => setReference(event.target.value)} placeholder="External reference (optional)" className="h-8 min-w-40 rounded-md border border-border bg-background px-2 text-xs" />
      <button type="button" className="h-8 rounded-md border border-border px-3 text-xs" onClick={() => void props.onAct({ action: "complete-billing", caseId: props.caseId, externalBillingReference: reference })}>Mark billing complete</button>
    </form>
  );
}

function SettlementForm(props: { caseId: string; onAct: (body: Record<string, unknown>) => Promise<void> }) {
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState("");
  const [reference, setReference] = useState("");
  return (
    <form className="mt-2 flex flex-wrap gap-2" onSubmit={(event) => {
      event.preventDefault();
      void props.onAct({
        action: "submit-revenue-settlement",
        caseId: props.caseId,
        amount: Number(amount),
        settlementDate: date,
        externalReference: reference,
        idempotencyKey: crypto.randomUUID(),
      });
    }}>
      <input value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="Amount" className="h-8 w-28 rounded-md border border-border bg-background px-2 text-xs" />
      <input value={date} onChange={(event) => setDate(event.target.value)} type="date" className="h-8 rounded-md border border-border bg-background px-2 text-xs" />
      <input value={reference} onChange={(event) => setReference(event.target.value)} placeholder="External reference" className="h-8 min-w-40 rounded-md border border-border bg-background px-2 text-xs" />
      <button type="submit" className="h-8 rounded-md bg-teal-700 px-3 text-xs text-white">Submit settlement</button>
    </form>
  );
}

function ObligationList(props: {
  kind: "partner" | "advantage";
  items: Array<Record<string, unknown>>;
  canApprove: boolean;
  onAct: (body: Record<string, unknown>) => Promise<void>;
}) {
  const commitmentKey = props.kind === "partner" ? "partnerPayoutCommitments" : "advantageCommitments";
  const outstandingKey = props.kind === "partner" ? "partnerPayoutsOutstanding" : "advantageOutstanding";
  const action = props.kind === "partner" ? "submit-partner-settlement" : "submit-advantage-settlement";
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">Each row is one Opportunity. Sibling Accounting Cases do not receive a second copy of this obligation.</p>
      {props.items.map((item) => (
        <form key={String(item.opportunityId)} className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-2 text-xs" onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          void props.onAct({
            action,
            opportunityId: item.opportunityId,
            amount: Number(data.get("amount")),
            settlementDate: String(data.get("date")),
            idempotencyKey: crypto.randomUUID(),
          });
        }}>
          <span className="font-medium">{String(item.opportunityId)}</span>
          <span>Commitment {money(item[commitmentKey] as number | null)}</span>
          <span>Outstanding {money(item[outstandingKey] as number | null)}</span>
          {(Array.isArray(item[props.kind === "partner" ? "submittedPartnerSettlements" : "submittedAdvantageSettlements"])
            ? (item[props.kind === "partner" ? "submittedPartnerSettlements" : "submittedAdvantageSettlements"] as Array<Record<string, unknown>>)
            : []
          ).map((settlement) =>
            props.canApprove ? (
              <button
                key={String(settlement.id)}
                type="button"
                className="underline"
                onClick={() => void props.onAct({
                  action: props.kind === "partner" ? "post-partner-settlement" : "post-advantage-settlement",
                  settlementId: settlement.id,
                })}
              >
                Post {money(Number(settlement.amount))}
              </button>
            ) : null,
          )}
          <input name="amount" placeholder="Amount" className="h-8 w-24 rounded-md border border-border bg-background px-2" />
          <input name="date" type="date" className="h-8 rounded-md border border-border bg-background px-2" />
          <button type="submit" className="h-8 rounded-md bg-teal-700 px-3 text-white">Submit</button>
          {props.canApprove ? <span className="text-muted-foreground">Posting stays with Admin and Super Admin.</span> : null}
        </form>
      ))}
    </div>
  );
}
