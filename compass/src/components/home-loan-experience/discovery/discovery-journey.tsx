"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, ArrowRight, Check, Search, X } from "lucide-react";
import { DiscoveryAdvantageStep } from "@/components/home-loan-experience/discovery/discovery-advantage-step";
import { DiscoveryAnalysisStep } from "@/components/home-loan-experience/discovery/discovery-analysis-step";
import { DiscoveryCompass } from "@/components/home-loan-experience/discovery/discovery-compass";
import { DiscoveryConfirmationStep } from "@/components/home-loan-experience/discovery/discovery-confirmation-step";
import { useDiscovery } from "@/components/home-loan-experience/discovery/discovery-context";
import { DiscoveryDocumentsStep } from "@/components/home-loan-experience/discovery/discovery-documents-step";
import { DiscoveryLendersStep } from "@/components/home-loan-experience/discovery/discovery-lenders-step";
import { DiscoveryExpertActions } from "@/components/home-loan-experience/discovery/discovery-expert-actions";
import { DiscoveryProgress } from "@/components/home-loan-experience/discovery/discovery-progress";
import { DiscoveryReviewStep } from "@/components/home-loan-experience/discovery/discovery-review-step";
import { PremiumSlider } from "@/components/home-loan-experience/discovery/premium-slider";
import { DiscoveryConfiguredQuestions } from "@/components/home-loan-experience/discovery/discovery-configured-question";
import { Button } from "@/components/ui/button";
import { CITY_OPTIONS } from "@/config/home-loan-conversation";
import { COMPASS_PRODUCT_LABELS, discoveryCopy } from "@/config/home-loan-discovery";
import {
  productShowsPropertyPreview,
} from "@/config/compass-lending-products";
import {
  cibilFieldOptions,
  findJourneyField,
  formatJourneyInrLabel,
  mobileOtpProgression,
  resolveMonthlyIncomeBounds,
  resolveRequestedAmountBounds,
} from "@/lib/journey-config";
import { customerFacingHelpText, governedFieldVisible } from "@/lib/journey-config";
import { fieldsForConfiguredStage, isConfiguredQuestionStage } from "@/lib/configured-stage-questions";
import { smoothEase } from "@/lib/animations";
import { cn } from "@/lib/utils";

function DiscoveryScreen({
  children,
  stepKey,
}: {
  children: React.ReactNode;
  stepKey: string;
}) {
  const reduceMotion = useReducedMotion();
  return (
    <motion.div
      key={stepKey}
      initial={reduceMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduceMotion ? undefined : { opacity: 0, y: -8 }}
      transition={{ duration: 0.22, ease: smoothEase }}
      className="flex flex-1 flex-col"
    >
      {children}
    </motion.div>
  );
}

function QuestionHeader({ heading, helper }: { heading: string; helper: string }) {
  return (
    <div className="mx-auto mb-8 w-full max-w-md space-y-3 text-center sm:mb-10">
      <h2 className="break-words text-2xl font-semibold tracking-[-0.02em] text-foreground sm:text-3xl lg:text-4xl">
        {heading}
      </h2>
      <p className="mx-auto max-w-md text-sm leading-relaxed text-muted-foreground sm:text-base">{customerFacingHelpText(helper)}</p>
    </div>
  );
}

function MiniHomePreview({ scale }: { scale: number }) {
  return (
    <motion.div
      animate={{ scale }}
      transition={{ duration: 0.4, ease: smoothEase }}
      className="mx-auto mt-6 h-24 w-32 opacity-80"
      aria-hidden
    >
      <svg viewBox="0 0 120 90" className="h-full w-full" fill="none">
        <path d="M30 50 L60 22 L90 50 Z" fill="rgba(45,212,191,0.2)" stroke="rgba(45,212,191,0.35)" />
        <rect x="38" y="48" width="44" height="36" rx="1" fill="rgba(255,255,255,0.05)" stroke="rgba(255,255,255,0.1)" />
        <rect x="52" y="58" width="14" height="16" fill="rgba(45,212,191,0.15)" />
      </svg>
    </motion.div>
  );
}

function MobileStep() {
  const { answers, setAnswer, goNext, nudgeCompass, startJourneySession, journeyConfig } =
    useDiscovery();
  const [phase, setPhase] = useState<"form" | "success" | "starting">("form");
  const [error, setError] = useState<string | null>(null);
  const identityAdvanceInFlight = useRef(false);
  const reduceMotion = useReducedMotion();
  const c = discoveryCopy.mobile;
  const governedMobile =
    journeyConfig?.dtoSource === "local_unpublished_journey"
      ? journeyConfig.fields.find((field) => field.fieldId === "mobile")?.label
      : undefined;
  const otpProgression = mobileOtpProgression(journeyConfig);

  const canSend = answers.mobile.length >= 10;

  const continueAfterIdentity = async () => {
    setPhase("starting");
    setError(null);
    try {
      await startJourneySession();
      setPhase("success");
      nudgeCompass();
      window.setTimeout(() => goNext(), reduceMotion ? 100 : 900);
    } catch (err) {
      identityAdvanceInFlight.current = false;
      setPhase("form");
      setError(err instanceof Error ? err.message : "Unable to continue right now.");
    }
  };

  const sendOtp = async () => {
    if (!canSend || identityAdvanceInFlight.current) return;
    identityAdvanceInFlight.current = true;
    if (otpProgression === "blocked") {
      identityAdvanceInFlight.current = false;
      setError("Mobile verification is required, but it is not available right now.");
      return;
    }
    if (otpProgression === "verify") {
      setPhase("starting");
      setError(null);
      try {
        const response = await fetch("/api/journey/otp/request", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mobile: answers.mobile }),
        });
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        if (!response.ok) {
          identityAdvanceInFlight.current = false;
          setPhase("form");
          setError(body?.error || "We cannot verify your mobile number yet. Please try again later.");
          return;
        }
        nudgeCompass();
        setPhase("form");
        goNext();
      } catch (err) {
        identityAdvanceInFlight.current = false;
        setPhase("form");
        setError(
          err instanceof Error
            ? err.message
            : "We cannot verify your mobile number yet. Please try again later.",
        );
      }
      return;
    }
    void continueAfterIdentity();
  };

  return (
    <DiscoveryScreen stepKey="mobile">
      <QuestionHeader heading={governedMobile || c.heading} helper={c.helper} />
      <div className="mx-auto w-full max-w-md space-y-4">
        <AnimatePresence mode="wait">
          {phase === "form" ? (
            <motion.div key="form" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-4">
              <label className="block space-y-2">
                <span className="block text-sm font-medium text-foreground">Mobile number</span>
                <input
                  type="tel"
                  inputMode="numeric"
                  value={answers.mobile}
                  onChange={(e) => setAnswer("mobile", e.target.value.replace(/\D/g, "").slice(0, 10))}
                  placeholder="Enter your 10-digit mobile number"
                  className="h-12 w-full rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 text-sm outline-none focus:border-primary/35 focus:ring-2 focus:ring-primary/20"
                />
              </label>
              <Button size="lg" className="mt-4 h-12 w-full" disabled={!canSend} onClick={sendOtp}>
                {otpProgression === "verify" ? c.cta : "Continue"}
                <ArrowRight className="h-4 w-4" />
              </Button>
              {error ? <p className="text-center text-sm text-muted-foreground">{error}</p> : null}
            </motion.div>
          ) : null}

          {phase === "success" || phase === "starting" ? (
            <motion.div
              key="success"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="flex flex-col items-center gap-3 py-8 text-center"
            >
              <span className="flex h-14 w-14 items-center justify-center rounded-full border border-primary/35 bg-primary/15 text-primary">
                <Check className="h-7 w-7" />
              </span>
              <p className="text-lg font-medium text-foreground">
                {phase === "starting" ? "Securing your journey..." : "Mobile number saved."}
              </p>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </DiscoveryScreen>
  );
}

function CityStep() {
  const { answers, setAnswer, goNext, nudgeCompass } = useDiscovery();
  const [query, setQuery] = useState("");
  const c = discoveryCopy.city;

  const popular = c.popular;
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const popularSet = new Set<string>(popular);
    const all = [...popular, ...CITY_OPTIONS.filter((city) => !popularSet.has(city))];
    if (!q) return all;
    return all.filter((city) => city.toLowerCase().includes(q));
  }, [query, popular]);

  const select = (city: string) => {
    setAnswer("city", city);
    nudgeCompass();
    goNext();
  };

  return (
    <DiscoveryScreen stepKey="city">
      <QuestionHeader heading={c.heading} helper={c.helper} />
      <div className="mx-auto w-full max-w-md space-y-3">
        <label className="relative block">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={c.placeholder}
            className="h-12 w-full rounded-2xl border border-white/[0.08] bg-white/[0.03] pl-11 pr-4 text-sm outline-none focus:border-primary/35"
          />
        </label>
        <div className="max-h-56 overflow-y-auto rounded-2xl border border-white/[0.06] bg-white/[0.02]">
          {filtered.map((city) => (
            <button
              key={city}
              type="button"
              onClick={() => select(city)}
              className={cn(
                "block w-full border-b border-white/[0.04] px-4 py-3.5 text-left text-sm transition-colors last:border-b-0",
                "hover:bg-primary/[0.06]",
                answers.city === city && "bg-primary/[0.08] text-primary",
              )}
            >
              {city}
              {popular.includes(city as (typeof popular)[number]) ? (
                <span className="ml-2 text-[10px] uppercase tracking-wider text-muted-foreground">Popular</span>
              ) : null}
            </button>
          ))}
        </div>
      </div>
    </DiscoveryScreen>
  );
}

function OtpStep() {
  const { answers, goBack, goNext, startJourneySession, journeyConfig } = useDiscovery();
  const digitLength = journeyConfig?.otpDigitLength === 4 ? 4 : 6;
  const simulated = journeyConfig?.otpSimulated === true;
  const [otp, setOtp] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const verify = async () => {
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/journey/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mobile: answers.mobile, otp }),
      });
      const body = (await response.json().catch(() => null)) as {
        error?: string;
        verified?: boolean;
        otpVerificationToken?: string;
      } | null;
      if (!response.ok || !body?.verified || !body.otpVerificationToken) {
        setError(body?.error || "That code was not accepted. Please request a new one.");
        return;
      }
      await startJourneySession(body.otpVerificationToken);
      goNext();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "We cannot verify your mobile number yet. Please try again later.",
      );
    } finally {
      setPending(false);
    }
  };

  return (
    <DiscoveryScreen stepKey="otp">
      <QuestionHeader
        heading={simulated ? "Enter the staging test code" : "Enter the code we sent"}
        helper={
          simulated
            ? "This is simulated staging verification. No SMS has been sent. A guessed code will not continue the application."
            : "We verify this code on our server. A guessed code will not continue the application."
        }
      />
      <div className="mx-auto w-full max-w-md space-y-4">
        <input
          value={otp}
          inputMode="numeric"
          onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, digitLength))}
          placeholder={`${digitLength}-digit code`}
          className="h-12 w-full rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 text-sm outline-none focus:border-primary/35"
        />
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <div className="flex justify-center gap-3">
          <Button variant="ghost" onClick={goBack}>Back</Button>
          <Button size="lg" className="h-12 px-10" disabled={pending || otp.length < digitLength} onClick={() => void verify()}>
            Verify
          </Button>
        </div>
      </div>
    </DiscoveryScreen>
  );
}

function NameStep() {
  const { answers, setAnswer, goNext } = useDiscovery();
  const name = answers.displayName ?? "";
  return (
    <DiscoveryScreen stepKey="displayName">
      <QuestionHeader heading="What is your full name?" helper="We use this name on your application." />
      <div className="mx-auto w-full max-w-md space-y-4">
        <input
          value={name}
          onChange={(event) => setAnswer("displayName", event.target.value)}
          placeholder="Your full name"
          className="h-12 w-full rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 text-sm outline-none focus:border-primary/35"
        />
        <div className="flex justify-center">
          <Button size="lg" className="h-12 px-10" disabled={name.trim().length < 2} onClick={goNext}>
            Continue
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </DiscoveryScreen>
  );
}

function EmailStep() {
  const { answers, setAnswer, goNext } = useDiscovery();
  const email = answers.personalEmail ?? "";
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  return (
    <DiscoveryScreen stepKey="email">
      <QuestionHeader
        heading="What is your email address?"
        helper="We use your email to keep your application on file and contact you about it. You will give your consent separately before you submit."
      />
      <div className="mx-auto w-full max-w-md space-y-4">
        <input
          type="email"
          aria-label="Email address"
          value={email}
          onChange={(event) => setAnswer("personalEmail", event.target.value)}
          placeholder="Email address"
          className="h-12 w-full rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 text-sm outline-none focus:border-primary/35"
        />
        <div className="flex justify-center">
          <Button size="lg" className="h-12 px-10" disabled={!valid} onClick={goNext}>
            Continue
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </DiscoveryScreen>
  );
}

function CurrentLenderStep() {
  const { answers, setAnswer, setFieldAnswer, goNext } = useDiscovery();
  const [query, setQuery] = useState("");
  const [lenders, setLenders] = useState<Array<{ id: string; label: string }>>([]);
  const [error, setError] = useState<string | null>(null);
  const selectedId = answers.currentLendingInstitution ?? "";

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setLenders([]);
      return;
    }
    const handle = window.setTimeout(() => {
      void fetch(`/api/journey/lenders?q=${encodeURIComponent(q)}`)
        .then(async (response) => {
          const body = (await response.json().catch(() => null)) as {
            lenders?: Array<{ id: string; label: string }>;
            error?: string;
          } | null;
          if (!response.ok) {
            setError(body?.error || "Lender search is unavailable.");
            setLenders([]);
            return;
          }
          setError(null);
          setLenders(Array.isArray(body?.lenders) ? body.lenders : []);
        })
        .catch(() => {
          setError("Lender search is unavailable.");
          setLenders([]);
        });
    }, 250);
    return () => window.clearTimeout(handle);
  }, [query]);

  const select = (lender: { id: string; label: string }) => {
    setAnswer("currentLender", lender.label);
    setAnswer("currentLendingInstitution", lender.id);
    setFieldAnswer("currentLendingInstitution", lender.id, lender.label);
    setQuery("");
    setLenders([]);
  };

  return (
    <DiscoveryScreen stepKey="currentLender">
      <QuestionHeader
        heading="Who is your current lender?"
        helper="Search the lender directory and select the institution that holds this home loan."
      />
      <div className="mx-auto w-full max-w-md space-y-4">
        <label className="relative block">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search lender"
            className="h-12 w-full rounded-2xl border border-white/[0.08] bg-white/[0.03] pl-11 pr-4 text-sm outline-none focus:border-primary/35"
          />
        </label>
        {answers.currentLender && selectedId ? (
          <p className="text-sm text-foreground">Selected: {answers.currentLender}</p>
        ) : null}
        {error ? <p className="text-sm text-muted-foreground">{error}</p> : null}
        {lenders.length ? (
          <div className="max-h-56 overflow-y-auto rounded-2xl border border-white/[0.06] bg-white/[0.02]">
            {lenders.map((lender) => (
              <button
                key={lender.id}
                type="button"
                onClick={() => select(lender)}
                className="block w-full border-b border-white/[0.04] px-4 py-3.5 text-left text-sm last:border-b-0 hover:bg-primary/[0.06]"
              >
                {lender.label}
              </button>
            ))}
          </div>
        ) : null}
        <div className="flex justify-center">
          <Button type="button" size="lg" className="h-12 px-10" disabled={!selectedId} onClick={goNext}>
            {discoveryCopy.buttons.next}
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </DiscoveryScreen>
  );
}

function RepaymentTrackStep() {
  const { setAnswer, goNext, nudgeCompass } = useDiscovery();
  const choose = (value: "yes" | "no" | "not_sure") => {
    setAnswer("repaymentTrack", value);
    setAnswer("delayedEmiCount", value === "yes" ? 0 : undefined);
    nudgeCompass();
    goNext({ repaymentTrack: value });
  };
  const options = [
    { id: "yes" as const, label: "Yes, on time" },
    { id: "no" as const, label: "No, some EMIs were delayed" },
    { id: "not_sure" as const, label: "Not sure" },
  ];
  return (
    <DiscoveryScreen stepKey="repaymentTrack">
      <QuestionHeader
        heading="Have you repaid this home loan on time?"
        helper="This is about the home loan you want to transfer."
      />
      <div className="mx-auto grid w-full max-w-md gap-3">
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            onClick={() => choose(option.id)}
            className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-5 text-left text-lg font-medium hover:border-primary/30 hover:bg-primary/[0.06]"
          >
            {option.label}
          </button>
        ))}
      </div>
    </DiscoveryScreen>
  );
}

function DelayedEmiStep() {
  const { answers, setAnswer, goNext } = useDiscovery();
  const [count, setCount] = useState(String(answers.delayedEmiCount ?? ""));
  const parsed = Number(count);
  const valid = count.trim() !== "" && Number.isInteger(parsed) && parsed >= 0;
  return (
    <DiscoveryScreen stepKey="delayedEmiCount">
      <QuestionHeader
        heading="How many EMIs were delayed?"
        helper="Count only delayed EMIs on the home loan being transferred."
      />
      <div className="mx-auto w-full max-w-md space-y-4">
        <input
          inputMode="numeric"
          value={count}
          onChange={(event) => setCount(event.target.value.replace(/\D/g, "").slice(0, 3))}
          placeholder="Number of delayed EMIs"
          className="h-12 w-full rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 text-sm outline-none focus:border-primary/35"
        />
        <div className="flex justify-center">
          <Button
            type="button"
            size="lg"
            className="h-12 px-10"
            disabled={!valid}
            onClick={() => {
              setAnswer("delayedEmiCount", parsed);
              goNext({ delayedEmiCount: parsed });
            }}
          >
            {discoveryCopy.buttons.next}
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </DiscoveryScreen>
  );
}

export function DiscoveryJourney() {
  const {
    step,
    answers,
    setAnswer,
    goNext,
    goBack,
    activeFieldId,
    closeDiscovery,
    compassNudge,
    nudgeCompass,
    productCode,
    journeyConfig,
    configUnavailable,
    journeyConfigPhase,
    beginFromWelcome,
    retryJourneyConfig,
  } = useDiscovery();
  const reduceMotion = useReducedMotion();
  const [amountError, setAmountError] = useState<string | null>(null);

  const productLabel =
    journeyConfig?.productLabel ??
    (productCode in COMPASS_PRODUCT_LABELS
      ? COMPASS_PRODUCT_LABELS[productCode as keyof typeof COMPASS_PRODUCT_LABELS]
      : "Your application");

  const renderStep = () => {
    const stage = journeyConfig?.journeyStages?.find((item) => item.stageId === step);
    const kind = stage?.kind ?? step;
    switch (kind) {
      case "welcome":
        return (
          <DiscoveryScreen stepKey="welcome">
            <div className="flex flex-1 flex-col items-center justify-center text-center">
              <DiscoveryCompass nudgeKey={compassNudge} size="lg" />
              <p className="mt-6 text-xs font-semibold uppercase tracking-[0.18em] text-primary">
                {productLabel}
              </p>
              <h2 className="mt-3 text-3xl font-semibold tracking-[-0.02em] sm:text-4xl">
                {discoveryCopy.welcome.title}
              </h2>
              <p className="mt-2 text-sm font-medium text-primary">
                {productLabel}
              </p>
              <p className="mt-4 max-w-md text-base text-muted-foreground">{discoveryCopy.welcome.subtitle}</p>
              {journeyConfigPhase === "unavailable" || configUnavailable ? (
                <div className="mt-10 space-y-3">
                  <p className="text-sm text-muted-foreground">
                    This journey is not available right now.
                  </p>
                  <Button type="button" size="lg" className="h-12 px-10" onClick={retryJourneyConfig}>
                    Try again
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  size="lg"
                  className="mt-10 h-12 px-10"
                  onClick={beginFromWelcome}
                  aria-busy={journeyConfigPhase === "loading"}
                >
                  {journeyConfigPhase === "loading" ? "Preparing your journey..." : discoveryCopy.welcome.cta}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              )}
            </div>
          </DiscoveryScreen>
        );

      case "propertyType": {
        const c = discoveryCopy.propertyType;
        return (
          <DiscoveryScreen stepKey="propertyType">
            <QuestionHeader heading={c.heading} helper={c.helper} />
            <div className="mx-auto grid w-full max-w-md gap-3 sm:grid-cols-2">
              {c.options.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setAnswer("propertyType", opt.id);
                    nudgeCompass();
                    goNext();
                  }}
                  className={cn(
                    "rounded-2xl border p-6 text-center text-lg font-medium transition-all duration-300",
                    "border-white/[0.08] bg-white/[0.02] hover:border-primary/30 hover:bg-primary/[0.06]",
                    answers.propertyType === opt.id && "border-primary/35 bg-primary/[0.08]",
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </DiscoveryScreen>
        );
      }

      case "loanAmount": {
        const c = discoveryCopy.loanAmount;
        const bounds = resolveRequestedAmountBounds(journeyConfig, { min: c.min, max: c.max });
        const heading =
          productCode === "home-loan-balance-transfer" ? "Desired Transfer Amount" : c.heading;
        const helper =
          productCode === "home-loan-balance-transfer"
            ? "How much of the existing home loan would you like to transfer?"
            : bounds.maxLabel || c.helper;
        const overLimitMessage = bounds.maxLabel
          ? `Enter an amount ${bounds.maxLabel.replace(/^Loan amount /i, "").replace(/^Funding /i, "")}.`
          : `Enter an amount up to ${formatJourneyInrLabel(bounds.max)}.`;
        const scaleMaxLabel = formatJourneyInrLabel(bounds.max);
        return (
          <DiscoveryScreen stepKey="loanAmount">
            <QuestionHeader heading={heading} helper={helper} />
            <div className="mx-auto w-full max-w-lg">
              <PremiumSlider
                value={answers.loanAmount}
                min={bounds.min}
                max={bounds.max}
                minLabel={formatJourneyInrLabel(bounds.min)}
                maxLabel={scaleMaxLabel}
                step={1}
                allowManualInput
                error={amountError}
                overLimitMessage={overLimitMessage}
                onManualError={setAmountError}
                onChange={(v) => {
                  setAmountError(null);
                  setAnswer("loanAmount", Math.round(v));
                }}
              />
              {productShowsPropertyPreview(productCode) ? (
                <MiniHomePreview scale={0.85 + (answers.loanAmount / bounds.max) * 0.3} />
              ) : null}
              <div className="mt-8 flex justify-center">
                <Button
                  size="lg"
                  className="h-12 px-10"
                  disabled={Boolean(amountError) || answers.loanAmount > bounds.max}
                  onClick={() => {
                    if (answers.loanAmount > bounds.max) {
                      setAmountError(overLimitMessage);
                      return;
                    }
                    setAnswer("loanAmount", answers.loanAmount);
                    goNext();
                  }}
                >
                  {c.cta}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </DiscoveryScreen>
        );
      }

      case "propertyValue": {
        const c = discoveryCopy.propertyValue;
        return (
          <DiscoveryScreen stepKey="propertyValue">
            <QuestionHeader heading={c.heading} helper={c.helper} />
            <div className="mx-auto w-full max-w-lg">
              <PremiumSlider
                value={answers.propertyValue}
                min={c.min}
                max={c.max}
                minLabel={c.minLabel}
                maxLabel={c.maxLabel}
                onChange={(v) => setAnswer("propertyValue", v)}
              />
              <MiniHomePreview scale={0.9 + (answers.propertyValue / c.max) * 0.25} />
              <div className="mt-8 flex justify-center">
                <Button
                  size="lg"
                  className="h-12 px-10"
                  onClick={() => {
                    setAnswer("propertyValue", answers.propertyValue);
                    goNext();
                  }}
                >
                  {c.cta}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </DiscoveryScreen>
        );
      }

      case "mobile":
        return <MobileStep />;

      case "otp":
        if (mobileOtpProgression(journeyConfig) !== "verify") {
          return (
            <DiscoveryScreen stepKey="otp">
              <p className="text-center text-sm text-muted-foreground">
                {journeyConfig?.otpVerification === "on"
                  ? "Mobile verification is required, but it is not available right now."
                  : "This step is not part of this journey."}
              </p>
            </DiscoveryScreen>
          );
        }
        return <OtpStep />;

      case "displayName":
      case "name":
        return <NameStep />;

      case "email":
        return <EmailStep />;

      case "recommendation":
      case "questions":
        return (
          <DiscoveryScreen stepKey={step}>
            <DiscoveryConfiguredQuestions
              purpose={step === "application" ? "application" : "recommendation"}
              stageId={stage?.stageId ?? step}
            />
          </DiscoveryScreen>
        );

      case "application":
        return (
          <DiscoveryScreen stepKey="application">
            <DiscoveryConfiguredQuestions purpose="application" stageId={stage?.stageId ?? step} />
          </DiscoveryScreen>
        );

      case "currentLender":
        return <CurrentLenderStep />;

      case "repaymentTrack":
        return <RepaymentTrackStep />;

      case "delayedEmiCount":
        return <DelayedEmiStep />;

      case "outstandingLoanAmount": {
        const c = discoveryCopy.outstandingLoanAmount;
        const field = findJourneyField(journeyConfig, "outstandingLoanAmountLabel", "outstandingLoanAmount");
        return (
          <DiscoveryScreen stepKey="outstandingLoanAmount">
            <QuestionHeader
              heading={field?.label || "Outstanding Loan Amount"}
              helper={field?.helpText || "Current outstanding on the loan being transferred."}
            />
            <div className="mx-auto w-full max-w-lg">
              <PremiumSlider
                value={answers.outstandingLoanAmount ?? c.default}
                min={c.min}
                max={c.max}
                minLabel={c.minLabel}
                maxLabel={c.maxLabel}
                onChange={(v) => {
                  const amount = Math.round(v);
                  setAnswer("outstandingLoanAmount", amount);
                  setAnswer("loanAmount", amount);
                }}
              />
              <div className="mt-8 flex justify-center">
                <Button
                  size="lg"
                  className="h-12 px-10"
                  onClick={() => {
                    const amount = Math.round(answers.outstandingLoanAmount ?? c.default);
                    setAnswer("outstandingLoanAmount", amount);
                    setAnswer("loanAmount", amount);
                    goNext();
                  }}
                >
                  {c.cta}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </DiscoveryScreen>
        );
      }

      case "propertyUsage": {
        const c = discoveryCopy.propertyUsage;
        return (
          <DiscoveryScreen stepKey="propertyUsage">
            <QuestionHeader heading={c.heading} helper={c.helper} />
            <div className="mx-auto grid w-full max-w-md gap-3 sm:grid-cols-2">
              {c.options.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setAnswer("propertyUsage", opt.id);
                    nudgeCompass();
                    goNext();
                  }}
                  className={cn(
                    "rounded-2xl border p-6 text-center text-lg font-medium transition-all duration-300",
                    "border-white/[0.08] bg-white/[0.02] hover:border-primary/30 hover:bg-primary/[0.06]",
                    answers.propertyUsage === opt.id && "border-primary/35 bg-primary/[0.08]",
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </DiscoveryScreen>
        );
      }

      case "facilityType": {
        const c = discoveryCopy.facilityType;
        return (
          <DiscoveryScreen stepKey="facilityType">
            <QuestionHeader heading={c.heading} helper={c.helper} />
            <div className="mx-auto grid w-full max-w-lg gap-3">
              {c.options.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setAnswer("facilityType", opt.id);
                    nudgeCompass();
                    goNext();
                  }}
                  className={cn(
                    "rounded-2xl border p-5 text-left text-lg font-medium transition-all duration-300",
                    "border-white/[0.08] bg-white/[0.02] hover:border-primary/30 hover:bg-primary/[0.06]",
                    answers.facilityType === opt.id && "border-primary/35 bg-primary/[0.08]",
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </DiscoveryScreen>
        );
      }

      case "constitution": {
        const c = discoveryCopy.constitution;
        return (
          <DiscoveryScreen stepKey="constitution">
            <QuestionHeader heading={c.heading} helper={c.helper} />
            <div className="mx-auto grid w-full max-w-lg gap-3">
              {c.options.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setAnswer("constitution", opt.id);
                    nudgeCompass();
                    goNext();
                  }}
                  className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-5 text-left text-lg font-medium transition-all hover:border-primary/30 hover:bg-primary/[0.06]"
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </DiscoveryScreen>
        );
      }

      case "loanPurpose": {
        const c = discoveryCopy.loanPurpose;
        return (
          <DiscoveryScreen stepKey="loanPurpose">
            <QuestionHeader heading={c.heading} helper={c.helper} />
            <div className="mx-auto w-full max-w-md space-y-4">
              <input
                value={answers.loanPurpose ?? ""}
                onChange={(e) => setAnswer("loanPurpose", e.target.value)}
                placeholder={c.placeholder}
                className="h-12 w-full rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 text-sm outline-none focus:border-primary/35"
              />
              <div className="flex justify-center">
                <Button size="lg" className="h-12 px-10" onClick={goNext}>
                  {discoveryCopy.buttons.next}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </DiscoveryScreen>
        );
      }

      case "companyName": {
        const c = discoveryCopy.companyName;
        return (
          <DiscoveryScreen stepKey="companyName">
            <QuestionHeader heading={c.heading} helper={c.helper} />
            <div className="mx-auto w-full max-w-md space-y-4">
              <input
                value={answers.companyName ?? ""}
                onChange={(e) => setAnswer("companyName", e.target.value)}
                placeholder={c.placeholder}
                className="h-12 w-full rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 text-sm outline-none focus:border-primary/35"
              />
              <div className="flex justify-center">
                <Button
                  size="lg"
                  className="h-12 px-10"
                  disabled={(answers.companyName ?? "").trim().length < 2}
                  onClick={goNext}
                >
                  {discoveryCopy.buttons.next}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </DiscoveryScreen>
        );
      }

      case "annualTurnover": {
        const c = discoveryCopy.annualTurnover;
        const turnoverField = findJourneyField(journeyConfig, "annualTurnoverLabel", "annualTurnover");
        const balanceTransfer = productCode === "home-loan-balance-transfer";
        return (
          <DiscoveryScreen stepKey="annualTurnover">
            <QuestionHeader
              heading={
                balanceTransfer
                  ? turnoverField?.label || "What is your annual business turnover?"
                  : c.heading
              }
              helper={
                balanceTransfer
                  ? turnoverField?.helpText ||
                    "Annual business turnover. This is turnover, not profit, taxable income, or monthly business income."
                  : c.helper
              }
            />
            <div className="mx-auto w-full max-w-lg">
              <PremiumSlider
                value={answers.annualTurnover ?? c.default}
                min={c.min}
                max={c.max}
                minLabel={c.minLabel}
                maxLabel={c.maxLabel}
                onChange={(v) => setAnswer("annualTurnover", v)}
              />
              <div className="mt-8 flex justify-center">
                <Button
                  size="lg"
                  className="h-12 px-10"
                  onClick={() => {
                    setAnswer("annualTurnover", answers.annualTurnover ?? c.default);
                    goNext();
                  }}
                >
                  {c.cta}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </DiscoveryScreen>
        );
      }

      case "projectCost": {
        const c = discoveryCopy.projectCost;
        return (
          <DiscoveryScreen stepKey="projectCost">
            <QuestionHeader heading={c.heading} helper={c.helper} />
            <div className="mx-auto w-full max-w-lg">
              <PremiumSlider
                value={answers.projectCost ?? c.default}
                min={c.min}
                max={c.max}
                minLabel={c.minLabel}
                maxLabel={c.maxLabel}
                onChange={(v) => setAnswer("projectCost", v)}
              />
              <div className="mt-8 flex justify-center">
                <Button
                  size="lg"
                  className="h-12 px-10"
                  onClick={() => {
                    setAnswer("projectCost", answers.projectCost ?? c.default);
                    goNext();
                  }}
                >
                  {c.cta}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </DiscoveryScreen>
        );
      }

      case "incomeType": {
        const c = discoveryCopy.incomeType;
        const employmentField = findJourneyField(journeyConfig, "employmentTypeCode");
        const options =
          employmentField?.options?.map((opt) => ({ id: opt.value, label: opt.label })) ??
          c.options;
        const heading = employmentField?.label || c.heading;
        const helper = employmentField?.helpText || c.helper;
        return (
          <DiscoveryScreen stepKey="incomeType">
            <QuestionHeader heading={heading} helper={helper} />
            <div className="mx-auto grid w-full max-w-xl gap-3 sm:grid-cols-3">
              {options.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    const bounds = resolveMonthlyIncomeBounds(journeyConfig, opt.id, {
                      min: discoveryCopy.monthlyIncome.min,
                      max: discoveryCopy.monthlyIncome.max,
                    });
                    setAnswer("incomeType", opt.id);
                    if (answers.monthlyIncome > bounds.max) {
                      setAnswer("monthlyIncome", bounds.max);
                    }
                    nudgeCompass();
                    goNext({ incomeType: opt.id });
                  }}
                  className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-6 text-center text-lg font-medium transition-all hover:border-primary/30 hover:bg-primary/[0.06]"
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </DiscoveryScreen>
        );
      }

      case "monthlyIncome": {
        const c = discoveryCopy.monthlyIncome;
        const incomeField = findJourneyField(journeyConfig, "monthlyIncomeLabel", "monthlyIncome");
        const bounds = resolveMonthlyIncomeBounds(journeyConfig, answers.incomeType, {
          min: c.min,
          max: c.max,
        });
        const value = Math.min(Math.max(answers.monthlyIncome, bounds.min), bounds.max);
        return (
          <DiscoveryScreen stepKey="monthlyIncome">
            <QuestionHeader
              heading={
                productCode === "home-loan-balance-transfer"
                  ? incomeField?.label || "What is your monthly salary income?"
                  : incomeField?.label || c.heading
              }
              helper={
                productCode === "home-loan-balance-transfer"
                  ? incomeField?.helpText || "Monthly salary income."
                  : incomeField?.helpText || c.helper
              }
            />
            <div className="mx-auto w-full max-w-lg">
              <PremiumSlider
                value={value}
                min={bounds.min}
                max={bounds.max}
                minLabel={formatJourneyInrLabel(bounds.min)}
                maxLabel={formatJourneyInrLabel(bounds.max)}
                onChange={(v) => setAnswer("monthlyIncome", v)}
              />
              <div className="mt-8 flex justify-center">
                <Button
                  size="lg"
                  className="h-12 px-10"
                  onClick={() => {
                    setAnswer("monthlyIncome", value);
                    goNext();
                  }}
                >
                  {c.cta}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </DiscoveryScreen>
        );
      }

      case "approxCibilScore": {
        const c = discoveryCopy.approxCibilScore;
        const field = findJourneyField(journeyConfig, "approxCibilScore");
        const options = cibilFieldOptions(journeyConfig);
        const fallback = [
          { value: "not_known", label: "Not Known" },
          { value: "below_600", label: "Below 600" },
          { value: "600_649", label: "600 – 649" },
          { value: "650_699", label: "650 – 699" },
          { value: "700_749", label: "700 – 749" },
          { value: "750_799", label: "750 – 799" },
          { value: "800_plus", label: "800+" },
        ];
        const shown = options.length ? options : fallback;
        return (
          <DiscoveryScreen stepKey="approxCibilScore">
            <QuestionHeader heading={field?.label || c.heading} helper={field?.helpText || c.helper} />
            <div className="mx-auto grid w-full max-w-lg gap-3">
              {shown.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    setAnswer("approxCibilScore", opt.value);
                    nudgeCompass();
                    goNext();
                  }}
                  className={cn(
                    "rounded-2xl border p-5 text-left text-lg font-medium transition-all duration-300",
                    "border-white/[0.08] bg-white/[0.02] hover:border-primary/30 hover:bg-primary/[0.06]",
                    answers.approxCibilScore === opt.value && "border-primary/35 bg-primary/[0.08]",
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </DiscoveryScreen>
        );
      }

      case "existingEmi": {
        const c = discoveryCopy.existingEmi;
        const obligations = findJourneyField(
          journeyConfig,
          "existingEmi",
          "existingEmiLabel",
          "assessment:incomeAndObligations.existingMonthlyObligations",
        );
        const heading =
          productCode === "home-loan-balance-transfer"
            ? obligations?.label || "Other monthly EMIs"
            : c.heading;
        const helper =
          productCode === "home-loan-balance-transfer"
            ? "Include other loans and card EMIs. Do not include the EMI of the home loan you want to transfer."
            : c.helper;
        return (
          <DiscoveryScreen stepKey="existingEmi">
            <QuestionHeader heading={heading} helper={helper} />
            <div className="mx-auto w-full max-w-lg">
              <PremiumSlider
                value={answers.existingEmi}
                min={c.min}
                max={c.max}
                minLabel={c.minLabel}
                maxLabel={c.maxLabel}
                onChange={(v) => setAnswer("existingEmi", v)}
              />
              <div className="mt-8 flex justify-center">
                <Button
                  size="lg"
                  className="h-12 px-10"
                  onClick={() => {
                    setAnswer("existingEmi", answers.existingEmi);
                    goNext();
                  }}
                >
                  {c.cta}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </DiscoveryScreen>
        );
      }

      case "city":
        return <CityStep />;

      case "analysing":
        return <DiscoveryAnalysisStep />;

      case "advantage":
        return <DiscoveryAdvantageStep />;

      case "lenders":
        return <DiscoveryLendersStep />;

      case "documents":
        return <DiscoveryDocumentsStep />;

      case "review":
        return <DiscoveryReviewStep />;

      case "confirmation":
        return <DiscoveryConfirmationStep />;

      default:
        if (step.startsWith("field:")) {
          return <DiscoveryConfiguredQuestions fieldId={step.slice("field:".length)} />;
        }
        if (stage) return <DiscoveryConfiguredQuestions stageId={stage.stageId} />;
        return null;
    }
  };

  const stageQuestions = activeFieldId && isConfiguredQuestionStage(step)
    ? fieldsForConfiguredStage(step, journeyConfig).filter((field) => governedFieldVisible(field, answers.fieldAnswers ?? {}))
    : [];
  const questionIndex = stageQuestions.findIndex((field) => field.fieldId === activeFieldId);
  const questionProgress = activeFieldId && questionIndex >= 0
    ? { fieldId: activeFieldId, position: questionIndex + 1, total: stageQuestions.length }
    : null;

  return (
    <motion.div
      className="fixed inset-0 z-50 flex flex-col overflow-x-hidden overflow-y-hidden bg-[#05070c]"
      initial={reduceMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={reduceMotion ? undefined : { opacity: 0 }}
      transition={{ duration: 0.2, ease: smoothEase }}
      role="dialog"
      aria-modal="true"
      aria-label="COMPASS Discovery Journey"
    >
      <div className="border-b border-white/[0.06] bg-[#05070c]/80 px-4 py-4 backdrop-blur-xl sm:px-6">
        <div className="mx-auto flex min-w-0 max-w-4xl items-center justify-between gap-2">
          {step !== "welcome" && step !== "analysing" && step !== "confirmation" ? (
            <button
              type="button"
              onClick={goBack}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/[0.08] text-muted-foreground transition hover:text-foreground"
              aria-label="Go back"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          ) : (
            <span className="w-10" />
          )}
          <DiscoveryProgress step={step} productCode={productCode} question={questionProgress} />
          <button
            type="button"
            onClick={closeDiscovery}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/[0.08] text-muted-foreground transition hover:text-foreground"
            aria-label="Close journey"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto overflow-x-hidden px-4 py-8 sm:px-6 sm:py-12">
        <div className="mx-auto flex w-full min-w-0 max-w-3xl flex-1 flex-col">
          <AnimatePresence mode="wait">{renderStep()}</AnimatePresence>
        </div>
      </div>
      <DiscoveryExpertActions />
    </motion.div>
  );
}
