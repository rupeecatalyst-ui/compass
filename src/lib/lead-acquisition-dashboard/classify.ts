/**
 * Lead acquisition classification SSOT for User Home KPI totals and drilldowns.
 * Digital and Offline membership are positively identified from authoritative source codes.
 * Unknown or unattributed sources are unclassified and excluded from both cards.
 */

import { DIGITAL_COMPASS_SOURCE_CODES } from "@/constants/digital-lead-workbench";
import {
  LEGACY_OPPORTUNITY_BUSINESS_SOURCES,
  OPPORTUNITY_BUSINESS_SOURCES,
} from "@/constants/opportunity-business-source";

export type LeadAcquisitionClassification = "digital" | "offline" | "unclassified";

const DIGITAL_SOURCE_CODES = new Set<string>(DIGITAL_COMPASS_SOURCE_CODES);

export const OFFLINE_OPPORTUNITY_SOURCE_CODES: readonly string[] = [
  ...OPPORTUNITY_BUSINESS_SOURCES.map((row) => row.code),
  ...LEGACY_OPPORTUNITY_BUSINESS_SOURCES.map((row) => row.code),
].filter((code) => !DIGITAL_SOURCE_CODES.has(code));

const OFFLINE_SOURCE_CODES = new Set(OFFLINE_OPPORTUNITY_SOURCE_CODES);

export function isDigitalOpportunitySource(sourceCode: string | null | undefined): boolean {
  const code = (sourceCode || "").trim();
  return DIGITAL_SOURCE_CODES.has(code);
}

export function isOfflineOpportunitySource(sourceCode: string | null | undefined): boolean {
  const code = (sourceCode || "").trim();
  return OFFLINE_SOURCE_CODES.has(code);
}

export function classifyOpportunityAcquisition(
  sourceCode: string | null | undefined,
): LeadAcquisitionClassification {
  if (isDigitalOpportunitySource(sourceCode)) return "digital";
  if (isOfflineOpportunitySource(sourceCode)) return "offline";
  return "unclassified";
}
