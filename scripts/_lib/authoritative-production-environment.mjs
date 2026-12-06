/**
 * Gate 0 — authoritative production targets.
 * Hostinger is the only production host for Catalyst One and COMPASS.
 *
 * Empty-value contract:
 * - assertAuthoritativeTarget rejects an empty request URL. It never invents a host.
 * - resolveProductionBase treats an empty configuration as "no override" and selects
 *   the single approved origin for that application. A supplied unapproved value is
 *   rejected and is not replaced.
 * - resolveConfiguredProductionBase keeps an empty configuration empty for scripts
 *   that must stop when the operator did not name a URL.
 *
 * installProductionBoundary wraps this process's fetch. A request must already be
 * inside the approved boundary. The default follow mode stays on the same host.
 * A redirect to any other host is rejected before that request is sent.
 * redirect: "manual" returns the redirect response and does not send the next request.
 */

export const CATALYST_ONE_PRODUCTION_ORIGIN = "https://catalyst-one.rupeecatalyst.com";
export const COMPASS_PRODUCTION_ORIGIN = "https://www.rupeecatalyst.com";

const CATALYST_ONE_HOSTS = new Set(["catalyst-one.rupeecatalyst.com"]);
const COMPASS_HOSTS = new Set(["www.rupeecatalyst.com", "rupeecatalyst.com"]);
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export class ProductionEnvironmentError extends Error {
  constructor(code, hostname) {
    super(code);
    this.name = "ProductionEnvironmentError";
    this.code = code;
    this.hostname = hostname || null;
  }
}

function approvedHosts(application) {
  if (application === "compass") return COMPASS_HOSTS;
  if (application === "catalyst-one") return CATALYST_ONE_HOSTS;
  throw new ProductionEnvironmentError("PRODUCTION_APPLICATION_UNIDENTIFIED");
}

function defaultOrigin(application) {
  if (application === "compass") return COMPASS_PRODUCTION_ORIGIN;
  if (application === "catalyst-one") return CATALYST_ONE_PRODUCTION_ORIGIN;
  throw new ProductionEnvironmentError("PRODUCTION_APPLICATION_UNIDENTIFIED");
}

/**
 * Validate one already-resolved URL. Does not read the network.
 * `allowLocal` accepts only an explicit local development target.
 */
export function assertAuthoritativeTarget(raw, options = {}) {
  const application = options.application;
  const allowLocal = options.allowLocal === true;
  if (raw == null || String(raw).trim() === "") {
    throw new ProductionEnvironmentError("PRODUCTION_TARGET_UNIDENTIFIED");
  }
  let url;
  try {
    url = new URL(String(raw).trim());
  } catch {
    throw new ProductionEnvironmentError("PRODUCTION_TARGET_INVALID");
  }
  if (url.username || url.password) {
    throw new ProductionEnvironmentError("PRODUCTION_TARGET_INVALID");
  }
  const hostname = url.hostname.toLowerCase();
  if (LOCAL_HOSTS.has(hostname)) {
    if (!allowLocal) {
      throw new ProductionEnvironmentError("LOCAL_TARGET_NOT_ACCEPTED", hostname);
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new ProductionEnvironmentError("PRODUCTION_TARGET_INSECURE", hostname);
    }
    return {
      href: url.origin,
      hostname,
      environment: "local",
      hostingPlatform: "local",
      application,
    };
  }
  if (url.protocol !== "https:") {
    throw new ProductionEnvironmentError("PRODUCTION_TARGET_INSECURE", hostname);
  }
  const approved = approvedHosts(application);
  if (!approved.has(hostname)) {
    throw new ProductionEnvironmentError("PRODUCTION_TARGET_REJECTED", hostname);
  }
  return {
    href: url.origin,
    hostname,
    environment: "production",
    hostingPlatform: "Hostinger",
    application,
  };
}

/** Effective value wins. An empty value uses the authoritative origin for that application. */
export function resolveProductionBase(raw, options = {}) {
  const candidate = raw != null && String(raw).trim() !== "" ? raw : defaultOrigin(options.application);
  return assertAuthoritativeTarget(candidate, options).href.replace(/\/$/, "");
}

/** An explicit value must be approved. An empty value stays empty and is not replaced by another host. */
export function resolveConfiguredProductionBase(raw, options = {}) {
  if (raw == null || String(raw).trim() === "") return "";
  return resolveProductionBase(raw, options);
}

function nativeFetch() {
  const current = globalThis.fetch;
  if (current && current.__productionBoundary) return current.__productionBoundary.nativeFetch;
  return current.bind(globalThis);
}

function designatedTarget(href, options) {
  let url;
  try {
    url = new URL(String(href).trim());
  } catch {
    throw new ProductionEnvironmentError("PRODUCTION_TARGET_INVALID");
  }
  const hostname = url.hostname.toLowerCase();
  const extra = Array.isArray(options.additionalHosts) ? options.additionalHosts : [];
  if (!extra.includes(hostname)) return null;
  if (url.protocol !== "https:") {
    throw new ProductionEnvironmentError("PRODUCTION_TARGET_INSECURE", hostname);
  }
  return {
    href: url.origin,
    hostname,
    environment: "designated",
    hostingPlatform: "designated",
    application: options.application,
  };
}

function approveRequest(href, options) {
  try {
    return assertAuthoritativeTarget(href, options);
  } catch (error) {
    const designated = designatedTarget(href, options);
    if (designated) return designated;
    throw error;
  }
}

/**
 * Fetch only after the target is approved.
 * A same-host redirect is followed. Any other host is rejected before the next request.
 */
export async function authoritativeFetch(resource, init = {}, options = {}, hops = 0) {
  const href = typeof resource === "string" ? resource : resource.url;
  const target = approveRequest(href, options);
  if (hops > 8) {
    throw new ProductionEnvironmentError("PRODUCTION_REDIRECT_UNVERIFIED", target.hostname);
  }
  const fetchImpl = options.fetchImpl || nativeFetch();
  const response = await fetchImpl(href, { ...init, redirect: "manual" });
  const mode = init.redirect || "follow";
  if (mode === "manual") return response;
  const status = response.status;
  if (mode === "error" && status >= 300 && status < 400) {
    throw new ProductionEnvironmentError("PRODUCTION_REDIRECT_REJECTED", target.hostname);
  }
  if (status >= 300 && status < 400) {
    const location = typeof response.headers?.get === "function" ? response.headers.get("location") : null;
    if (!location) {
      throw new ProductionEnvironmentError("PRODUCTION_REDIRECT_UNVERIFIED", target.hostname);
    }
    const next = new URL(location, href);
    const redirected = approveRequest(next.href, options);
    if (redirected.hostname !== target.hostname) {
      throw new ProductionEnvironmentError("PRODUCTION_REDIRECT_REJECTED", redirected.hostname);
    }
    return authoritativeFetch(next.href, init, options, hops + 1);
  }
  return response;
}

/**
 * Replace this process's fetch with the shared boundary.
 * Call once, after imports and before certification requests.
 */
export function installProductionBoundary(options = {}) {
  const current = globalThis.fetch;
  if (current && current.__productionBoundary) return current.__productionBoundary;
  const boundNative = current.bind(globalThis);
  const boundary = {
    options,
    nativeFetch: boundNative,
    uninstall() {
      globalThis.fetch = boundNative;
    },
  };
  const guarded = function productionBoundaryFetch(resource, init) {
    return authoritativeFetch(resource, init, { ...boundary.options, fetchImpl: boundNative });
  };
  guarded.__productionBoundary = boundary;
  globalThis.fetch = guarded;
  return boundary;
}

/**
 * Puppeteer uses the browser network stack, not Node fetch.
 * Document navigations outside the boundary are aborted before they are sent.
 * Same-host navigations, including same-origin redirects, continue.
 */
function navigationDecision(url, navigates, boundaryOptions) {
  if (!navigates) return "continue";
  try {
    approveRequest(url, boundaryOptions);
    return "continue";
  } catch {
    return "abort";
  }
}

export async function guardBrowserPage(page, options = {}) {
  const boundaryOptions = options.application ? options : globalThis.fetch?.__productionBoundary?.options || options;
  if (typeof page.route === "function" && typeof page.setRequestInterception !== "function") {
    await page.route("**/*", async (route) => {
      const request = route.request();
      const navigates = request.isNavigationRequest?.() === true || request.resourceType?.() === "document";
      if (navigationDecision(request.url(), navigates, boundaryOptions) === "abort") {
        await route.abort("blockedbyclient");
        return;
      }
      await route.continue();
    });
    return;
  }
  await page.setRequestInterception(true);
  page.on("request", (request) => {
    const navigates = request.isNavigationRequest?.() === true || request.resourceType?.() === "document";
    if (navigationDecision(request.url(), navigates, boundaryOptions) === "abort") {
      request.abort("blockedbyclient");
      return;
    }
    request.continue();
  });
}
