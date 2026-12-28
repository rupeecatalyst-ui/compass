import { readProductCodeFromPathname } from "@/config/compass-lending-products";
import { ROUTES } from "@/constants/routes";
import {
  hasCampaignSignal,
  readAttributionFromSearch,
  recallFirstTouchAttribution,
  resolveStartAttribution,
  type CompassCapturedAttribution,
} from "@/lib/digital-attribution";

export const SAARATHI_BRAND = {
  name: "Saarthi",
  title: "Your Loan Specialist",
  line: "Guiding Every Loan Decision",
  cta: "Talk to Saarthi",
  asset: "/brand/saarathi-character.png",
} as const;

export const SAARATHI_OPENERS = {
  home: "Let's discover your financial advantage.",
  "home-loan": "Planning to buy your dream home?",
  "home-loan-balance-transfer": "Could you be saving on your existing home loan?",
  "personal-loan": "Let's explore your personal financing needs.",
  "loan-against-property": "Discover the financial potential of your property.",
  "business-loan": "Let's find funding options for your business.",
  "education-loan": "Planning for a brighter future?",
  "working-capital": "Let's understand your business funding requirements.",
} as const;

export type SaarathiContext = keyof typeof SAARATHI_OPENERS;

const SAARATHI_CAMPAIGN = "quick-compare";

const CAMPAIGN_PARAMS: ReadonlyArray<[string, keyof CompassCapturedAttribution]> = [
  ["utm_source", "utmSource"],
  ["utm_medium", "utmMedium"],
  ["utm_campaign", "utmCampaign"],
  ["utm_content", "utmContent"],
  ["utm_term", "utmTerm"],
  ["gclid", "gclid"],
  ["fbclid", "fbclid"],
];

/** Only the product context and campaign identifiers travel in this URL. */
export function saarathiHref(context: SaarathiContext = "home", currentSearch = "") {
  const params = new URLSearchParams({ context });
  const current = readAttributionFromSearch(currentSearch, "");
  if (hasCampaignSignal(current) && !isSaarathiMarker(current)) {
    for (const [param, key] of CAMPAIGN_PARAMS) {
      const value = current[key];
      if (value) params.set(param, value);
    }
  } else {
    params.set("utm_campaign", SAARATHI_CAMPAIGN);
    params.set("utm_source", context);
  }
  return `${ROUTES.QUICK_COMPARE}?${params.toString()}`;
}

function isSaarathiMarker(fields: CompassCapturedAttribution): boolean {
  return fields.utmCampaign === SAARATHI_CAMPAIGN && Object.prototype.hasOwnProperty.call(SAARATHI_OPENERS, fields.utmSource ?? "");
}

export function readSaarathiContext(value: string | null): SaarathiContext {
  if (value && Object.prototype.hasOwnProperty.call(SAARATHI_OPENERS, value)) return value as SaarathiContext;
  return "home";
}

/** Saarthi context for the product the visitor is currently viewing. */
export function saarathiContextForLocation(pathname: string, search: string): SaarathiContext {
  const path = pathname.replace(/\/$/, "") || "/";
  if (path === ROUTES.QUICK_COMPARE) {
    return readSaarathiContext(new URLSearchParams(search).get("context"));
  }
  if (path === "/education-loan") return "education-loan";
  const product = readProductCodeFromPathname(path, search);
  return product && product !== "home" ? readSaarathiContext(product) : "home";
}

/** An existing campaign attribution outranks the Saarthi entry marker. */
export function resolveSaarathiAttribution(
  storage: { getItem(key: string): string | null; setItem(key: string, value: string): void },
  search: string,
  pathname: string,
): CompassCapturedAttribution {
  const current = readAttributionFromSearch(search, pathname);
  const firstTouch = recallFirstTouchAttribution(storage);
  if (isSaarathiMarker(current) && hasCampaignSignal(firstTouch) && !isSaarathiMarker(firstTouch)) {
    return firstTouch;
  }
  return resolveStartAttribution(storage, search, pathname);
}
