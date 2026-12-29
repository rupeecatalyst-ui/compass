"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { Mic, Send } from "lucide-react";
import { SaarathiPortrait } from "@/components/saarathi/saarathi-portrait";
import {
  SARTHI_LANGUAGE_KEY,
  SARTHI_PRODUCT_BY_ENTERPRISE,
  SARTHI_UNIVERSAL_BRAND,
  SARTHI_UNIVERSAL_LANGUAGES,
  SARTHI_UNIVERSAL_STARTERS,
} from "@/config/sarthi-universal";
import { rememberCampaignToken } from "@/lib/campaign-entry";
import { resolveStartAttribution } from "@/lib/digital-attribution";
import {
  applySarthiFactsToDiscovery,
  recallSarthiCampaignToken,
  recallSarthiHandoff,
  recallSarthiToken,
  rememberSarthiCampaignToken,
  rememberSarthiHandoff,
  rememberSarthiToken,
  sanitizeCampaignToken,
  sanitizeReferralRef,
  withSarthiCampaignQuery,
  type SarthiConfirmedFacts,
} from "@/lib/sarthi-handover";

type Session = {
  sessionToken: string;
  profile: {
    language?: "en" | "hi" | "hinglish";
    requestedLaunchProduct?: string | null;
    pendingAmount?: { field: string; value: number; spoken: string } | null;
    pendingFact?: { kind: string; value: string | number } | null;
    fullName?: string | null;
    employmentType?: "salaried" | "self-employed" | null;
    monthlyIncome?: number | null;
    additionalFunding?: number | null;
    loans?: { monthlyEmi?: number | null; outstanding?: number | null }[];
  };
  messages: { id: string; role: string; body: string }[];
  disclosure: string;
};

type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

function speechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const host = window as Window & {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return host.SpeechRecognition ?? host.webkitSpeechRecognition ?? null;
}

async function readJson(response: Response) {
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error || "Unable to continue.");
  return body as Session;
}

export function SarthiChatExperience() {
  const [session, setSession] = useState<Session | null>(null);
  const [draft, setDraft] = useState("");
  const [language, setLanguage] = useState<"en" | "hi" | "hinglish">("en");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [session?.messages.length]);

  useEffect(() => {
    const storedLanguage = window.sessionStorage.getItem(SARTHI_LANGUAGE_KEY);
    if (storedLanguage === "hi" || storedLanguage === "hinglish" || storedLanguage === "en") {
      setLanguage(storedLanguage);
    }
    const token = recallSarthiToken(window.sessionStorage);
    const start = async () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const campaignToken = sanitizeCampaignToken(params.get("campaign"));
        if (campaignToken) rememberSarthiCampaignToken(window.sessionStorage, campaignToken);
        if (token) {
          const resumed = await fetch("/api/quick-compare/turn", {
            headers: { Authorization: `Bearer ${token}` },
          }).then(readJson);
          if (resumed.profile) {
            const referralRef = sanitizeReferralRef(params.get("ref"));
            if (referralRef) window.sessionStorage.setItem("compass.sarthi.referralRef", referralRef);
            setSession(resumed);
            if (resumed.profile.language) setLanguage(resumed.profile.language);
            return;
          }
        }
        const attribution = resolveStartAttribution(
          window.sessionStorage,
          window.location.search,
          window.location.pathname,
        );
        const referralRef = sanitizeReferralRef(params.get("ref"));
        if (referralRef) window.sessionStorage.setItem("compass.sarthi.referralRef", referralRef);
        const started = await fetch("/api/quick-compare/start", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            entry: "universal",
            language: storedLanguage === "hi" || storedLanguage === "hinglish" ? storedLanguage : "en",
            referralRef,
            attribution: { ...attribution, source: "compass-sarthi", ...(referralRef ? { referralRef } : {}) },
          }),
        }).then(readJson);
        rememberSarthiToken(window.sessionStorage, started.sessionToken);
        setSession(started);
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : "Sarthi is unavailable right now.");
      }
    };
    void start();
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const sendText = async (text: string) => {
    const value = text.trim();
    if (!value || !session || busy) return;
    setBusy(true);
    setError(null);
    setDraft("");
    try {
      const next = await fetch("/api/quick-compare/turn", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.sessionToken}`,
        },
        body: JSON.stringify({ text: value, language }),
      }).then(readJson);
      setSession(next);
      if (next.profile.language) setLanguage(next.profile.language);
    } catch (caught) {
      setDraft(value);
      setError(caught instanceof Error ? caught.message : "Unable to continue.");
    } finally {
      setBusy(false);
    }
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void sendText(draft);
  };

  const changeLanguage = async (next: "en" | "hi" | "hinglish") => {
    setLanguage(next);
    window.sessionStorage.setItem(SARTHI_LANGUAGE_KEY, next);
    if (!session) return;
    const phrase = next === "hi" ? "switch to hindi" : next === "hinglish" ? "switch to hinglish" : "switch to english";
    await sendText(phrase);
  };

  const toggleMic = () => {
    const Ctor = speechRecognitionCtor();
    if (!Ctor) {
      setError("Microphone dictation is not available in this browser. You can continue by typing.");
      return;
    }
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const recognition = new Ctor();
    recognition.lang = SARTHI_UNIVERSAL_LANGUAGES.find((row) => row.id === language)?.speech ?? "en-IN";
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((row) => row[0]?.transcript ?? "")
        .join(" ")
        .trim();
      if (transcript) setDraft(transcript);
    };
    recognition.onerror = (event) => {
      setListening(false);
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        setError("Microphone permission was denied. You can continue by typing.");
      } else {
        setError("Dictation could not be completed. You can edit the message or type instead.");
      }
    };
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    try {
      recognition.start();
      setListening(true);
      setError(null);
    } catch {
      setError("Microphone dictation could not start. You can continue by typing.");
    }
  };

  const continueJourney = async () => {
    if (!session?.profile.requestedLaunchProduct) return;
    const productCode = SARTHI_PRODUCT_BY_ENTERPRISE[session.profile.requestedLaunchProduct];
    if (!productCode) return;
    setBusy(true);
    try {
      const response = await fetch("/api/quick-compare/handoff", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.sessionToken}`,
        },
        body: JSON.stringify({ productCode }),
      });
      const body = (await response.json().catch(() => null)) as
        | { href?: string; confirmed?: SarthiConfirmedFacts; error?: string }
        | null;
      if (!response.ok || !body?.href) throw new Error(body?.error || "Unable to continue this journey.");
      rememberSarthiToken(window.sessionStorage, session.sessionToken);
      rememberSarthiHandoff(window.sessionStorage, productCode);
      applySarthiFactsToDiscovery(window.sessionStorage, productCode, body.confirmed ?? session.profile);
      const campaignToken = recallSarthiCampaignToken(window.sessionStorage);
      if (campaignToken) rememberCampaignToken(window.sessionStorage, productCode, campaignToken);
      window.location.assign(withSarthiCampaignQuery(body.href, campaignToken));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to continue this journey.");
      setBusy(false);
    }
  };

  const productCode =
    session?.profile.requestedLaunchProduct && !session.profile.pendingAmount && !session.profile.pendingFact
      ? SARTHI_PRODUCT_BY_ENTERPRISE[session.profile.requestedLaunchProduct]
      : !session?.profile.pendingAmount && !session?.profile.pendingFact
        ? recallSarthiHandoff(typeof window === "undefined" ? { getItem: () => null } : window.sessionStorage)?.productCode
        : undefined;

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#07111f] text-white">
      <header className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
        <SaarathiPortrait className="h-11 w-11" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-semibold">{SARTHI_UNIVERSAL_BRAND.name}</p>
          <p className="truncate text-xs text-[#d4af6a]">{SARTHI_UNIVERSAL_BRAND.title}</p>
          <p className="text-[11px] leading-4 text-slate-400">
            {SARTHI_UNIVERSAL_BRAND.line} · {SARTHI_UNIVERSAL_BRAND.poweredBy}
          </p>
        </div>
      </header>

      <div className="flex flex-wrap gap-2 px-4 py-2">
        {SARTHI_UNIVERSAL_LANGUAGES.map((row) => (
          <button
            key={row.id}
            type="button"
            onClick={() => void changeLanguage(row.id)}
            className={`rounded-full px-3 py-1 text-xs ${
              language === row.id ? "bg-[#d4af6a] text-[#07111f]" : "border border-white/15 text-slate-200"
            }`}
          >
            {row.label}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
        {(session?.messages ?? []).filter((message) => message.role !== "system").map((message) => (
          <div
            key={message.id}
            className={`max-w-[92%] rounded-2xl px-3 py-2 text-sm leading-6 ${
              message.role === "customer" ? "ml-auto bg-[#12324d]" : "bg-white/5"
            }`}
          >
            {message.body}
          </div>
        ))}
        {!session && !error ? <p className="text-sm text-slate-400">Opening Sarthi…</p> : null}
        {session && session.messages.length <= 1 ? (
          <div className="flex flex-wrap gap-2">
            {SARTHI_UNIVERSAL_STARTERS.map((starter) => (
              <button
                key={starter.id}
                type="button"
                onClick={() => void sendText(starter.text)}
                className="rounded-full border border-[#2dd4bf]/40 px-3 py-2 text-left text-xs text-white hover:bg-white/5"
              >
                {starter.label}
              </button>
            ))}
          </div>
        ) : null}
        {productCode ? (
          <button
            type="button"
            onClick={() => void continueJourney()}
            className="w-full rounded-2xl border border-[#d4af6a]/50 px-4 py-3 text-sm text-white"
          >
            Continue the existing COMPASS journey
          </button>
        ) : null}
        {error ? <p className="text-sm text-amber-200">{error}</p> : null}
        <div ref={bottomRef} />
      </div>

      <form onSubmit={onSubmit} className="border-t border-white/10 px-3 py-3">
        <div className="flex items-end gap-2">
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Ask"
            className="h-12 min-w-0 flex-1 rounded-2xl border border-white/10 bg-white/5 px-3 text-sm text-white outline-none"
          />
          <button
            type="button"
            onClick={toggleMic}
            aria-label={listening ? "Stop dictation" : "Start dictation"}
            className={`rounded-full p-3 ${listening ? "bg-[#d4af6a] text-[#07111f]" : "bg-white/10 text-white"}`}
          >
            <Mic className="h-4 w-4" />
          </button>
          <button
            type="submit"
            disabled={busy || !draft.trim()}
            aria-label="Send"
            className="rounded-full bg-[#2dd4bf] p-3 text-[#07111f] disabled:opacity-40"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
        <p className="mt-2 text-[11px] leading-4 text-slate-400">{session?.disclosure}</p>
      </form>
    </div>
  );
}
