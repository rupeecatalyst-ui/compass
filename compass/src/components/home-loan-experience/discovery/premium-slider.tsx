"use client";

import { useId, useMemo, useState } from "react";
import { useReducedMotion } from "framer-motion";
import { formatInr, parseInr } from "@/components/home-loan-experience/hl-utils";
import {
  formatSliderValue as formatJourneySliderValue,
  formatTrackLabel,
  nearestStopIndex,
  parseExactInteger,
  sliderStops,
  sliderValueError,
  type SliderBounds,
} from "@/lib/journey-slider";
import { cn } from "@/lib/utils";

function formatSliderValue(value: number): string {
  if (value >= 1_00_00_000) {
    const cr = value / 1_00_00_000;
    return `₹${cr % 1 === 0 ? cr.toFixed(0) : cr.toFixed(1)} Crore`;
  }
  if (value >= 1_00_000) {
    const lakh = value / 1_00_000;
    return `₹${lakh % 1 === 0 ? lakh.toFixed(0) : lakh.toFixed(1)} Lakh`;
  }
  return `₹${formatInr(value)}`;
}

interface PremiumSliderProps {
  value: number;
  min: number;
  max: number;
  minLabel: string;
  maxLabel: string;
  onChange: (value: number) => void;
  className?: string;
  /** Integer rupees. Default 1 so the approved ceiling is always reachable. */
  step?: number;
  allowManualInput?: boolean;
  error?: string | null;
  overLimitMessage?: string;
  onManualError?: (message: string | null) => void;
}

export function PremiumSlider({
  value,
  min,
  max,
  minLabel,
  maxLabel,
  onChange,
  className,
  step = 1,
  allowManualInput = false,
  error = null,
  overLimitMessage,
  onManualError,
}: PremiumSliderProps) {
  const reduceMotion = useReducedMotion();
  const safeMax = max >= min ? max : min;
  const safeStep = Number.isInteger(step) && step > 0 ? step : 1;
  const clamped = Math.min(Math.max(Math.round(value), min), safeMax);
  const pct = safeMax === min ? 100 : ((clamped - min) / (safeMax - min)) * 100;
  const [draft, setDraft] = useState(formatInr(clamped));
  const overMaxMessage = overLimitMessage || `Enter an amount up to ${maxLabel}.`;

  return (
    <div className={cn("space-y-8", className)}>
      <p className="text-center text-3xl font-semibold tracking-tight text-gradient sm:text-4xl">
        {formatSliderValue(clamped)}
      </p>

      <div className="relative px-1 pt-2">
        <div className="relative h-2 overflow-hidden rounded-full bg-white/[0.06]">
          <div
            className={cn(
              "absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-primary/80 to-accent/80",
              reduceMotion ? "" : "transition-[width] duration-300 ease-out",
            )}
            style={{ width: `${pct}%` }}
          />
        </div>
        <input
          type="range"
          min={min}
          max={safeMax}
          step={safeStep}
          value={clamped}
          onChange={(e) => {
            const next = Math.round(Number(e.target.value));
            onManualError?.(null);
            onChange(next);
            setDraft(formatInr(next));
          }}
          className="absolute inset-x-0 top-0 h-6 w-full cursor-pointer appearance-none bg-transparent [&::-webkit-slider-thumb]:h-6 [&::-webkit-slider-thumb]:w-6 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-primary [&::-webkit-slider-thumb]:bg-[#0a0f17] [&::-webkit-slider-thumb]:shadow-[0_0_20px_var(--glow)]"
          aria-valuemin={min}
          aria-valuemax={safeMax}
          aria-valuenow={clamped}
        />
      </div>

      <div className="flex justify-between text-xs text-muted-foreground">
        <span>{minLabel}</span>
        <span>{maxLabel}</span>
      </div>

      {allowManualInput ? (
        <label className="block space-y-2">
          <span className="block text-center text-xs text-muted-foreground">Or enter the exact amount</span>
          <input
            type="text"
            inputMode="numeric"
            value={draft}
            onChange={(e) => {
              const raw = e.target.value;
              const parsed = parseInr(raw);
              setDraft(parsed ? formatInr(parsed) : raw.replace(/[^\d,]/g, ""));
              if (!parsed) {
                onManualError?.("Enter a valid requested amount.");
                return;
              }
              if (parsed > safeMax) {
                onManualError?.(overMaxMessage);
                return;
              }
              onManualError?.(null);
              onChange(parsed);
            }}
            className="mx-auto block w-full max-w-xs rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2.5 text-center text-sm tracking-wide text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "requested-amount-error" : undefined}
          />
        </label>
      ) : null}

      {error ? (
        <p id="requested-amount-error" className="text-center text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

const EXACT_INPUT =
  "h-12 w-full min-w-0 rounded-2xl border border-white/[0.1] bg-white/[0.03] px-4 text-base tabular-nums text-foreground outline-none focus:border-primary/40 focus-visible:ring-2 focus-visible:ring-primary/25";

/**
 * Published slider with a synchronised exact-value input.
 * A null value means the customer has not chosen anything yet.
 */
export function JourneyValueSlider({
  bounds,
  value,
  onChange,
  label,
  compact = false,
}: {
  bounds: SliderBounds;
  value: number | null;
  onChange: (value: number | null) => void;
  label: string;
  compact?: boolean;
}) {
  const id = useId();
  const { unit } = bounds;
  const stops = useMemo(
    () => sliderStops(unit, bounds.trackMin, bounds.trackMax),
    [unit, bounds.trackMin, bounds.trackMax],
  );
  const index = value == null ? 0 : nearestStopIndex(stops, value);
  const pct = stops.length <= 1 ? 0 : (index / (stops.length - 1)) * 100;
  const error = sliderValueError(bounds, value);
  const aboveTrack = value != null && value > bounds.trackMax && !error;
  const totalMonths = value == null ? null : Math.round(value * 12);

  const setPart = (part: "years" | "months", raw: string) => {
    const parsed = parseExactInteger(raw);
    const currentYears = totalMonths == null ? 0 : Math.floor(totalMonths / 12);
    const currentMonths = totalMonths == null ? 0 : totalMonths % 12;
    if (parsed == null && !raw.trim() && totalMonths == null) return;
    const years = part === "years" ? parsed ?? 0 : currentYears;
    const months = part === "months" ? Math.min(parsed ?? 0, 11) : currentMonths;
    onChange((years * 12 + months) / 12);
  };

  return (
    <div className={cn(compact ? "space-y-3" : "space-y-5")} data-journey-slider={unit}>
      <p
        className={cn(
          "break-words text-center font-semibold tracking-tight",
          compact ? "text-lg" : "min-h-10 text-2xl sm:text-3xl",
          value == null ? "text-muted-foreground" : "text-gradient",
        )}
        aria-live="polite"
        data-slider-display
      >
        {value == null ? "Choose a value" : formatJourneySliderValue(unit, value)}
      </p>

      <div className="space-y-1 px-1">
        <div className="relative flex h-11 items-center">
          <div className="relative h-2 w-full overflow-hidden rounded-full bg-white/[0.08]">
            <div
              className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-primary/80 to-accent/80"
              style={{ width: `${value == null ? 0 : pct}%` }}
            />
          </div>
          <input
            type="range"
            min={0}
            max={Math.max(stops.length - 1, 0)}
            step={1}
            value={index}
            aria-label={`${label} slider`}
            aria-valuetext={value == null ? "Not selected" : formatJourneySliderValue(unit, value)}
            onChange={(event) => onChange(stops[Number(event.target.value)] ?? bounds.trackMin)}
            onPointerUp={(event) => {
              if (value == null) onChange(stops[Number(event.currentTarget.value)] ?? bounds.trackMin);
            }}
            className={cn(
              "absolute inset-0 h-11 w-full cursor-pointer touch-pan-y appearance-none bg-transparent",
              "[&::-webkit-slider-thumb]:h-7 [&::-webkit-slider-thumb]:w-7 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-primary [&::-webkit-slider-thumb]:bg-[#0a0f17] [&::-webkit-slider-thumb]:shadow-[0_0_18px_var(--glow)]",
              "[&::-moz-range-thumb]:h-7 [&::-moz-range-thumb]:w-7 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-primary [&::-moz-range-thumb]:bg-[#0a0f17]",
              "focus-visible:outline-none focus-visible:[&::-webkit-slider-thumb]:ring-4 focus-visible:[&::-webkit-slider-thumb]:ring-primary/30",
            )}
          />
        </div>
        <div className="flex justify-between gap-3 text-xs text-muted-foreground">
          <span>{formatTrackLabel(unit, bounds.trackMin)}</span>
          <span className="text-right">
            {formatTrackLabel(unit, bounds.trackMax)}
            {bounds.max == null || bounds.max > bounds.trackMax ? "+" : ""}
          </span>
        </div>
      </div>

      {unit === "years_months" ? (
        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1.5 text-xs text-muted-foreground">
            <span>Years</span>
            <input
              inputMode="numeric"
              className={EXACT_INPUT}
              placeholder="0"
              value={totalMonths == null ? "" : String(Math.floor(totalMonths / 12))}
              onChange={(event) => setPart("years", event.target.value.replace(/\D/g, "").slice(0, 3))}
              aria-invalid={Boolean(error)}
            />
          </label>
          <label className="space-y-1.5 text-xs text-muted-foreground">
            <span>Months</span>
            <input
              inputMode="numeric"
              className={EXACT_INPUT}
              placeholder="0"
              value={totalMonths == null ? "" : String(totalMonths % 12)}
              onChange={(event) => setPart("months", event.target.value.replace(/\D/g, "").slice(0, 2))}
              aria-invalid={Boolean(error)}
            />
          </label>
        </div>
      ) : (
        <label htmlFor={id} className="block space-y-1.5">
          <span className="block text-xs text-muted-foreground">
            {unit === "currency" ? "Or type the exact amount" : "Or type the exact value"}
          </span>
          <span className="relative block">
            {unit === "currency" ? (
              <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-muted-foreground">₹</span>
            ) : null}
            <input
              id={id}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              data-exact-input
              value={value == null ? "" : unit === "currency" ? value.toLocaleString("en-IN") : String(value)}
              placeholder={unit === "currency" ? "Enter amount" : "Enter value"}
              onChange={(event) => {
                const digits = event.target.value.replace(/\D/g, "").slice(0, 13);
                onChange(digits ? parseExactInteger(digits) : null);
              }}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? `${id}-error` : undefined}
              className={cn(EXACT_INPUT, unit === "currency" && "pl-9", unit !== "currency" && unit !== "count" && "pr-20")}
            />
            {unit === "months" || unit === "years" ? (
              <span className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-sm text-muted-foreground">
                {unit}
              </span>
            ) : null}
          </span>
        </label>
      )}

      {aboveTrack ? (
        <p className="text-center text-xs text-muted-foreground">We will use the exact value you entered.</p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="text-center text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
