"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { MessageCircle, Send, X } from "lucide-react";
import { SaarathiPortrait } from "@/components/saarathi/saarathi-portrait";
import { readSaarathiContext, SAARATHI_BRAND, SAARATHI_OPENERS } from "@/config/saarathi-entry";
import { resolveStartAttribution } from "@/lib/digital-attribution";

function customerFacingSarthi(text?: string | null) {
  if (!text) return "";
  return text.replaceAll("SAARATHI", "Sarthi").replaceAll("Saarathi", "Sarthi");
}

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
    lenderRecommendations?: { displayName: string; interestRateLabel: string | null; reason: string }[];
    recommendationClarification?: string | null;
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
const OPTIONAL_TEXT_FIELDS = ["monthlyExpenses", "lender", "roi", "outstanding", "tenure", "cardBank"];

async function readJson(response: Response) {
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error || "Unable to continue.");
  return body as Session;
}

function wait(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function TypingIndicator() {
  return (
    <span className="inline-flex items-center gap-2" aria-live="polite">
      <span>Typing</span>
      <span className="inline-flex items-center gap-1.5" aria-hidden="true">
        <span className="saarathi-typing-dot rounded-full bg-[#d4af6a]" />
        <span className="saarathi-typing-dot rounded-full bg-[#d4af6a]" />
        <span className="saarathi-typing-dot rounded-full bg-[#d4af6a]" />
      </span>
    </span>
  );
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
  const [resumeOpen, setResumeOpen] = useState(false);
  const [askOpen, setAskOpen] = useState(false);
  const [resumeMobile, setResumeMobile] = useState("");
  const [resumeOtp, setResumeOtp] = useState("");
  const [reportOpen, setReportOpen] = useState({
    summary: true,
    recommendations: true,
    handoff: true,
    details: false,
  });
  const bootstrapped = useRef(false);
  const presentedIds = useRef(new Set<string>());
  const historyRef = useRef<HTMLDivElement | null>(null);
  const activeTurnRef = useRef<HTMLDivElement | null>(null);
  const askRef = useRef<HTMLTextAreaElement | null>(null);
  const structuredRef = useRef<HTMLTextAreaElement | null>(null);
  const turnStartedAt = useRef<number | null>(null);
  const hadStoredSession = useRef(false);

  const attribution = useMemo(() => {
    if (typeof window === "undefined") return {};
    const firstTouch = resolveStartAttribution(
      window.sessionStorage,
      window.location.search,
      window.location.pathname,
    );
    return {
      utm_source: firstTouch.utmSource,
      utm_medium: firstTouch.utmMedium,
      utm_campaign: firstTouch.utmCampaign ?? "quick-compare",
      utm_content: firstTouch.utmContent,
      utm_term: firstTouch.utmTerm,
      gclid: firstTouch.gclid,
      fbclid: firstTouch.fbclid,
      landing_path: firstTouch.landingPath,
      entry_path: firstTouch.entryPath,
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
      ? fetch("/api/quick-compare/turn", {
          method: "PATCH",
          headers: { Authorization: `Bearer ${existing}`, "Content-Type": "application/json" },
          body: JSON.stringify({ attribution }),
        })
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
  const showActiveControls = controlsReady && session && session.control.kind !== "none" && !showReport;

  useEffect(() => {
    const pane = historyRef.current;
    if (!pane) return;
    const pinLatestTurn = () => {
      pane.scrollTop = pane.scrollHeight;
      const turn = activeTurnRef.current;
      if (!turn) return;
      const paneBox = pane.getBoundingClientRect();
      const turnBox = turn.getBoundingClientRect();
      if (turnBox.bottom > paneBox.bottom - 8) {
        pane.scrollTop += turnBox.bottom - paneBox.bottom + 12;
      }
    };
    const frame = window.requestAnimationFrame(() => {
      pinLatestTurn();
      window.requestAnimationFrame(pinLatestTurn);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [visibleCount, typing, session?.report, session?.profile.nextStep, session?.control, presenting, controlsReady]);

  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-[#07111f] text-slate-100">
      <div className="mx-auto flex h-full min-h-0 w-full max-w-3xl flex-col px-3 pt-2 sm:px-6 sm:pt-3">
        <header className="flex shrink-0 items-center gap-2 pb-1.5 sm:gap-3 sm:pb-2">
          <SaarathiPortrait className="h-8 w-8 sm:h-12 sm:w-12" />
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-[#d4af6a] sm:text-xs">
              LOAN FITNESS CHECK
            </p>
            <h1 className="break-words text-sm font-semibold text-white sm:text-xl">{SAARATHI_BRAND.title}</h1>
            <p className="hidden break-words text-xs text-[#d4af6a] sm:block">
              {SAARATHI_BRAND.line} · Powered by Rupee Catalyst
            </p>
          </div>
        </header>

        <div
          ref={historyRef}
          className="saarathi-workspace-scroll min-h-0 flex-1 space-y-2.5 overflow-x-hidden overflow-y-auto overscroll-contain pb-3 break-words"
          aria-live="polite"
        >
          <p className="text-[11px] leading-5 text-slate-400">{customerFacingSarthi(session?.disclosure)}</p>
          <p className="rounded-2xl bg-[#0f1c2e] px-4 py-3 text-sm leading-6 text-slate-100">{opener}</p>
          {visibleMessages.map((message) => (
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
                      : "Sarthi"}
              </p>
              {customerFacingSarthi(message.body)}
            </div>
          ))}
          {typing ? (
            <div className="max-w-[90%] rounded-2xl bg-[#0f1c2e] px-4 py-3 text-sm text-slate-300">
              <p className="mb-1 text-[10px] uppercase tracking-[0.18em] text-[#d4af6a]">Sarthi</p>
              <TypingIndicator />
            </div>
          ) : null}

          {showReport && session?.report ? (
            <section className="rounded-3xl border border-white/10 bg-[#0f1c2e] p-3 sm:p-4">
              <h2 className="text-base font-semibold text-white">Loan Fitness Check report</h2>
              <p className="mt-1 text-sm text-slate-300">{session.report.currentPosition}</p>
              <ReportSection
                title="Summary"
                open={reportOpen.summary}
                onToggle={() => setReportOpen((current) => ({ ...current, summary: !current.summary }))}
              >
                <div className="grid grid-cols-2 gap-2">
                  <SummaryCard label="Monthly obligations" value={session.report.monthlyObligations} />
                  <SummaryCard label="Debt burden %" value={session.report.debtBurdenPercent} />
                  <SummaryCard label="Surplus before expenses" value={session.report.surplusBeforeExpenses} />
                  <SummaryCard label="Surplus after expenses" value={session.report.surplusAfterExpenses} />
                </div>
                {session.report.potentialMonthlySaving == null ? (
                  <p className="mt-2 text-xs text-slate-300">Preliminary guidance only. No unsupported saving is shown.</p>
                ) : (
                  <p className="mt-2 text-xs text-slate-300">
                    Indicative monthly difference ₹{session.report.potentialMonthlySaving.toLocaleString("en-IN")}. A lower EMI is not automatically a lower total cost.
                  </p>
                )}
              </ReportSection>
              <ReportSection
                title="Recommendations"
                open={reportOpen.recommendations}
                onToggle={() => setReportOpen((current) => ({ ...current, recommendations: !current.recommendations }))}
              >
                {session.report.lenderRecommendations && session.report.lenderRecommendations.length > 0 ? (
                  <div className="space-y-2">
                    {session.report.lenderRecommendations.map((card) => (
                      <div key={card.displayName} className="rounded-2xl border border-white/10 p-3">
                        <p className="text-sm font-medium text-white">{card.displayName}</p>
                        {card.interestRateLabel ? (
                          <p className="mt-1 text-sm text-[#d4af6a]">{card.interestRateLabel}</p>
                        ) : null}
                        <p className="mt-1 text-xs text-slate-400">{card.reason}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-slate-300">
                    {session.report.recommendationClarification || "Published lender options will appear when matching facts are available."}
                  </p>
                )}
              </ReportSection>
              <ReportSection
                title="Continue"
                open={reportOpen.handoff}
                onToggle={() => setReportOpen((current) => ({ ...current, handoff: !current.handoff }))}
              >
                <div className="flex flex-col gap-2">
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
                      className="rounded-2xl border border-[#2dd4bf]/50 px-4 py-3 text-sm text-white hover:bg-white/5"
                    >
                      Continue to {product.label}
                      <span className="mt-1 block text-xs text-slate-400">{product.reason}</span>
                    </Link>
                  ))}
                </div>
              </ReportSection>
              <ReportSection
                title="Details"
                open={reportOpen.details}
                onToggle={() => setReportOpen((current) => ({ ...current, details: !current.details }))}
              >
                <ul className="list-disc space-y-1 pl-5 text-sm text-slate-300">
                  {session.report.strategies.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
                {session.report.scenarios.map((row) => (
                  <div key={row.label} className="mt-2 rounded-2xl border border-white/10 p-3">
                    <p className="text-sm font-medium text-white">{row.label}</p>
                    <p className="mt-1 text-xs text-slate-400">{row.note}</p>
                  </div>
                ))}
                <ul className="mt-2 space-y-1 text-xs text-slate-400">
                  {session.report.limitations.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </ReportSection>
            </section>
          ) : null}

          {showActiveControls && session ? (
            <div ref={activeTurnRef} className="space-y-2 pt-1">
              {session.control.kind === "buttons" ? (
                <div className="grid grid-cols-1 gap-2 min-[380px]:grid-cols-2">
                  {session.control.options.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      disabled={busy}
                      onClick={() => void turn({ field: session.control.kind === "buttons" ? session.control.field : "", value: option.id })}
                      className="min-h-12 whitespace-normal break-words rounded-2xl border border-[#2dd4bf] bg-[#0b1626] px-3 py-2 text-left text-sm leading-5 text-white hover:bg-[#2dd4bf]/10 min-[380px]:text-center"
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              ) : null}

              {session.control.kind === "consent" && session.control.field === "consentContact" ? (
                <div className="flex flex-col gap-2">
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
                    className="min-h-12 rounded-2xl bg-[#1d4ed8] px-4 py-3 text-sm text-white"
                  >
                    {session.control.label}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void turn({ field: "consentContact", value: "no", consentContact: false })}
                    className="min-h-12 rounded-2xl border border-[#5eead4]/50 px-4 py-3 text-sm"
                  >
                    Do not contact me
                  </button>
                </div>
              ) : null}

              {session.control.kind === "text" ? (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (draft.trim()) void turn({ field: session.control.kind === "text" ? session.control.field : "", value: draft });
                  }}
                >
                  <div className="relative">
                    <textarea
                      ref={structuredRef}
                      value={draft}
                      onChange={(event) => setDraft(event.target.value)}
                      placeholder={session.control.label}
                      rows={2}
                      inputMode={session.control.input === "tel" ? "tel" : session.control.input === "email" ? "email" : session.control.input === "number" ? "decimal" : "text"}
                      className="min-h-[4.75rem] w-full resize-none rounded-2xl border border-white/15 bg-[#101c2e] px-4 py-3 pr-14 text-base text-white outline-none placeholder:text-slate-400 focus:border-[#d4af6a]/70"
                    />
                    <button
                      type="submit"
                      disabled={busy || !draft.trim()}
                      aria-label="Send answer"
                      className="absolute bottom-3 right-3 flex h-11 w-11 items-center justify-center rounded-full bg-[#2dd4bf] text-[#04221e] disabled:opacity-50"
                    >
                      <Send className="h-4 w-4" />
                    </button>
                  </div>
                  {OPTIONAL_TEXT_FIELDS.includes(session.control.field) ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void turn({
                          field: session.control.kind === "text" ? session.control.field : "",
                          value: session.control.kind === "text" && session.control.field === "cardBank" ? "none" : "skip",
                        })
                      }
                      className="mt-2 rounded-full border border-white/10 px-4 py-2 text-sm"
                    >
                      Skip
                    </button>
                  ) : null}
                </form>
              ) : null}
            </div>
          ) : null}
        </div>

        <section
          className="relative z-10 shrink-0 border-t border-white/10 bg-[#0b1626] px-3 pb-[max(0.6rem,env(safe-area-inset-bottom))] pt-2 sm:px-4"
          style={{ paddingBottom: "max(0.6rem, calc(env(safe-area-inset-bottom) + var(--qc-keyboard-inset, 0px)))" }}
        >
          <div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label={askOpen ? "Close Sarthi Ask" : "Ask Sarthi"}
              aria-expanded={askOpen}
              onClick={() => {
                setAskOpen((open) => {
                  const next = !open;
                  if (next) window.setTimeout(() => askRef.current?.focus(), 180);
                  return next;
                });
              }}
              className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[#d4af6a] text-[#1a1408]"
            >
              {askOpen ? <X className="h-5 w-5" /> : <MessageCircle className="h-5 w-5" />}
            </button>
          </div>

          <div
            aria-hidden={!askOpen}
            className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${
              askOpen ? "mt-2 grid-rows-[1fr] opacity-100" : "pointer-events-none grid-rows-[0fr] opacity-0"
            }`}
          >
            <form
              className="overflow-hidden"
              onSubmit={(event) => {
                event.preventDefault();
                if (naturalDraft.trim()) void turn({ text: naturalDraft.trim() });
              }}
            >
              <div className="relative">
                <textarea
                  ref={askRef}
                  value={naturalDraft}
                  onChange={(event) => setNaturalDraft(event.target.value)}
                  placeholder="Ask Sarthi anything about your loans..."
                  aria-label="Ask Sarthi anything about your loans"
                  tabIndex={askOpen ? 0 : -1}
                  rows={2}
                  className="w-full resize-none rounded-2xl border-2 border-[#d4af6a] bg-[#121a28] px-4 py-3 pr-14 text-base leading-6 text-[#f6edd8] outline-none placeholder:text-[#c4a46a] focus:border-[#e6c98a] focus:ring-2 focus:ring-[#d4af6a]/40"
                  style={{ minHeight: 84 }}
                />
                <button
                  type="submit"
                  disabled={busy || presenting || !naturalDraft.trim()}
                  aria-label="Send question"
                  className="absolute bottom-3 right-3 flex h-11 w-11 items-center justify-center rounded-full bg-[#2dd4bf] text-[#04221e] hover:bg-[#5eead4] disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                </button>
              </div>
            </form>
          </div>
          </div>

          <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px]">
            <button type="button" disabled={busy || !session?.contactId} onClick={() => void assist("live")} className="rounded-full border border-[#d4af6a]/40 px-2.5 py-1.5">
              <span className="sm:hidden">Banker</span>
              <span className="hidden sm:inline">Talk to an investment banker</span>
            </button>
            <button type="button" disabled={busy || !session?.contactId} onClick={() => void assist("callback")} className="rounded-full border border-white/10 px-2.5 py-1.5">
              <span className="sm:hidden">Callback</span>
              <span className="hidden sm:inline">Request a callback</span>
            </button>
            <button type="button" disabled={busy || !session?.contactId} onClick={() => void assist("message")} className="rounded-full border border-white/10 px-2.5 py-1.5">
              <span className="sm:hidden">Message</span>
              <span className="hidden sm:inline">Leave a message</span>
            </button>
            <button type="button" onClick={() => setResumeOpen((open) => !open)} className="rounded-full border border-white/10 px-2.5 py-1.5">
              Resume
            </button>
          </div>
          {session && !session.usage.liveOpenAi ? (
            <p className="mt-1 hidden text-[11px] text-slate-500 sm:block">
              Live language assistance is not available in this environment. Structured dialogue remains available.
            </p>
          ) : null}
          {resumeOpen ? (
            <form
              className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_auto_auto]"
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
          ) : null}
          {error ? <p className="mt-2 text-sm text-red-300">{error}</p> : null}
        </section>
      </div>
    </div>
  );
}

function ReportSection({
  title,
  open,
  onToggle,
  children,
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="mt-2 rounded-2xl border border-white/10">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center justify-between px-3 py-2 text-left text-sm font-medium text-white"
        aria-expanded={open}
      >
        {title}
        <span className="text-xs text-[#d4af6a]">{open ? "Hide" : "Show"}</span>
      </button>
      {open ? <div className="border-t border-white/10 px-3 py-2">{children}</div> : null}
    </div>
  );
}

function SummaryCard({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="rounded-2xl bg-white/5 p-2">
      <p className="text-[10px] uppercase tracking-[0.16em] text-slate-400">{label}</p>
      <p className="mt-1 text-sm text-white">{value == null ? "Not Specified" : value.toLocaleString("en-IN")}</p>
    </div>
  );
}
