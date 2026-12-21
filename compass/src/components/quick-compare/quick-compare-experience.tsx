"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { SaarathiPortrait } from "@/components/saarathi/saarathi-portrait";
import { readSaarathiContext, SAARATHI_OPENERS } from "@/config/saarathi-entry";

type Session = {
  sessionToken: string;
  status: string;
  conversationStatus: string;
  assistanceStatus: string;
  contactId: string | null;
  profile: { nextStep: string };
  messages: { id: string; role: string; body: string }[];
  control:
    | { kind: "buttons"; field: string; options: { id: string; label: string }[] }
    | { kind: "text"; field: string; label: string; input: string }
    | { kind: "consent"; field: "consentContact" | "consentPromo"; label: string }
    | { kind: "none" };
  report: null | {
    status: string;
    currentPosition: string;
    monthlyObligations: number | null;
    debtBurdenPercent: number | null;
    surplusBeforeExpenses: number | null;
    surplusAfterExpenses: number | null;
    potentialMonthlySaving: number | null;
    strategies: string[];
    scenarios: { label: string; monthlyEmi: number | null; totalRepayment: number | null; note: string }[];
    products: { code: string; label: string; href: string; reason: string }[];
    assumptions: string[];
    limitations: string[];
  };
  usage: { provider: string; liveOpenAi: boolean; estimatedCostInr: number };
  disclosure: string;
  bankerAvailable: boolean;
};

const TOKEN_KEY = "compass.quick-compare.token";

async function readJson(response: Response) {
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error || "Unable to continue.");
  return body as Session;
}

export function QuickCompareExperience() {
  const [session, setSession] = useState<Session | null>(null);
  const [draft, setDraft] = useState("");
  const [naturalDraft, setNaturalDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resumeMobile, setResumeMobile] = useState("");
  const [resumeOtp, setResumeOtp] = useState("");

  const attribution = useMemo(() => {
    if (typeof window === "undefined") return {};
    const params = new URLSearchParams(window.location.search);
    return {
      utm_source: params.get("utm_source") ?? undefined,
      utm_medium: params.get("utm_medium") ?? undefined,
      utm_campaign: params.get("utm_campaign") ?? "quick-compare",
      source: "compass-quick-compare",
    };
  }, []);

  const opener = useMemo(() => {
    if (typeof window === "undefined") return SAARATHI_OPENERS.home;
    return SAARATHI_OPENERS[readSaarathiContext(new URLSearchParams(window.location.search).get("context"))];
  }, []);

  useEffect(() => {
    const existing = sessionStorage.getItem(TOKEN_KEY);
    const boot = existing
      ? fetch("/api/quick-compare/turn", { headers: { Authorization: `Bearer ${existing}` } })
      : fetch("/api/quick-compare/start", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ attribution }),
        });
    void boot
      .then(readJson)
      .then((data) => {
        sessionStorage.setItem(TOKEN_KEY, data.sessionToken);
        setSession(data);
      })
      .catch((err: Error) => setError(err.message));
  }, [attribution]);

  useEffect(() => {
    if (!session?.sessionToken) return;
    if (session.conversationStatus !== "human" && session.assistanceStatus !== "requested") return;
    const timer = window.setInterval(() => {
      void fetch("/api/quick-compare/turn", { headers: { Authorization: `Bearer ${session.sessionToken}` } })
        .then(readJson)
        .then(setSession)
        .catch(() => undefined);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [session?.assistanceStatus, session?.conversationStatus, session?.sessionToken]);

  async function turn(payload: Record<string, unknown>) {
    if (!session) return;
    setBusy(true);
    setError(null);
    try {
      const data = await readJson(
        await fetch("/api/quick-compare/turn", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.sessionToken}` },
          body: JSON.stringify(payload),
        }),
      );
      setSession(data);
      setDraft("");
      setNaturalDraft("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to continue.");
    } finally {
      setBusy(false);
    }
  }

  async function assist(mode: "live" | "callback" | "message") {
    if (!session) return;
    setBusy(true);
    try {
      const data = await readJson(
        await fetch("/api/quick-compare/assist", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.sessionToken}` },
          body: JSON.stringify({ mode, message: naturalDraft || draft || undefined }),
        }),
      );
      setSession(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to request assistance.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#07111f] text-slate-100">
      <div className="mx-auto flex min-h-screen w-full max-w-3xl flex-col px-4 py-6 sm:px-6">
        <div className="flex items-center gap-3">
          <SaarathiPortrait className="h-14 w-14" />
          <p className="text-xs font-semibold uppercase tracking-[0.28em] text-[#d4af6a]">COMPASS Quick Compare</p>
        </div>
        <h1 className="mt-2 text-2xl font-semibold text-white sm:text-3xl">Meet Saarathi — Your Loan Specialist</h1>
        <p className="mt-1 text-sm text-[#d4af6a]">Guiding Every Loan Decision · Powered by Rupee Catalyst</p>
        <p className="mt-3 text-xs leading-5 text-slate-400">{session?.disclosure}</p>

        <p className="mt-4 rounded-2xl bg-[#0f1c2e] px-4 py-3 text-sm leading-6 text-slate-100">{opener}</p>
        <div className="mt-6 flex-1 space-y-3">
          {session?.messages.map((message) => (
            <div
              key={message.id}
              className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm leading-6 ${
                message.role === "customer"
                  ? "ml-auto bg-[#1d4ed8] text-white"
                  : message.role === "banker"
                    ? "border border-[#d4af6a]/40 bg-[#132033] text-slate-100"
                    : message.role === "system"
                      ? "bg-white/5 text-slate-300"
                      : "bg-[#0f1c2e] text-slate-100"
              }`}
            >
              <p className="mb-1 text-[10px] uppercase tracking-[0.18em] text-[#d4af6a]">
                {message.role === "banker"
                  ? "Investment banker"
                  : message.role === "customer"
                    ? "You"
                    : message.role === "system"
                      ? "System"
                      : "Saarathi"}
              </p>
              {message.body}
            </div>
          ))}
        </div>

        {session?.report ? (
          <section className="mt-6 rounded-3xl border border-white/10 bg-[#0f1c2e] p-5">
            <h2 className="text-lg font-semibold text-white">Financial direction report</h2>
            <p className="mt-2 text-sm text-slate-300">{session.report.currentPosition}</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <SummaryCard label="Monthly obligations" value={session.report.monthlyObligations} />
              <SummaryCard label="Debt burden %" value={session.report.debtBurdenPercent} />
              <SummaryCard label="Surplus before expenses" value={session.report.surplusBeforeExpenses} />
              <SummaryCard label="Surplus after expenses" value={session.report.surplusAfterExpenses} />
            </div>
            {session.report.potentialMonthlySaving == null ? (
              <p className="mt-4 text-sm text-slate-300">Preliminary guidance only. No unsupported saving is shown.</p>
            ) : (
              <p className="mt-4 text-sm text-slate-300">
                Indicative monthly difference ₹{session.report.potentialMonthlySaving.toLocaleString("en-IN")}. A lower EMI is not automatically a lower total cost.
              </p>
            )}
            <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-slate-300">
              {session.report.strategies.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            {session.report.scenarios.length > 0 ? (
              <div className="mt-4 space-y-2">
                {session.report.scenarios.map((row) => (
                  <div key={`${row.label}-bar`}>
                    <p className="text-xs text-slate-400">{row.label}</p>
                    <div className="mt-1 h-2 rounded-full bg-white/10">
                      <div
                        className="h-2 rounded-full bg-[#d4af6a]"
                        style={{
                          width: `${Math.min(100, Math.round(((row.monthlyEmi ?? 0) / Math.max(...session.report!.scenarios.map((item) => item.monthlyEmi ?? 1))) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
            {session.report.scenarios.length > 0 ? (
              <div className="mt-4 space-y-3">
                {session.report.scenarios.map((row) => (
                  <div key={row.label} className="rounded-2xl border border-white/10 p-3">
                    <p className="text-sm font-medium text-white">{row.label}</p>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      <p className="text-sm text-slate-300">
                        EMI {row.monthlyEmi == null ? "Unknown" : `₹${row.monthlyEmi.toLocaleString("en-IN")}`}
                      </p>
                      <p className="text-sm text-slate-300">
                        Total repayment{" "}
                        {row.totalRepayment == null ? "Unknown" : `₹${row.totalRepayment.toLocaleString("en-IN")}`}
                      </p>
                    </div>
                    <p className="mt-2 text-xs text-slate-400">{row.note}</p>
                  </div>
                ))}
              </div>
            ) : null}
            <div className="mt-4 flex flex-col gap-2">
              {session.report.products.map((product) => (
                <Link
                  key={product.code}
                  href={product.href}
                  onClick={() => {
                    void fetch("/api/quick-compare/handoff", {
                      method: "POST",
                      keepalive: true,
                      headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${session.sessionToken}`,
                      },
                      body: JSON.stringify({ productCode: product.code }),
                    }).catch(() => undefined);
                  }}
                  className="rounded-2xl border border-[#d4af6a]/30 px-4 py-3 text-sm text-white hover:bg-white/5"
                >
                  Continue to {product.label}
                  <span className="mt-1 block text-xs text-slate-400">{product.reason}</span>
                </Link>
              ))}
            </div>
            <ul className="mt-4 space-y-1 text-xs text-slate-400">
              {session.report.limitations.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>
        ) : null}

        <div className="mt-6 space-y-3 bg-[#07111f] py-4">
          {session?.control.kind === "buttons" ? (
            <div className="flex flex-wrap gap-2">
              {session.control.options.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  disabled={busy}
                  onClick={() => void turn({ field: session.control.kind === "buttons" ? session.control.field : "", value: option.id })}
                  className="rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm hover:border-[#d4af6a]/50"
                >
                  {option.label}
                </button>
              ))}
            </div>
          ) : null}
          {session?.control.kind === "text" ? (
            <form
              className="flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void turn({ field: session.control.kind === "text" ? session.control.field : "", value: draft });
              }}
            >
              <input
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder={session.control.label}
                type={session.control.input === "number" ? "text" : session.control.input}
                className="h-12 flex-1 rounded-full border border-white/10 bg-[#0f1c2e] px-4 text-sm outline-none"
              />
              <button type="submit" disabled={busy} className="h-12 rounded-full bg-[#1d4ed8] px-5 text-sm font-semibold">
                Send
              </button>
              {["monthlyExpenses", "lender", "roi", "outstanding", "tenure", "cardBank"].includes(
                session.control.field,
              ) ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void turn({
                      field: session.control.kind === "text" ? session.control.field : "",
                      value: session.control.kind === "text" && session.control.field === "cardBank" ? "none" : "skip",
                    })
                  }
                  className="h-12 rounded-full border border-white/10 px-4 text-sm"
                >
                  Skip
                </button>
              ) : null}
            </form>
          ) : null}
          {session?.control.kind === "consent" ? (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void turn({
                    field: session.control.kind === "consent" ? session.control.field : "",
                    value: "yes",
                    consentContact: session.control.kind === "consent" && session.control.field === "consentContact",
                    consentPromo: session.control.kind === "consent" && session.control.field === "consentPromo",
                  })
                }
                className="rounded-full bg-[#1d4ed8] px-4 py-2 text-sm"
              >
                {session.control.label}
              </button>
              {session.control.field === "consentContact" ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void turn({ field: "consentContact", value: "no", consentContact: false })}
                  className="rounded-full border border-white/10 px-4 py-2 text-sm"
                >
                  Do not contact me
                </button>
              ) : null}
              {session.control.field === "consentPromo" ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void turn({ field: "consentPromo", value: "no", consentPromo: false })}
                  className="rounded-full border border-white/10 px-4 py-2 text-sm"
                >
                  No promotional updates
                </button>
              ) : null}
            </div>
          ) : null}
          <form
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (naturalDraft.trim()) void turn({ text: naturalDraft.trim() });
            }}
          >
            <input
              value={naturalDraft}
              onChange={(event) => setNaturalDraft(event.target.value)}
              placeholder="Or type naturally"
              className="h-11 flex-1 rounded-full border border-white/10 bg-[#0f1c2e] px-4 text-sm outline-none"
            />
            <button type="submit" disabled={busy} className="h-11 rounded-full border border-white/10 px-4 text-sm">
              Ask
            </button>
          </form>
          <div className="flex flex-wrap gap-2 text-xs">
            <button type="button" disabled={busy || !session?.contactId} onClick={() => void assist("live")} className="rounded-full border border-[#d4af6a]/40 px-3 py-2">
              Talk to an investment banker
            </button>
            <button type="button" disabled={busy || !session?.contactId} onClick={() => void assist("callback")} className="rounded-full border border-white/10 px-3 py-2">
              Request a callback
            </button>
            <button type="button" disabled={busy || !session?.contactId} onClick={() => void assist("message")} className="rounded-full border border-white/10 px-3 py-2">
              Leave a message
            </button>
          </div>
          {session && !session.usage.liveOpenAi ? (
            <p className="text-[11px] text-slate-500">Live OpenAI certification is pending. Structured dialogue remains available.</p>
          ) : null}
          <form
            className="grid gap-2 sm:grid-cols-[1fr_1fr_auto_auto]"
            onSubmit={(event) => {
              event.preventDefault();
              void fetch("/api/quick-compare/resume", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ mobile: resumeMobile, otp: resumeOtp }),
              })
                .then(readJson)
                .then((data) => {
                  sessionStorage.setItem(TOKEN_KEY, data.sessionToken);
                  setSession(data);
                })
                .catch((err: Error) => setError(err.message));
            }}
          >
            <input
              value={resumeMobile}
              onChange={(event) => setResumeMobile(event.target.value)}
              placeholder="Resume mobile"
              className="h-10 rounded-full border border-white/10 bg-[#0f1c2e] px-4 text-xs"
            />
            <input
              value={resumeOtp}
              onChange={(event) => setResumeOtp(event.target.value)}
              placeholder="OTP"
              className="h-10 rounded-full border border-white/10 bg-[#0f1c2e] px-4 text-xs"
            />
            <button
              type="button"
              className="h-10 rounded-full border border-white/10 px-3 text-xs"
              onClick={() =>
                void fetch("/api/quick-compare/resume", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ action: "request", mobile: resumeMobile }),
                }).catch(() => undefined)
              }
            >
              Send OTP
            </button>
            <button type="submit" className="h-10 rounded-full border border-white/10 px-3 text-xs">
              Resume
            </button>
          </form>
          {error ? <p className="text-sm text-red-300">{error}</p> : null}
        </div>
      </div>
    </main>
  );
}

function SummaryCard({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="rounded-2xl bg-white/5 p-3">
      <p className="text-[11px] uppercase tracking-[0.16em] text-slate-400">{label}</p>
      <p className="mt-1 text-lg text-white">{value == null ? "Unknown" : value.toLocaleString("en-IN")}</p>
    </div>
  );
}
