/**
 * Presentation helpers for the published slider and exact-value input.
 * Ranges come from the Catalyst One journey DTO. Nothing here calculates eligibility.
 */
import type { CompassJourneySlider } from "@/lib/journey-config";

const LAKH = 1_00_000;
const CRORE = 1_00_00_000;

/** Largest value the input accepts when no product limit is published. */
const SAFE_LIMIT = 99_99_99_99_99_999;

export type SliderUnit = CompassJourneySlider["unit"];

export type SliderBounds = {
  unit: SliderUnit;
  /** Hard limits for the exact value. */
  min: number;
  max: number | null;
  /** Display range of the slider track. */
  trackMin: number;
  trackMax: number;
  maxMessage?: string;
};

function readNumber(raw: string | undefined): number | null {
  const text = (raw ?? "").replace(/,/g, "").trim();
  if (!text) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

function trim(value: number, digits = 2): string {
  return Number(value.toFixed(digits)).toLocaleString("en-IN", { maximumFractionDigits: digits });
}

export function formatIndianAmount(value: number): string {
  if (value >= CRORE) return `₹${trim(value / CRORE)} Crore`;
  if (value >= LAKH) return `₹${trim(value / LAKH)} Lakh`;
  return `₹${Math.round(value).toLocaleString("en-IN")}`;
}

export function formatYearsMonths(years: number): string {
  const total = Math.round(years * 12);
  const whole = Math.floor(total / 12);
  const months = total % 12;
  const parts: string[] = [];
  if (whole || !months) parts.push(`${whole} ${whole === 1 ? "year" : "years"}`);
  if (months) parts.push(`${months} ${months === 1 ? "month" : "months"}`);
  return parts.join(" ");
}

export function formatSliderValue(unit: SliderUnit, value: number): string {
  switch (unit) {
    case "currency":
      return formatIndianAmount(value);
    case "months": {
      const years = value / 12;
      return value >= 12 ? `${value} months (${formatYearsMonths(years)})` : `${value} months`;
    }
    case "years":
      return `${value} ${value === 1 ? "year" : "years"}`;
    case "years_months":
      return formatYearsMonths(value);
    default:
      return value.toLocaleString("en-IN");
  }
}

export function formatTrackLabel(unit: SliderUnit, value: number): string {
  if (unit === "months") return `${value} months`;
  if (unit === "years_months") return formatYearsMonths(value);
  return formatSliderValue(unit, value);
}

/** Exact stored form. Fractional years are written so they land on a whole month. */
export function serialiseSliderValue(unit: SliderUnit, value: number): string {
  if (unit === "years_months") {
    const months = Math.round(value * 12);
    return String(Number((months / 12).toFixed(4)));
  }
  return String(Math.trunc(value));
}

function niceCeiling(value: number): number {
  if (value <= 0) return 0;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const scaled = value / magnitude;
  const step = scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 5 ? 5 : 10;
  return step * magnitude;
}

export function resolveSliderBounds(
  field: { min?: number; max?: number; slider: CompassJourneySlider },
  answers: Record<string, string>,
): SliderBounds {
  const { slider } = field;
  let min = field.min ?? 0;
  let max = field.max ?? null;
  let trackMin = slider.min;
  let trackMax = slider.max;
  let maxMessage: string | undefined;

  if (slider.responsiveTo) {
    const base = slider.responsiveTo.fieldIds
      .map((id) => readNumber(answers[id]))
      .find((value): value is number => value != null && value > 0);
    if (base != null) {
      const scaled = base * slider.responsiveTo.multiplier;
      trackMax = slider.unit === "currency" ? Math.max(niceCeiling(scaled), LAKH) : scaled;
      if (slider.unit === "currency") trackMin = Math.min(trackMin, trackMax);
    }
  }

  if (slider.combinedWith) {
    const other = readNumber(answers[slider.combinedWith.fieldId]) ?? 0;
    min = Math.max(min, slider.combinedWith.min - other);
    max = Math.max(min, slider.combinedWith.max - other);
    trackMax = Math.min(trackMax, max);
    maxMessage = `Your total loan, including the outstanding amount, can be up to ${formatIndianAmount(slider.combinedWith.max)}.`;
  }

  if (slider.notAbove) {
    const ceiling = readNumber(answers[slider.notAbove.fieldId]);
    if (ceiling != null) {
      max = max == null ? ceiling : Math.min(max, ceiling);
      maxMessage = slider.notAbove.message;
    }
  }

  trackMin = Math.max(trackMin, min);
  if (max != null) trackMax = Math.min(trackMax, max);
  trackMax = Math.max(trackMax, trackMin);
  return { unit: slider.unit, min, max, trackMin, trackMax, maxMessage };
}

function currencyStep(value: number): number {
  if (value < LAKH) return 1_000;
  if (value < 10 * LAKH) return 5_000;
  if (value < 50 * LAKH) return 25_000;
  if (value < CRORE) return LAKH;
  if (value < 5 * CRORE) return 5 * LAKH;
  if (value < 25 * CRORE) return 10 * LAKH;
  if (value < 100 * CRORE) return 50 * LAKH;
  return CRORE;
}

/** Progressive slider stops. The exact input is not limited to these stops. */
export function sliderStops(unit: SliderUnit, min: number, max: number): number[] {
  if (max <= min) return [min];
  const stops = [min];
  if (unit === "currency") {
    let value = min;
    while (value < max && stops.length < 4000) {
      const step = currencyStep(value);
      value = Math.floor(value / step) * step + step;
      if (value < max) stops.push(value);
    }
  } else {
    const span = max - min;
    const step = unit === "years_months"
      ? (span <= 5 ? 1 / 12 : 0.25)
      : unit === "months" && span > 120
        ? 6
        : 1;
    for (let index = 1; ; index += 1) {
      const next = unit === "months" && step > 1
        ? (Math.floor(min / step) + index) * step
        : min + index * step;
      if (next >= max - 1e-9) break;
      stops.push(unit === "years_months" ? Math.round(next * 12) / 12 : next);
    }
  }
  stops.push(max);
  return stops;
}

export function nearestStopIndex(stops: readonly number[], value: number): number {
  let low = 0;
  let high = stops.length - 1;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (stops[mid] < value) low = mid + 1;
    else high = mid;
  }
  if (low > 0 && value - stops[low - 1] < stops[low] - value) return low - 1;
  return low;
}

export function parseExactInteger(raw: string): number | null {
  const digits = raw.replace(/[,\s₹]/g, "");
  if (!/^\d+$/.test(digits)) return null;
  const value = Number(digits);
  return Number.isSafeInteger(value) ? value : null;
}

export function sliderValueError(bounds: SliderBounds, value: number | null): string | null {
  if (value == null) return null;
  if (value < bounds.min) return `Enter at least ${formatTrackLabel(bounds.unit, bounds.min)}.`;
  if (bounds.max != null && value > bounds.max + 1e-6) {
    return bounds.maxMessage ?? `Enter up to ${formatTrackLabel(bounds.unit, bounds.max)}.`;
  }
  if (value > SAFE_LIMIT) return "Please check this amount.";
  return null;
}

/** Review text for a published slider or a list of existing loans. */
export function reviewValueFor(field: { fieldType?: string; slider?: { unit: SliderUnit } }, raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;
  if (field.slider) {
    const value = readNumber(text);
    if (value == null) return null;
    if (field.slider.unit === "currency") return `₹${Math.round(value).toLocaleString("en-IN")}`;
    return formatSliderValue(field.slider.unit, value);
  }
  if (field.fieldType !== "repeatable") return null;
  try {
    const entries = JSON.parse(text) as Array<Record<string, string>>;
    if (!Array.isArray(entries)) return null;
    return entries
      .map((entry) => {
        const amount = readNumber(entry.originalAmount);
        return [entry.lenderLabel || entry.lenderId || "", amount ? `₹${amount.toLocaleString("en-IN")}` : ""]
          .filter(Boolean)
          .join(" · ");
      })
      .filter(Boolean)
      .join("; ") || null;
  } catch {
    return null;
  }
}