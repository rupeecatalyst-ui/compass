"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { OrbitalIntelligence } from "@/components/analysis/orbital-intelligence";
import { DiscoveryCompass } from "@/components/home-loan-experience/discovery/discovery-compass";
import { useDiscovery } from "@/components/home-loan-experience/discovery/discovery-context";
import { discoveryCopy } from "@/config/home-loan-discovery";
import { Button } from "@/components/ui/button";
import { smoothEase } from "@/lib/animations";
import { authoritativeRequestedAmountRupees, customerFactIdentity } from "@/lib/declarable-journey-answers";
import {
  advantageScreen,
  assessmentOutcomeFromExistingFields,
  publishedAdvantageIsDisplayable,
} from "@/lib/advantage-navigation";
import { LENDER_MATCH_LOADING_MESSAGES, lenderMatchAction } from "@/lib/lender-match-request";

function formatInrWhole(value: string | number | null | undefined): string | null {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return null;
  return `₹${Math.round(n).toLocaleString("en-IN")}`;
}

export function DiscoveryAdvantageStep() {
  const {
    answers,
    compassNudge,
    intelligence,
    intelligenceLoading,
    intelligenceError,
    persistencePending,
    persistenceWaitExceeded,
    intelligenceWaitExceeded,
    goNext,
    loadIntelligence,
    completeJourney,
    journeySessionToken,
  } = useDiscovery();
  const reduceMotion = useReducedMotion();
  const c = discoveryCopy.advantage;

  const advantage = intelligence?.advantage;
  const requestedFromAnswersAmount = authoritativeRequestedAmountRupees(answers);
  const requestedFromCalculation = formatInrWhole(advantage?.requestedLoanAmount);
  const requestedFromAnswers = formatInrWhole(requestedFromAnswersAmount);
  const factIdentity = customerFactIdentity(answers);
  const analysisKey = `${journeySessionToken ?? ""}:${factIdentity}`;
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const assessmentCurrent = Boolean(intelligence) && loadedKey === analysisKey;
  const displayable =
    assessmentCurrent && publishedAdvantageIsDisplayable(advantage, requestedFromAnswersAmount);
  const assessmentOutcome =
    intelligence?.assessmentOutcome ??
    assessmentOutcomeFromExistingFields({
      recommendationsStatus: intelligence?.recommendationsStatus,
      lenderCount: intelligence?.lenders.length ?? 0,
      assistedOffer: Boolean(intelligence?.assistedOffer),
    });
  const navigation = intelligenceError
    ? "retry"
    : !assessmentCurrent
      ? "wait"
      : advantageScreen({
          assessmentOutcome,
          advantageDisplayable: displayable,
        });
  const calculationMatchesCurrentAmount = displayable;
  const analysisInFlight = persistencePending || intelligenceLoading;
  const [messageIndex, setMessageIndex] = useState(0);
  const opened = useRef(false);
  const mounted = useRef(true);
  const attemptedKey = useRef<string | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!journeySessionToken || analysisInFlight || intelligenceError) return;
    if (assessmentCurrent && calculationMatchesCurrentAmount) return;
    if (attemptedKey.current === analysisKey) return;
    attemptedKey.current = analysisKey;
    const requestedKey = analysisKey;
    void loadIntelligence().then((ok) => {
      if (ok) setLoadedKey(requestedKey);
    });
  }, [
    analysisKey,
    assessmentCurrent,
    calculationMatchesCurrentAmount,
    analysisInFlight,
    intelligenceError,
    journeySessionToken,
    loadIntelligence,
  ]);

  useEffect(() => {
    if (!intelligence || intelligenceError) return;
    if (navigation === "retry" || navigation === "not_ready" || navigation === "wait") return;
    // Marks the consultation complete for ambient context only. It does not change the step.
    completeJourney();
  }, [completeJourney, intelligence, intelligenceError, navigation]);

  useEffect(() => {
    if (analysisInFlight) return;
    if (navigation !== "lender_recommendations" && navigation !== "assisted_offer") return;
    if (!mounted.current || opened.current) return;
    opened.current = true;
    goNext();
  }, [analysisInFlight, goNext, navigation]);

  useEffect(() => {
    if (!intelligenceLoading || intelligenceWaitExceeded || reduceMotion) return;
    const timer = window.setInterval(() => {
      setMessageIndex((index) => (index + 1) % LENDER_MATCH_LOADING_MESSAGES.length);
    }, 2500);
    return () => window.clearInterval(timer);
  }, [intelligenceLoading, intelligenceWaitExceeded, reduceMotion]);

  const openMatches = () => {
    if (!mounted.current || opened.current) return;
    opened.current = true;
    goNext();
  };

  const onBestLenderMatch = () => {
    const action = lenderMatchAction({
      loading: analysisInFlight,
      failed: Boolean(intelligenceError),
      ready: displayable,
    });
    if (action === "wait") return;
    if (action === "open") {
      openMatches();
      return;
    }
    if (action !== "retry") return;
    const requestedKey = analysisKey;
    attemptedKey.current = requestedKey;
    void loadIntelligence().then((ok) => {
      if (ok) setLoadedKey(requestedKey);
    });
  };

  return (
    <motion.div
      key="advantage"
      initial={reduceMotion ? false : { opacity: 0, y: 20, filter: "blur(8px)" }}
      animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      exit={reduceMotion ? undefined : { opacity: 0, y: -16, filter: "blur(6px)" }}
      transition={{ duration: 0.5, ease: smoothEase }}
      className="flex flex-1 flex-col"
    >
      <div className="flex flex-1 flex-col items-center justify-center text-center">
        <DiscoveryCompass nudgeKey={compassNudge} size="lg" />

        <h2 className="mt-8 text-2xl font-semibold tracking-tight sm:text-3xl">{c.heading}</h2>

        {persistencePending && persistenceWaitExceeded ? (
          <p className="mt-8 max-w-md text-sm text-muted-foreground" aria-live="polite" aria-busy="true">
            Saving your answers is taking longer than expected. Your calculation will start once they have been saved.
          </p>
        ) : persistencePending ? (
          <p className="mt-8 max-w-md text-sm text-muted-foreground" aria-live="polite">
            Saving your answers before we calculate your Advantage.
          </p>
        ) : intelligenceLoading && intelligenceWaitExceeded ? (
          <p className="mt-8 max-w-md text-sm text-muted-foreground" aria-live="polite" aria-busy="true">
            This is taking longer than expected. Your calculation is still running and will appear here when it finishes.
          </p>
        ) : intelligenceLoading ? (
          <div className="mt-8 flex w-full flex-col items-center" aria-live="polite" aria-busy="true">
            <OrbitalIntelligence />
            <p className="mt-4 max-w-sm text-sm text-muted-foreground">
              {LENDER_MATCH_LOADING_MESSAGES[messageIndex]}
            </p>
          </div>
        ) : intelligenceError || navigation === "retry" ? (
          <div className="mt-8 max-w-md">
            <p className="text-sm text-muted-foreground">
              {intelligenceError ||
                "We could not complete analysis right now. Your details are saved — please try again shortly."}
            </p>
            {intelligence?.recommendationsMessage?.startsWith("Technical fixture") ? (
              <p className="mt-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {intelligence.recommendationsMessage}
              </p>
            ) : null}
          </div>
        ) : displayable && advantage && navigation === "show_advantage" ? (
          <motion.div
            initial={reduceMotion ? false : { opacity: 0, y: 20, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.65, ease: smoothEase }}
            className="mx-auto mt-10 w-full max-w-lg rounded-3xl border border-primary/35 bg-primary/[0.08] p-8 shadow-[0_0_64px_-20px_var(--glow)] sm:p-10"
          >
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
              {c.requestedAmountLabel}
            </p>
            <p className="mt-2 text-lg font-medium text-foreground sm:text-xl">
              {requestedFromCalculation || requestedFromAnswers}
            </p>
            <p className="mt-6 text-[10px] font-semibold uppercase tracking-[0.2em] text-primary">
              {c.resultTitle}
            </p>
            <p className="mt-4 text-4xl font-bold tracking-tight text-gradient sm:text-5xl">
              {advantage.amountFormatted}
            </p>
            <p className="mt-6 text-left text-sm leading-relaxed text-muted-foreground">
              {c.eligibilityNote}
            </p>
          </motion.div>
        ) : navigation === "not_ready" ? (
          <p className="mt-8 max-w-md text-sm leading-relaxed text-muted-foreground">
            {intelligence?.recommendationsMessage || "A few details are still needed before we can prepare guidance."}
          </p>
        ) : !assessmentCurrent ? (
          <p className="mt-8 max-w-md text-sm text-muted-foreground" aria-live="polite">
            {LENDER_MATCH_LOADING_MESSAGES[1]}
          </p>
        ) : navigation === "lender_recommendations" || navigation === "assisted_offer" ? (
          <p className="mt-8 max-w-md text-sm text-muted-foreground" aria-live="polite">
            Preparing the next step from your assessment.
          </p>
        ) : intelligence ? null : (
          <p className="mt-6 text-sm text-muted-foreground">
            Your COMPASS Advantage is ready to calculate from the details you have shared.
          </p>
        )}

        {navigation === "show_advantage" || navigation === "retry" || (intelligenceError && !analysisInFlight) ? (
          <Button
            size="lg"
            className="mt-10 h-12 w-full max-w-md sm:w-auto sm:px-10"
            onClick={navigation === "retry" || intelligenceError ? () => void loadIntelligence() : onBestLenderMatch}
          >
            {navigation === "retry" || intelligenceError ? "Try again" : c.showMatches}
            <ArrowRight className="h-4 w-4" />
          </Button>
        ) : null}
      </div>
    </motion.div>
  );
}
