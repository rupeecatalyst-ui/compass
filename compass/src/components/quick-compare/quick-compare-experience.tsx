"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { SaarathiPortrait } from "@/components/saarathi/saarathi-portrait";
import { readSaarathiContext, SAARATHI_BRAND, SAARATHI_OPENERS } from "@/config/saarathi-entry";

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
const MIN_REPLY_MS = 2000;
const REVEAL_GAP_MS = 420;

async function readJson(response: Response) {
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error || "Unable to continue.");
  return body as Session;
}

function wait(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export function QuickCompareExperience() {
  const [session, setSession] = useState<Session | null>(null);
  const [visibleCount, setVisibleCount] = useState(0);
  const [draft, setDraft] = useState("");
  const [naturalDraft, setNaturalDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [typing, setTyping] = useState(false);
  const [presenting, setPresenting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resumeMobile, setResumeMobile] = useState("");
  const [resumeOtp, setResumeOtp] = useState("");
  const bootstrapped = useRef(false);
  const presentedIds = useRef(new Set<string>());
  const endRef = useRef<HTMLDivElement | null>(null);
  const turnStartedAt = useRef<number | null>(null);
  const hadStoredSession = useRef(false);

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
    hadStoredSession.current = Boolean(existing);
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
        .then((data) => {
          setSession(data);
        })
        .catch(() => undefined);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [session?.assistanceStatus, session?.conversationStatus, session?.sessionToken]);

  useEffect(() => {
    if (!session) return;
    const messages = session.messages;
    if (!bootstrapped.current) {
      if (hadStoredSession.current || session.conversationStatus === "human") {
        messages.forEach((message) => presentedIds.current.add(message.id));
        setVisibleCount(messages.length);
        bootstrapped.current = true;
        return;
      }
      bootstrapped.current = true;
      void revealNewMessages(messages, Date.now(), false);
      return;
    }

    const incoming = messages.filter((message) => !presentedIds.current.has(message.id));
    if (incoming.length === 0) {
      setVisibleCount(messages.length);
      return;
    }
    const bankerTurn = incoming.some((message) => message.role === "banker") || session.conversationStatus === "human";
    if (bankerTurn) {
      incoming.forEach((message) => presentedIds.current.add(message.id));
      setVisibleCount(messages.length);
      setTyping(false);
      setPresenting(false);
      return;
    }
    void revealNewMessages(messages, turnStartedAt.current ?? Date.now(), true);
    // revealNewMessages is stable for this presentation loop
  }, [session]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [visibleCount, typing, session?.report]);

  async function revealNewMessages(messages: Session["messages"], startedAt: number, afterCustomer: boolean) {
    setPresenting(true);
    const pending = messages.filter((message) => !presentedIds.current.has(message.id));
    const customerFirst = pending.filter((message) => message.role === "customer");
    for (const message of customerFirst) {
      presentedIds.current.add(message.id);
      setVisibleCount(messages.findIndex((row) => row.id === message.id) + 1);
    }
    const remaining = messages.filter((message) => !presentedIds.current.has(message.id));
    if (remaining.length === 0) {
      setTyping(false);
      setPresenting(false);
      return;
    }
    setTyping(true);
    if (afterCustomer) {
      const elapsed = Date.now() - startedAt;
      if (elapsed < MIN_REPLY_MS) await wait(MIN_REPLY_MS - elapsed);
    } else {
      await wait(700);
    }
    for (const message of remaining) {
      presentedIds.current.add(message.id);
      setVisibleCount(messages.findIndex((row) => row.id === message.id) + 1);
      setTyping(false);
      if (message !== remaining[remaining.length - 1]) {
        setTyping(true);
        await wait(REVEAL_GAP_MS);
      }
    }
    setTyping(false);
    setPresenting(false);
    turnStartedAt.current = null;
  }

  async function turn(payload: Record<string, unknown>) {
    if (!session || presenting) return;
    setBusy(true);
    setError(null);
    turnStartedAt.current = Date.now();
    setTyping(true);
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
      setTyping(false);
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

  const visibleMessages = session?.messages.slice(0, visibleCount) ?? [];
  const controlsReady = Boolean(session) && !presenting && !typing;
  const showReport = Boolean(session?.report) && controlsReady && visibleCount >= (session?.messages.length ?? 0);

  return (
    <main className="min-h-screen bg-[#07111f] text-slate-100">
      <div className="mx-auto flex min-h-screen w-full max-w-3xl flex-col px-4 py-6 sm:px-6">
        <div className="flex items-center gap-3">
          <SaarathiPortrait className="h-14 w-14" />
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.28em] text-[#d4af6a]">LOAN FITNESS CHECK</p>
            <p className="text-[11px] uppercase tracking-[0.22em] text-slate-400">{SAARATHI_BRAND.name}</p>
          </div>
        </div>
        <h1 className="mt-2 text-2xl font-semibold text-white sm:text-3xl">{SAARATHI_BRAND.title}</h1>
        <p className="mt-1 text-sm text-[#d4af6a]">{SAARATHI_BRAND.line} · Powered by Rupee Catalyst</p>
        <p className="mt-3 text-xs leading-5 text-slate-400">{session?.disclosure}</p>

        <p className="mt-4 rounded-2xl bg-[#0f1c2e] px-4 py-3 text-sm leading-6 text-slate-100">{opener}</p>
        <div className="mt-6 flex-1 space-y-3">
          {visibleMessages.map((message) => (
            <div
              key={message.id}
              className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm leading-6 transition-opacity duration-300 ${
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
          {typing ? (
            <div className="max-w-[90%] rounded-2xl bg-[#0f1c2e] px-4 py-3 text-sm text-slate-300" aria-live="polite">
              <p className="mb-1 text-[10px] uppercase tracking-[0.18em] text-[#d4af6a]">Saarathi</p>
              <span className="inline-flex items-center gap-2">
                Saarathi is typing...
                <span className="inline-flex gap-1" aria-hidden="true">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#d4af6a]" />
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#d4af6a] [animation-delay:150ms]" />
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#d4af6a] [animation-delay:300ms]" />
                </span>
              </span>
            </div>
          ) : null}
          <div ref={endRef} />
        </div>

        {showReport && session?.report ? (
          <section className="mt-6 rounded-3xl border border-white/10 bg-[#0f1c2e] p-5">
            <h2 className="text-lg font-semibold text-white">Loan Fitness Check report</h2>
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
          {controlsReady && session?.control.kind === "buttons" ? (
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
          {controlsReady && session?.control.kind === "text" ? (
            <form
              className="flex flex-col gap-2 sm:flex-row"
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
          {controlsReady && session?.control.kind === "consent" && session.control.field === "consentContact" ? (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void turn({
                    field: "consentContact",
                    value: "yes",
                    consentContact: true,
                  })
                }
                className="rounded-full bg-[#1d4ed8] px-4 py-2 text-sm"
              >
                {session.control.label}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void turn({ field: "consentContact", value: "no", consentContact: false })}
                className="rounded-full border border-white/10 px-4 py-2 text-sm"
              >
                Do not contact me
              </button>
            </div>
          ) : null}
          <form
            className="flex flex-col gap-2 sm:flex-row"
            onSubmit={(event) => {
              event.preventDefault();
              if (naturalDraft.trim()) void turn({ text: naturalDraft.trim() });
            }}
          >
            <input
              value={naturalDraft}
              onChange={(event) => setNaturalDraft(event.target.value)}
              placeholder="Ask me anything about your loans..."
              aria-label="Ask me anything about your loans"
              className="h-12 flex-1 rounded-full border border-[#d4af6a]/70 bg-[#1c160c] px-4 text-sm text-[#f6edd8] outline-none placeholder:text-[#c4a46a] focus:border-[#e6c98a] focus:ring-2 focus:ring-[#d4af6a]/40"
            />
            <button
              type="submit"
              disabled={busy || presenting}
              className="h-12 shrink-0 rounded-full bg-[#d4af6a] px-5 text-sm font-semibold text-[#1a1408] hover:bg-[#e6c98a] disabled:opacity-60"
            >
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
            <p className="text-[11px] text-slate-500">
              Live language assistance is not available in this environment. Structured dialogue remains available.
            </p>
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
                  presentedIds.current = new Set(data.messages.map((message) => message.id));
                  bootstrapped.current = true;
                  setVisibleCount(data.messages.length);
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
