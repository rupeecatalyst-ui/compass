"use client";

import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/api-client";

type Lead = {
  id: string;
  status: string;
  conversationStatus: string;
  assistanceStatus: string;
  objective: string | null;
  claimedByUserId: string | null;
  linkedOpportunityId: string | null;
  consentContact: boolean;
  consentPromo: boolean;
  lastInteractionAt: string;
  attributionJson: Record<string, string>;
  profileJson: Record<string, unknown>;
  reportJson: Record<string, unknown> | null;
  usageJson: { estimatedCostInr?: number; liveOpenAi?: boolean; provider?: string };
  contact: { name: string; mobilePrimary: string; personalEmail: string | null } | null;
  messages: { id: string; role: string; body: string }[];
};

export function QuickCompareLeadsWorkspace() {
  const [items, setItems] = useState<Lead[]>([]);
  const [selected, setSelected] = useState<Lead | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const response = await apiRequest<{ items: Lead[] }>({ url: "/api/quick-compare/leads", method: "GET" });
    if (response.success && response.data) setItems(response.data.items);
  }

  useEffect(() => {
    void load().catch((err: Error) => setError(err.message));
  }, []);

  async function act(action: string, extra?: Record<string, unknown>) {
    if (!selected && action !== "availability") return;
    setError(null);
    try {
      await apiRequest({
        url: "/api/quick-compare/leads",
        method: "POST",
        data: { action, sessionId: selected?.id, ...extra },
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update.");
    }
  }

  return (
    <div className="space-y-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">COMPASS Quick Compare soft leads</h1>
          <p className="text-sm text-muted-foreground">Customer 360 contacts and conversation history. No Opportunity is created here.</p>
        </div>
        <button type="button" className="rounded-md border px-3 py-2 text-sm" onClick={() => void act("availability", { available: true })}>
          Mark banker available
        </button>
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <div className="grid gap-4 lg:grid-cols-[20rem_1fr]">
        <div className="space-y-2">
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSelected(item)}
              className="w-full rounded-lg border p-3 text-left text-sm"
            >
              <p className="font-medium">{item.contact?.name ?? "Unnamed"}</p>
              <p className="text-muted-foreground">{item.objective ?? "Objective pending"} · {item.assistanceStatus}</p>
            </button>
          ))}
        </div>
        {selected ? (
          <div className="space-y-3 rounded-lg border p-4">
            <p className="font-medium">{selected.contact?.name}</p>
            <p className="text-sm text-muted-foreground">
              {selected.contact?.mobilePrimary} · {selected.contact?.personalEmail ?? "Email pending"}
            </p>
            <p className="text-sm">Status: {selected.conversationStatus} · Follow-up: {selected.assistanceStatus}</p>
            <p className="text-sm">Consent contact: {selected.consentContact ? "Yes" : "No"} · Promo: {selected.consentPromo ? "Yes" : "No"}</p>
            <p className="text-sm">Campaign: {selected.attributionJson?.utm_campaign ?? "quick-compare"}</p>
            <p className="text-sm">Linked Opportunity: {selected.linkedOpportunityId ?? "None"}</p>
            <p className="text-sm">Assigned employee: {selected.claimedByUserId ?? "Unassigned"}</p>
            <p className="text-sm">
              Objective: {String(selected.profileJson?.objective ?? selected.objective ?? "Pending")} · Employment:{" "}
              {String(selected.profileJson?.employmentType ?? "Pending")}
            </p>
            <p className="text-sm">
              Income: {selected.profileJson?.monthlyIncome == null ? "Unknown" : String(selected.profileJson.monthlyIncome)} · Expenses:{" "}
              {selected.profileJson?.monthlyExpenses == null ? "Unknown" : String(selected.profileJson.monthlyExpenses)}
            </p>
            {selected.usageJson?.estimatedCostInr != null ? (
              <p className="text-sm">
                AI usage: {selected.usageJson?.provider ?? "deterministic"} · ₹{selected.usageJson.estimatedCostInr}
                {selected.usageJson?.liveOpenAi ? "" : " · live OpenAI pending"}
              </p>
            ) : (
              <p className="text-sm">AI usage: {selected.usageJson?.provider ?? "deterministic"} · cost visible to administrators</p>
            )}
            <div className="max-h-72 space-y-2 overflow-y-auto rounded-md bg-muted/40 p-3 text-sm">
              {selected.messages.map((row) => (
                <p key={row.id}>
                  <span className="font-medium">{row.role}: </span>
                  {row.body}
                </p>
              ))}
            </div>
            {selected.reportJson ? (
              <pre className="overflow-x-auto rounded-md bg-muted/40 p-3 text-xs">{JSON.stringify(selected.reportJson, null, 2)}</pre>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <button type="button" className="rounded-md border px-3 py-2 text-sm" onClick={() => void act("claim")}>
                Accept conversation
              </button>
              <button type="button" className="rounded-md border px-3 py-2 text-sm" onClick={() => void act("release")}>
                Return to Saarathi
              </button>
              <button type="button" className="rounded-md border px-3 py-2 text-sm" onClick={() => void act("redact")}>
                Redact conversation
              </button>
            </div>
            <form
              className="flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void act("message", { message }).then(() => setMessage(""));
              }}
            >
              <input value={message} onChange={(event) => setMessage(event.target.value)} className="h-10 flex-1 rounded-md border px-3 text-sm" />
              <button type="submit" className="rounded-md border px-3 py-2 text-sm">Send</button>
            </form>
          </div>
        ) : null}
      </div>
    </div>
  );
}
