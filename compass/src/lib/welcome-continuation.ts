export type WelcomeConfigPhase = "loading" | "ready" | "unavailable";

export type WelcomeContinuation = "advance" | "remember" | "unavailable" | "ignore";

/**
 * One Let's Begin click.
 * A click before the journey definition has loaded is remembered and advances once it loads.
 * A second click while that advance is in flight does not move another step.
 */
export function decideWelcomeContinuation(input: {
  phase: WelcomeConfigPhase;
  advanceInFlight: boolean;
}): WelcomeContinuation {
  if (input.advanceInFlight) return "ignore";
  if (input.phase === "unavailable") return "unavailable";
  if (input.phase === "loading") return "remember";
  return "advance";
}

export function shouldFlushRememberedWelcome(
  phase: WelcomeConfigPhase,
  remembered: boolean,
): boolean {
  return phase === "ready" && remembered;
}
