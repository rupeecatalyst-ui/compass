/**
 * COMPASS first-party attribution continuity.
 * Remembers the first landing UTM / click identifiers in sessionStorage.
 * Does not load external analytics pixels.
 */

const STORAGE_KEY = "compass.attribution.v1";
const MAX_LEN = 200;

export type CompassCapturedAttribution = {
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  utmTerm?: string;
  gclid?: string;
  fbclid?: string;
  landingPath?: string;
  entryPath?: string;
  referralRef?: string;
};

function clip(value: string | null): string | undefined {
  const next = value?.trim();
  if (!next) return undefined;
  return next.slice(0, MAX_LEN);
}

export function readAttributionFromSearch(search: string, pathname: string): CompassCapturedAttribution {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  return {
    utmSource: clip(params.get("utm_source")),
    utmMedium: clip(params.get("utm_medium")),
    utmCampaign: clip(params.get("utm_campaign")),
    utmContent: clip(params.get("utm_content")),
    utmTerm: clip(params.get("utm_term")),
    gclid: clip(params.get("gclid")),
    fbclid: clip(params.get("fbclid")),
    landingPath: pathname.startsWith("/") ? pathname.slice(0, MAX_LEN) : undefined,
    entryPath: pathname.startsWith("/") ? pathname.slice(0, MAX_LEN) : undefined,
    referralRef: (() => {
      const value = params.get("ref")?.trim();
      return value && /^[A-Za-z0-9_-]{8,64}$/.test(value) ? value.slice(0, MAX_LEN) : undefined;
    })(),
  };
}

export function hasCampaignSignal(fields: CompassCapturedAttribution): boolean {
  return Boolean(
    fields.utmSource ||
      fields.utmMedium ||
      fields.utmCampaign ||
      fields.utmContent ||
      fields.utmTerm ||
      fields.gclid ||
      fields.fbclid,
  );
}

function attributionFingerprint(fields: CompassCapturedAttribution): string {
  return [
    fields.utmSource ?? "",
    fields.utmMedium ?? "",
    fields.utmCampaign ?? "",
    fields.utmContent ?? "",
    fields.utmTerm ?? "",
    fields.gclid ?? "",
    fields.fbclid ?? "",
  ].join("|");
}

/** First-touch for persistence, or a later distinct campaign landing for subsequent tracking. */
export function resolveStartAttribution(
  storage: { getItem(key: string): string | null; setItem(key: string, value: string): void },
  search: string,
  pathname: string,
): CompassCapturedAttribution {
  const firstTouch = rememberFirstTouchAttribution(storage, search, pathname);
  const current = readAttributionFromSearch(search, pathname);
  if (hasCampaignSignal(current) && attributionFingerprint(current) !== attributionFingerprint(firstTouch)) {
    return current;
  }
  return firstTouch;
}

export function rememberFirstTouchAttribution(
  storage: { getItem(key: string): string | null; setItem(key: string, value: string): void },
  search: string,
  pathname: string,
): CompassCapturedAttribution {
  const incoming = readAttributionFromSearch(search, pathname);
  const existingRaw = storage.getItem(STORAGE_KEY);
  if (existingRaw) {
    try {
      return JSON.parse(existingRaw) as CompassCapturedAttribution;
    } catch {
      /* Replace unreadable first-touch with the current landing. */
    }
  }
  const stored: CompassCapturedAttribution = {
    ...incoming,
    landingPath: incoming.landingPath,
    entryPath: incoming.entryPath,
  };
  if (hasCampaignSignal(incoming) || stored.landingPath) {
    storage.setItem(STORAGE_KEY, JSON.stringify(stored));
  }
  return stored;
}

export function recallFirstTouchAttribution(storage: {
  getItem(key: string): string | null;
}): CompassCapturedAttribution {
  const raw = storage.getItem(STORAGE_KEY);
  if (!raw) return {};
  try {
    return JSON.parse(raw) as CompassCapturedAttribution;
  } catch {
    return {};
  }
}

export function currentSubsequentAttribution(search: string, pathname: string): CompassCapturedAttribution {
  return readAttributionFromSearch(search, pathname);
}
