/** Master template — launch COMPASS Discovery as a dedicated experience layer. */

export const COMPASS_LAUNCH_DISCOVERY_EVENT = "compass:launch-discovery";

export const DISCOVERY_LAUNCH_QUERY = "discovery=launch";

export function dispatchLaunchDiscovery(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(COMPASS_LAUNCH_DISCOVERY_EVENT));
}

export function discoveryLaunchUrl(pathname: string): string {
  const url = new URL(pathname, "https://compass.local");
  url.searchParams.set("discovery", "launch");
  return `${url.pathname}${url.search}`;
}

/** Keep product identity on the native fallback href. `?discovery=launch` alone drops `product=`. */
export function discoveryLaunchHref(search: string): string {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  params.set("discovery", "launch");
  const query = params.toString();
  return query ? `?${query}` : "?discovery=launch";
}

export function shouldAutoLaunchDiscovery(): boolean {
  if (typeof window === "undefined") return false;
  const hash = window.location.hash.replace("#", "");
  const params = new URLSearchParams(window.location.search);
  return (
    params.get("discovery") === "launch" ||
    hash === "discovery" ||
    hash === "advantage-conversation"
  );
}

export function clearDiscoveryLaunchUrl(): void {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  url.searchParams.delete("discovery");
  url.hash = "";
  const next = url.search ? `${url.pathname}${url.search}` : url.pathname;
  window.history.replaceState(null, "", next);
}
