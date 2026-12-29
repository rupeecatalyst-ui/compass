import {
  DIGITAL_LEAD_CHANNEL_LABELS,
  DIGITAL_LEAD_ENTRY_POINT_LABELS,
  type DigitalLeadChannel,
  type DigitalLeadEntryPoint,
} from "@/constants/digital-lead-workbench";

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function lower(value: unknown): string {
  return text(value).toLowerCase();
}

export function resolveAcquisitionChannel(input: {
  utmSource?: unknown;
  utmMedium?: unknown;
  sourceCode?: unknown;
  compassChannel?: unknown;
  campaignId?: unknown;
  gclid?: unknown;
  fbclid?: unknown;
}): DigitalLeadChannel {
  const source = lower(input.utmSource);
  const medium = lower(input.utmMedium);
  const blob = `${source} ${medium}`;

  if (text(input.gclid)) return "google_ads";
  if (text(input.fbclid) && !source.includes("instagram")) return "facebook";

  if (!source && !medium) {
    if (text(input.campaignId) || lower(input.compassChannel) === "campaign") {
      return "other_governed";
    }
    if (
      lower(input.sourceCode) === "website_compass" ||
      lower(input.sourceCode) === "marketing_email" ||
      lower(input.sourceCode) === "campaign" ||
      lower(input.compassChannel) === "website"
    ) {
      return lower(input.sourceCode) === "marketing_email" ? "email_campaign" : "direct_website";
    }
    return "unknown";
  }

  if (blob.includes("google") || source === "adwords" || medium === "cpc" || medium === "ppc") {
    return "google_ads";
  }
  if (source.includes("facebook") || source === "fb" || source === "meta") return "facebook";
  if (source.includes("instagram") || source === "ig") return "instagram";
  if (source.includes("whatsapp") || medium.includes("whatsapp")) return "whatsapp_campaign";
  if (source.includes("email") || medium === "email" || medium === "newsletter") return "email_campaign";
  if (source.includes("chatgpt") || medium.includes("chatgpt")) return "chatgpt_ads";
  if (medium === "organic" || source === "organic" || blob.includes("organic")) return "organic_search";
  if (medium === "referral" || source === "referral" || source.includes("referr")) return "referral";
  if (source === "direct" || medium === "direct" || source === "(direct)") return "direct_website";
  if (source || medium) return "other_governed";
  return "unknown";
}

export function resolveEntryPoint(input: {
  hasSaarathiSession: boolean;
  hasCompassOpportunity: boolean;
  sourceCode?: unknown;
}): DigitalLeadEntryPoint {
  if (input.hasSaarathiSession) return "saarathi_loan_fitness_check";
  if (input.hasCompassOpportunity || lower(input.sourceCode) === "website_compass") {
    return "compass_direct_product_journey";
  }
  if (
    lower(input.sourceCode) === "digital_marketing" ||
    lower(input.sourceCode) === "marketing_email" ||
    lower(input.sourceCode) === "campaign"
  ) {
    return "other_governed_digital";
  }
  return "other_governed_digital";
}

export function entryPointLabel(id: DigitalLeadEntryPoint): string {
  return DIGITAL_LEAD_ENTRY_POINT_LABELS[id];
}

export function channelLabel(id: DigitalLeadChannel): string {
  return DIGITAL_LEAD_CHANNEL_LABELS[id];
}

export function readJsonRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

export function optionalText(value: unknown): string | null {
  const next = text(value);
  return next || null;
}
