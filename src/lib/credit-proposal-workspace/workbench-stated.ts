/**
 * Persist Credit Workbench stated verification onto Opportunity.lendingExtension.
 * Client-safe: no registry writes of its own.
 */

export const CREDIT_WORKBENCH_STATED_KEY = "creditWorkbenchStated";

const STATED_KEYS = [
  "statedIncomeMonthly",
  "statedObligations",
  "statedTurnover",
  "statedBusinessVintage",
  "statedNatureOfBusiness",
  "statedConstitution",
  "statedPropertyType",
  "statedPropertyValue",
  "statedPropertyLocation",
  "notes",
] as const;

export function sanitizeWorkbenchStated(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const row = raw as Record<string, unknown>;
  const out: Record<string, string> = {};
  for (const key of STATED_KEYS) {
    const value = typeof row[key] === "string" ? row[key].trim() : "";
    if (value) out[key] = value.slice(0, 500);
  }
  return out;
}

export function mergeCreditWorkbenchStatedIntoLendingExtension(
  existing: unknown,
  stated: unknown,
): Record<string, unknown> {
  const base =
    existing && typeof existing === "object" && !Array.isArray(existing)
      ? { ...(existing as Record<string, unknown>) }
      : {};
  const sanitized = sanitizeWorkbenchStated(stated);
  if (Object.keys(sanitized).length) {
    base[CREDIT_WORKBENCH_STATED_KEY] = sanitized;
  }
  return base;
}
