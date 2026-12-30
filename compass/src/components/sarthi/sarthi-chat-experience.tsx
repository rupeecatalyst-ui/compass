"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Mic, Send, Square } from "lucide-react";
import { SaarathiPortrait } from "@/components/saarathi/saarathi-portrait";
import { SarthiNorthStar } from "@/components/sarthi/sarthi-north-star";
import {
  SARTHI_LANGUAGE_KEY,
  SARTHI_PRODUCT_BY_ENTERPRISE,
  SARTHI_UNIVERSAL_BRAND,
  SARTHI_UNIVERSAL_LANGUAGES,
  type SarthiUiLanguage,
} from "@/config/sarthi-universal";
import { rememberCampaignToken } from "@/lib/campaign-entry";
import { resolveStartAttribution } from "@/lib/digital-attribution";
import {
  applySarthiFactsToDiscovery,
  recallSarthiCampaignToken,
  recallSarthiToken,
  rememberSarthiCampaignToken,
  rememberSarthiHandoff,
  rememberSarthiToken,
  sanitizeCampaignToken,
  sanitizeReferralRef,
  withSarthiCampaignQuery,
  type SarthiConfirmedFacts,
} from "@/lib/sarthi-handover";

type Control =
  | { kind: "buttons"; field: string; options: { id: string; label: string }[] }
  | { kind: "text"; field: string; label: string; input: string }
  | { kind: "city"; field: "city"; label: string }
  | { kind: "consent"; field: string; label: string }
  | { kind: "none" };

type Session = {
  sessionToken: string;
  profile: {
    language?: SarthiUiLanguage;
    languageChosen?: boolean;
    requestedLaunchProduct?: string | null;
    pendingAmount?: { field: string; value: number; spoken: string } | null;
    pendingFact?: { kind: string; value: string | number } | null;
    fullName?: string | null;
    employmentType?: "salaried" | "self-employed" | null;
    monthlyIncome?: number | null;
    additionalFunding?: number | null;
    city?: string | null;
    cityId?: string | null;
    mobile?: string | null;
    email?: string | null;
    assistedReview?: boolean;
    productUndecided?: boolean;
    nextStep?: string;
    loans?: { monthlyEmi?: number | null; outstanding?: number | null }[];
  };
  messages: { id: string; role: string; body: string }[];
  control?: Control;
  disclosure: string;
};

type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

const HANDOVER_CTA: Record<string, string> = {
  "home-loan": "Explore My Home Loan Options",
  "home-loan-balance-transfer": "Explore My Balance Transfer Options",
  "personal-loan": "Explore My Personal Loan Options",
  "loan-against-property": "Explore My Loan Against Property Options",
  "business-loan": "Explore My Business Loan Options",
  "education-loan": "Continue with Assisted Education Loan Review",
  "working-capital": "Continue with Assisted Working Capital Review",
};

const LISTENING: Record<SarthiUiLanguage, string> = {
  en: "Listening...",
  hi: "सुन रहा हूँ...",
  mr: "ऐकत आहे...",
  gu: "સાંભળી રહ્યા છીએ...",
  hinglish: "Listening...",
};

const TRANSCRIBING: Record<SarthiUiLanguage, string> = {
  en: "Transcribing...",
  hi: "लिखा जा रहा है...",
  mr: "लिहिले जात आहे...",
  gu: "લખાઈ રહ્યું છે...",
  hinglish: "Transcribing...",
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

function isLanguage(value: string | null): value is SarthiUiLanguage {
  return value === "en" || value === "hi" || value === "mr" || value === "gu" || value === "hinglish";
}

export function SarthiChatExperience() {
  const [session, setSession] = useState<Session | null>(null);
  const [draft, setDraft] = useState("");
  const [language, setLanguage] = useState<SarthiUiLanguage>("en");
  const [busy, setBusy] = useState(false);
  const [awaitingReply, setAwaitingReply] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [levels, setLevels] = useState<number[]>(Array.from({ length: 24 }, () => 8));
  const [cityQuery, setCityQuery] = useState("");
  const [cities, setCities] = useState<{ id: string; label: string }[]>([]);
  const [visibleCount, setVisibleCount] = useState<Record<string, number>>({});
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const dictationGenRef = useRef(0);
  const sendingRef = useRef(false);
  const mediaRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const lastMessageId = session?.messages[session.messages.length - 1]?.id ?? null;
  const lastMessageRole = session?.messages[session.messages.length - 1]?.role ?? null;
  const reducedMotion = useMemo(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    [],
  );

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end", behavior: reducedMotion ? "auto" : "smooth" });
  }, [session?.messages.length, awaitingReply, reducedMotion]);

  useEffect(() => {
    const storedLanguage = window.sessionStorage.getItem(SARTHI_LANGUAGE_KEY);
    if (isLanguage(storedLanguage)) setLanguage(storedLanguage);
    const token = recallSarthiToken(window.sessionStorage) || recallSarthiToken(window.localStorage);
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
            rememberSarthiToken(window.sessionStorage, token);
            rememberSarthiToken(window.localStorage, token);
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
            language: "en",
            referralRef,
            attribution: { ...attribution, source: "compass-sarthi", ...(referralRef ? { referralRef } : {}) },
          }),
        }).then(readJson);
        rememberSarthiToken(window.sessionStorage, started.sessionToken);
        rememberSarthiToken(window.localStorage, started.sessionToken);
        setSession(started);
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : "Sarthi is unavailable right now.");
      }
    };
    void start();
    return () => {
      dictationGenRef.current += 1;
      recognitionRef.current?.stop();
      mediaRef.current?.getTracks().forEach((track) => track.stop());
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      void audioCtxRef.current?.close();
    };
  }, []);

  useEffect(() => {
    if (!lastMessageId || lastMessageRole === "customer" || reducedMotion) return;
    const last = session?.messages.find((message) => message.id === lastMessageId);
    if (!last) return;
    let index = 0;
    setVisibleCount((current) => ({ ...current, [last.id]: 0 }));
    const timer = window.setInterval(() => {
      index += 3;
      setVisibleCount((current) => ({ ...current, [last.id]: Math.min(index, last.body.length) }));
      if (index >= last.body.length) window.clearInterval(timer);
    }, 18);
    return () => window.clearInterval(timer);
  }, [lastMessageId, lastMessageRole, reducedMotion, session]);

  useEffect(() => {
    if (session?.control?.kind !== "city" || cityQuery.trim().length < 2) {
      setCities([]);
      return;
    }
    const handle = window.setTimeout(() => {
      void fetch(`/api/journey/cities?q=${encodeURIComponent(cityQuery.trim())}`)
        .then((response) => response.json())
        .then((body: { cities?: { id: string; label: string }[]; data?: { cities?: { id: string; label: string }[] } }) =>
          setCities(body.cities ?? body.data?.cities ?? []),
        )
        .catch(() => setCities([]));
    }, 200);
    return () => window.clearTimeout(handle);
  }, [cityQuery, session?.control]);

  const haltDictation = (clearDraft: boolean) => {
    dictationGenRef.current += 1;
    const recognition = recognitionRef.current;
    if (recognition) {
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      try {
        recognition.stop();
      } catch {
        /* already stopped */
      }
    }
    recognitionRef.current = null;
    setListening(false);
    setTranscribing(false);
    stopWaveform();
    if (clearDraft) setDraft("");
  };

  const sendText = async (text: string) => {
    const value = text.trim();
    if (!value || !session || busy || sendingRef.current) return;
    sendingRef.current = true;
    haltDictation(true);
    setBusy(true);
    setAwaitingReply(true);
    setError(null);
    const startedAt = Date.now();
    try {
      const next = await fetch("/api/quick-compare/turn", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.sessionToken}`,
        },
        body: JSON.stringify({ text: value, language }),
      }).then(readJson);
      const elapsed = Date.now() - startedAt;
      if (elapsed < 3000) await new Promise((resolve) => window.setTimeout(resolve, 3000 - elapsed));
      setSession(next);
      if (next.profile.language) setLanguage(next.profile.language);
      setDraft("");
    } catch (caught) {
      setDraft(value);
      setError(caught instanceof Error ? caught.message : "Unable to continue.");
    } finally {
      sendingRef.current = false;
      setBusy(false);
      setAwaitingReply(false);
    }
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void sendText(draft);
  };

  const changeLanguage = async (next: SarthiUiLanguage) => {
    setLanguage(next);
    window.sessionStorage.setItem(SARTHI_LANGUAGE_KEY, next);
    if (!session) return;
    const phrase =
      next === "hi"
        ? "switch to hindi"
        : next === "mr"
          ? "switch to marathi"
          : next === "gu"
            ? "switch to gujarati"
            : next === "hinglish"
              ? "switch to hinglish"
              : "switch to english";
    await sendText(phrase);
  };

  const stopWaveform = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    mediaRef.current?.getTracks().forEach((track) => track.stop());
    mediaRef.current = null;
    void audioCtxRef.current?.close();
    audioCtxRef.current = null;
    setLevels(Array.from({ length: 24 }, () => 8));
  };

  const startWaveform = async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    mediaRef.current = stream;
    const context = new AudioContext();
    audioCtxRef.current = context;
    const source = context.createMediaStreamSource(stream);
    const analyser = context.createAnalyser();
    analyser.fftSize = 64;
    source.connect(analyser);
    const data = new Uint8Array(analyser.frequencyBinCount);
    const tick = () => {
      analyser.getByteFrequencyData(data);
      setLevels(Array.from({ length: 24 }, (_, index) => 6 + Math.round((data[index] ?? 0) / 8)));
      rafRef.current = requestAnimationFrame(tick);
    };
    tick();
  };

  const stopDictation = () => {
    const generation = dictationGenRef.current;
    recognitionRef.current?.stop();
    setListening(false);
    setTranscribing(true);
    stopWaveform();
    window.setTimeout(() => {
      if (dictationGenRef.current === generation) setTranscribing(false);
    }, 400);
  };

  const toggleMic = async () => {
    if (busy || awaitingReply) return;
    const Ctor = speechRecognitionCtor();
    if (!Ctor) {
      setError("Microphone dictation is not available in this browser. You can continue by typing.");
      return;
    }
    if (listening) {
      stopDictation();
      return;
    }
    try {
      await startWaveform();
    } catch {
      setError("Microphone permission was denied. You can continue by typing.");
      return;
    }
    const generation = ++dictationGenRef.current;
    const recognition = new Ctor();
    recognition.lang = SARTHI_UNIVERSAL_LANGUAGES.find((row) => row.id === language)?.speech ?? "en-IN";
    recognition.interimResults = true;
    recognition.continuous = true;
    recognition.maxAlternatives = 3;
    recognition.onresult = (event) => {
      if (dictationGenRef.current !== generation) return;
      const transcript = Array.from(event.results)
        .map((row) => {
          const alternatives = Array.from(row as ArrayLike<{ transcript: string }>);
          return alternatives
            .map((item) => item.transcript ?? "")
            .sort((left, right) => right.length - left.length)[0] ?? "";
        })
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      if (transcript) setDraft(transcript);
    };
    recognition.onerror = (event) => {
      if (dictationGenRef.current !== generation) return;
      setListening(false);
      setTranscribing(false);
      stopWaveform();
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        setError("Microphone permission was denied. You can continue by typing.");
      } else {
        setError("Dictation could not be completed. You can edit the message or type instead.");
      }
    };
    recognition.onend = () => {
      if (dictationGenRef.current !== generation) return;
      setListening(false);
      setTranscribing(false);
      stopWaveform();
    };
    recognitionRef.current = recognition;
    try {
      recognition.start();
      setListening(true);
      setError(null);
    } catch {
      stopWaveform();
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
      rememberSarthiToken(window.localStorage, session.sessionToken);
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
    session?.profile.requestedLaunchProduct &&
    session.profile.nextStep === "dialogue" &&
    session.profile.additionalFunding != null &&
    !session.profile.pendingAmount &&
    !session.profile.pendingFact &&
    !session.profile.assistedReview
      ? SARTHI_PRODUCT_BY_ENTERPRISE[session.profile.requestedLaunchProduct]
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

      {session ? (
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
      ) : null}

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
        {(session?.messages ?? [])
          .filter((message) => message.role !== "system")
          .map((message) => {
            const typed = visibleCount[message.id];
            const branded =
              message.role === "customer"
                ? message.body
                : message.body.replace(/\b(?:SAARATHI|Saarathi|Sarathi|SARTHI)\b/g, "Sarthi");
            const shown =
              reducedMotion || message.role === "customer" || typed == null
                ? branded
                : branded.slice(0, typed);
            return (
              <div
                key={message.id}
                className={`max-w-[92%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-sm leading-6 ${
                  message.role === "customer" ? "ml-auto bg-[#12324d]" : "bg-white/5"
                }`}
              >
                {shown}
              </div>
            );
          })}
        {awaitingReply ? (
          <div className="flex items-center gap-2" aria-live="polite">
            <SaarathiPortrait className="h-7 w-7" />
            <SarthiNorthStar language={language} reducedMotion={reducedMotion} />
          </div>
        ) : null}
        {!session && !error ? <p className="text-sm text-slate-400">Opening Sarthi…</p> : null}
        {session?.control?.kind === "buttons" ? (
          <div className="flex flex-wrap gap-2">
            {session.control.options.map((option) => (
              <button
                key={option.id}
                type="button"
                disabled={busy}
                onClick={() => void sendText(option.label)}
                className="rounded-full border border-[#d4af6a]/40 px-3 py-2 text-left text-xs text-white hover:bg-white/5 disabled:opacity-40"
              >
                {option.label}
              </button>
            ))}
          </div>
        ) : null}
        {session?.control?.kind === "city" ? (
          <div className="space-y-2">
            <input
              value={cityQuery}
              onChange={(event) => setCityQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && cityQuery.trim()) {
                  event.preventDefault();
                  const typedCity = cityQuery.trim();
                  setCityQuery("");
                  void sendText(typedCity);
                }
              }}
              placeholder={session.control.label}
              className="h-11 w-full rounded-2xl border border-white/10 bg-white/5 px-3 text-sm text-white outline-none"
            />
            <div className="flex flex-wrap gap-2">
              {cities.map((city) => (
                <button
                  key={city.id}
                  type="button"
                  onClick={() => {
                    setCityQuery("");
                    void sendText(city.label);
                  }}
                  className="rounded-full border border-white/15 px-3 py-1 text-xs"
                >
                  {city.label}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        {session?.control?.kind === "consent" ? (
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={() => void sendText("yes")} className="rounded-full bg-[#d4af6a] px-4 py-2 text-xs text-[#07111f]">
              Yes
            </button>
            <button type="button" disabled={busy} onClick={() => void sendText("no")} className="rounded-full border border-white/15 px-4 py-2 text-xs">
              No
            </button>
          </div>
        ) : null}
        {productCode ? (
          <button
            type="button"
            onClick={() => void continueJourney()}
            className="w-full rounded-2xl border border-[#d4af6a]/50 px-4 py-3 text-sm text-white"
          >
            {HANDOVER_CTA[productCode] ?? "Explore My Loan Options"}
          </button>
        ) : null}
        {listening ? (
          <div className="rounded-2xl border border-[#d4af6a]/40 px-3 py-2">
            <p className="text-xs text-[#d4af6a]">{LISTENING[language]}</p>
            <div className="mt-2 flex h-10 items-end gap-[3px]" aria-hidden="true">
              {levels.map((level, index) => (
                <span key={index} className="w-1 rounded-full bg-[#d4af6a]" style={{ height: `${Math.max(6, level)}px` }} />
              ))}
            </div>
          </div>
        ) : null}
        {transcribing ? <p className="text-xs text-[#d4af6a]">{TRANSCRIBING[language]}</p> : null}
        {error ? <p className="text-sm text-amber-200">{error}</p> : null}
        <div ref={bottomRef} />
      </div>

      <form onSubmit={onSubmit} className="border-t border-white/10 px-3 py-3">
        <div className="flex items-end gap-2">
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Type your loan question"
            disabled={busy}
            className="h-12 min-w-0 flex-1 rounded-2xl border border-white/10 bg-white/5 px-3 text-sm text-white outline-none"
          />
          <button
            type="button"
            onClick={() => void toggleMic()}
            aria-label={listening ? "Stop recording" : "Start dictation"}
            className={`rounded-full p-3 ${listening ? "bg-[#d4af6a] text-[#07111f]" : "bg-white/10 text-white"}`}
          >
            {listening ? <Square className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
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
