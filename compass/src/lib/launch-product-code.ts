/**
 * Product code for a discovery launch.
 * A click handler may pass a React event. That event is never a product code.
 * An explicit string is kept even when it is not a known product, so the page
 * product is not substituted for an invalid request.
 */

export type WelcomeConfigPhase = "loading" | "ready" | "unavailable";

export type DiscoveryLaunchResolution =
  | { status: "resolved"; productCode: string; source: "explicit" | "page" }
  | { status: "invalid-explicit"; productCode: string }
  | { status: "missing" };

const OBJECT_PRODUCT_CODE = "[object Object]";

export function isDiscoveryClickArgument(value: unknown): boolean {
  if (value == null || typeof value !== "object") return false;
  return (
    "nativeEvent" in value ||
    "currentTarget" in value ||
    "target" in value ||
    "preventDefault" in value
  );
}

export function resolveDiscoveryLaunchProduct(
  argument: unknown,
  pageProductCode: string | null | undefined,
): DiscoveryLaunchResolution {
  const page = typeof pageProductCode === "string" ? pageProductCode.trim() : "";
  if (typeof argument === "string") {
    const explicit = argument.trim();
    if (!explicit) {
      return page ? { status: "resolved", productCode: page, source: "page" } : { status: "missing" };
    }
    if (explicit === OBJECT_PRODUCT_CODE || explicit.includes("[object ")) {
      return { status: "invalid-explicit", productCode: explicit };
    }
    return { status: "resolved", productCode: explicit, source: "explicit" };
  }
  return page ? { status: "resolved", productCode: page, source: "page" } : { status: "missing" };
}

/**
 * Clear the loaded journey definition only when the launch changes product.
 * The clear must be a direct state update in the launch handler.
 * It must not run inside a setState updater: React may replay that updater
 * after the configuration response and erase the definition while the
 * welcome phase is already ready.
 */
export function shouldClearJourneyDefinitionOnLaunch(
  previousProductCode: string,
  nextProductCode: string,
): boolean {
  return previousProductCode !== nextProductCode;
}

/** A second click for the same open journey must not start another launch. */
export function shouldStartDiscoveryLaunch(input: {
  requestedProductCode: string;
  openProductCode: string;
  isOpen: boolean;
  phase: WelcomeConfigPhase;
}): boolean {
  if (!input.isOpen) return true;
  if (input.openProductCode !== input.requestedProductCode) return true;
  return input.phase === "unavailable";
}

/** Query used by the customer configuration request. Rejects a non-string product. */
export function compassJourneyConfigQuery(productCode: unknown): string {
  if (typeof productCode !== "string") {
    throw new Error("Journey product code must be a string.");
  }
  const code = productCode.trim();
  if (!code || code === OBJECT_PRODUCT_CODE || code.includes("[object ")) {
    throw new Error("Journey product code is invalid.");
  }
  return `productCode=${encodeURIComponent(code)}`;
}
