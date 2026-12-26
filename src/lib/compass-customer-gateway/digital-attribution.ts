/**
 * Milestone 05A — first-touch digital attribution on existing Opportunity / Quick Compare JSON.
 * Does not create a parallel tracking store. Never overwrites original acquisition fields.
 */

export const DIGITAL_ATTRIBUTION_FIRST_TOUCH_KEYS = [
  "utmSource",
  "utmMedium",
  "utmCampaign",
  "utmContent",
  "utmTerm",
  "gclid",
  "fbclid",
  "landingPath",
  "entryPath",
] as const;

export type DigitalAttributionFirstTouchKey = (typeof DIGITAL_ATTRIBUTION_FIRST_TOUCH_KEYS)[number];

export type DigitalAttributionFields = Partial<Record<DigitalAttributionFirstTouchKey, string>>;

export type DigitalAttributionSubsequent = DigitalAttributionFields & {
  capturedAt: string;
};

const MAX_LEN = 200;

function clip(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const next = value.trim();
  if (!next) return null;
  return next.slice(0, MAX_LEN);
}

function clipPath(value: unknown): string | null {
  const next = clip(value);
  if (!next || !next.startsWith("/")) return null;
  return next.split("?")[0]?.slice(0, MAX_LEN) || null;
}

export function sanitizeDigitalAttribution(input: Record<string, unknown> | null | undefined): DigitalAttributionFields {
  const source = input ?? {};
  const fields: DigitalAttributionFields = {};
  const assign = (key: DigitalAttributionFirstTouchKey, value: string | null) => {
    if (value) fields[key] = value;
  };
  assign("utmSource", clip(source.utmSource ?? source.utm_source));
  assign("utmMedium", clip(source.utmMedium ?? source.utm_medium));
  assign("utmCampaign", clip(source.utmCampaign ?? source.utm_campaign));
  assign("utmContent", clip(source.utmContent ?? source.utm_content));
  assign("utmTerm", clip(source.utmTerm ?? source.utm_term));
  assign("gclid", clip(source.gclid));
  assign("fbclid", clip(source.fbclid));
  assign("landingPath", clipPath(source.landingPath ?? source.landing_path));
  assign("entryPath", clipPath(source.entryPath ?? source.entry_path));
  return fields;
}

export function hasFirstTouchAttribution(snapshot: Record<string, unknown> | null | undefined): boolean {
  const current = sanitizeDigitalAttribution(snapshot ?? {});
  return DIGITAL_ATTRIBUTION_FIRST_TOUCH_KEYS.some((key) => Boolean(current[key]));
}

function attributionFingerprint(fields: DigitalAttributionFields): string {
  return DIGITAL_ATTRIBUTION_FIRST_TOUCH_KEYS.map((key) => fields[key] ?? "").join("|");
}

export function readSubsequentAttribution(snapshot: Record<string, unknown> | null | undefined): DigitalAttributionSubsequent[] {
  const raw = snapshot?.subsequentAttribution;
  if (!Array.isArray(raw)) return [];
  return raw
    .map((row) => {
      if (!row || typeof row !== "object" || Array.isArray(row)) return null;
      const record = row as Record<string, unknown>;
      const fields = sanitizeDigitalAttribution(record);
      const capturedAt = clip(record.capturedAt) ?? "";
      if (!capturedAt || !hasFirstTouchAttribution(fields)) return null;
      return { ...fields, capturedAt };
    })
    .filter((row): row is DigitalAttributionSubsequent => Boolean(row));
}

export function mergeFirstTouchAttribution(input: {
  current: Record<string, unknown> | null | undefined;
  incoming: Record<string, unknown> | null | undefined;
  capturedAt?: string;
}): { snapshot: Record<string, unknown>; wroteFirstTouch: boolean; wroteSubsequent: boolean } {
  const current = { ...(input.current ?? {}) };
  const incoming = sanitizeDigitalAttribution(input.incoming ?? {});
  if (!hasFirstTouchAttribution(incoming)) {
    return { snapshot: current, wroteFirstTouch: false, wroteSubsequent: false };
  }

  if (!hasFirstTouchAttribution(current)) {
    return {
      snapshot: { ...current, ...incoming },
      wroteFirstTouch: true,
      wroteSubsequent: false,
    };
  }

  const firstTouch = sanitizeDigitalAttribution(current);
  if (attributionFingerprint(firstTouch) === attributionFingerprint(incoming)) {
    return { snapshot: current, wroteFirstTouch: false, wroteSubsequent: false };
  }

  const subsequent = readSubsequentAttribution(current);
  const last = subsequent[subsequent.length - 1];
  if (last && attributionFingerprint(last) === attributionFingerprint(incoming)) {
    return { snapshot: current, wroteFirstTouch: false, wroteSubsequent: false };
  }

  return {
    snapshot: {
      ...current,
      subsequentAttribution: [
        ...subsequent,
        { ...incoming, capturedAt: input.capturedAt ?? new Date().toISOString() },
      ],
    },
    wroteFirstTouch: false,
    wroteSubsequent: true,
  };
}

export function toQuickCompareAttributionJson(fields: DigitalAttributionFields): Record<string, string> {
  const json: Record<string, string> = {};
  if (fields.utmSource) json.utm_source = fields.utmSource;
  if (fields.utmMedium) json.utm_medium = fields.utmMedium;
  if (fields.utmCampaign) json.utm_campaign = fields.utmCampaign;
  if (fields.utmContent) json.utm_content = fields.utmContent;
  if (fields.utmTerm) json.utm_term = fields.utmTerm;
  if (fields.gclid) json.gclid = fields.gclid;
  if (fields.fbclid) json.fbclid = fields.fbclid;
  if (fields.landingPath) json.landing_path = fields.landingPath;
  if (fields.entryPath) json.entry_path = fields.entryPath;
  return json;
}
