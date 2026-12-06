import assert from "node:assert/strict";
import test from "node:test";
import {
  CATALYST_ONE_PRODUCTION_ORIGIN,
  COMPASS_PRODUCTION_ORIGIN,
  ProductionEnvironmentError,
  assertAuthoritativeTarget,
  authoritativeFetch,
  guardBrowserPage,
  installProductionBoundary,
  resolveConfiguredProductionBase,
  resolveProductionBase,
} from "./authoritative-production-environment.mjs";

const catalyst = { application: "catalyst-one" };
const compass = { application: "compass" };

test("accepts the Hostinger Catalyst One origin", () => {
  const target = assertAuthoritativeTarget(CATALYST_ONE_PRODUCTION_ORIGIN, catalyst);
  assert.equal(target.hostname, "catalyst-one.rupeecatalyst.com");
  assert.equal(target.environment, "production");
  assert.equal(target.hostingPlatform, "Hostinger");
});

test("accepts the COMPASS origin and the approved apex alias", () => {
  const www = assertAuthoritativeTarget(COMPASS_PRODUCTION_ORIGIN, compass);
  const apex = assertAuthoritativeTarget("https://rupeecatalyst.com", compass);
  assert.equal(www.hostname, "www.rupeecatalyst.com");
  assert.equal(apex.hostname, "rupeecatalyst.com");
  assert.equal(apex.hostingPlatform, "Hostinger");
});

test("rejects a Vercel URL before any request", async () => {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    return { status: 200, headers: { get: () => null } };
  };
  await assert.rejects(
    () =>
      authoritativeFetch(
        "https://catalyst-one-two.vercel.app/api/auth/login",
        { method: "POST" },
        { ...catalyst, fetchImpl },
      ),
    (error) => error instanceof ProductionEnvironmentError && error.code === "PRODUCTION_TARGET_REJECTED",
  );
  assert.equal(calls.length, 0);
});

test("rejects an unapproved hostname and a lookalike hostname", () => {
  assert.throws(
    () => assertAuthoritativeTarget("https://example.com", catalyst),
    (error) => error.code === "PRODUCTION_TARGET_REJECTED",
  );
  assert.throws(
    () => assertAuthoritativeTarget("https://catalyst-one.rupeecatalyst.com.evil.example", catalyst),
    (error) => error.code === "PRODUCTION_TARGET_REJECTED",
  );
  assert.throws(
    () => assertAuthoritativeTarget("https://catalyst-one-rupeecatalyst.com", catalyst),
    (error) => error.code === "PRODUCTION_TARGET_REJECTED",
  );
});

test("rejects the wrong application hostname", () => {
  assert.throws(
    () => assertAuthoritativeTarget(COMPASS_PRODUCTION_ORIGIN, catalyst),
    (error) => error.code === "PRODUCTION_TARGET_REJECTED",
  );
  assert.throws(
    () => assertAuthoritativeTarget(CATALYST_ONE_PRODUCTION_ORIGIN, compass),
    (error) => error.code === "PRODUCTION_TARGET_REJECTED",
  );
});

test("empty configuration and an empty request URL follow different contracts", () => {
  assert.equal(resolveProductionBase("", catalyst), CATALYST_ONE_PRODUCTION_ORIGIN);
  assert.equal(resolveProductionBase(undefined, catalyst), CATALYST_ONE_PRODUCTION_ORIGIN);
  assert.equal(resolveConfiguredProductionBase("", catalyst), "");
  assert.throws(
    () => assertAuthoritativeTarget("", catalyst),
    (error) => error.code === "PRODUCTION_TARGET_UNIDENTIFIED",
  );
});

test("an approved Hostinger request succeeds", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), method: init?.method || "GET" });
    return { status: 200, headers: { get: () => null }, json: async () => ({ ok: true }) };
  };
  const response = await authoritativeFetch(
    `${CATALYST_ONE_PRODUCTION_ORIGIN}/api/auth/me`,
    { method: "GET" },
    { ...catalyst, fetchImpl },
  );
  assert.equal(response.status, 200);
  assert.deepEqual(calls, [{ url: `${CATALYST_ONE_PRODUCTION_ORIGIN}/api/auth/me`, method: "GET" }]);
});

test("follows a same-origin redirect and rejects a cross-origin redirect before the next request", async () => {
  const sameHost = [];
  const response = await authoritativeFetch(
    `${CATALYST_ONE_PRODUCTION_ORIGIN}/login`,
    { method: "GET" },
    {
      ...catalyst,
      fetchImpl: async (url) => {
        sameHost.push(String(url));
        if (sameHost.length === 1) {
          return {
            status: 302,
            headers: { get: (name) => (name === "location" ? `${CATALYST_ONE_PRODUCTION_ORIGIN}/dashboard` : null) },
          };
        }
        return { status: 200, headers: { get: () => null } };
      },
    },
  );
  assert.equal(response.status, 200);
  assert.deepEqual(sameHost, [
    `${CATALYST_ONE_PRODUCTION_ORIGIN}/login`,
    `${CATALYST_ONE_PRODUCTION_ORIGIN}/dashboard`,
  ]);

  const credentialCalls = [];
  await assert.rejects(
    () =>
      authoritativeFetch(
        `${CATALYST_ONE_PRODUCTION_ORIGIN}/api/auth/login`,
        { method: "POST", body: JSON.stringify({ email: "person@example.com", password: "secret" }) },
        {
          ...catalyst,
          fetchImpl: async (url, init) => {
            credentialCalls.push({ url: String(url), body: init?.body || null });
            return {
              status: 302,
              headers: { get: (name) => (name === "location" ? "https://catalyst-one-two.vercel.app/api/auth/login" : null) },
            };
          },
        },
      ),
    (error) => error.code === "PRODUCTION_REDIRECT_REJECTED" || error.code === "PRODUCTION_TARGET_REJECTED",
  );
  assert.equal(credentialCalls.length, 1);
  assert.equal(credentialCalls[0].url, `${CATALYST_ONE_PRODUCTION_ORIGIN}/api/auth/login`);
  assert.equal(credentialCalls.some((call) => call.url.includes("vercel.app")), false);
});

test("the process fetch boundary and browser navigation stay inside the approved host", async () => {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return { status: 200, headers: { get: () => null } };
  };
  const boundary = installProductionBoundary(catalyst);
  try {
    await globalThis.fetch(`${CATALYST_ONE_PRODUCTION_ORIGIN}/api/auth/me`);
    await assert.rejects(
      () => globalThis.fetch("https://catalyst-one-two.vercel.app/api/auth/login", { method: "POST", body: "secret" }),
      (error) => error.code === "PRODUCTION_TARGET_REJECTED",
    );
  } finally {
    boundary.uninstall();
    globalThis.fetch = original;
  }
  assert.deepEqual(calls, [`${CATALYST_ONE_PRODUCTION_ORIGIN}/api/auth/me`]);

  const events = [];
  const page = {
    async setRequestInterception() {},
    on(event, handler) {
      this.handler = handler;
    },
  };
  await guardBrowserPage(page, catalyst);
  await page.handler({
    url: () => `${CATALYST_ONE_PRODUCTION_ORIGIN}/login`,
    resourceType: () => "document",
    isNavigationRequest: () => true,
    continue() {
      events.push("continue");
    },
    abort(reason) {
      events.push(`abort:${reason}`);
    },
  });
  await page.handler({
    url: () => "https://catalyst-one-two.vercel.app/login",
    resourceType: () => "document",
    isNavigationRequest: () => true,
    continue() {
      events.push("continue-vercel");
    },
    abort(reason) {
      events.push(`abort:${reason}`);
    },
  });
  await page.handler({
    url: () => "https://cdn.example.com/app.js",
    resourceType: () => "script",
    isNavigationRequest: () => false,
    continue() {
      events.push("continue-script");
    },
    abort() {
      events.push("abort-script");
    },
  });
  assert.deepEqual(events, ["continue", "abort:blockedbyclient", "continue-script"]);

  const playwrightEvents = [];
  const playwrightPage = {
    async route(_pattern, handler) {
      this.handler = handler;
    },
  };
  await guardBrowserPage(playwrightPage, catalyst);
  await playwrightPage.handler({
    request: () => ({
      url: () => "https://catalyst-one-two.vercel.app/login",
      resourceType: () => "document",
      isNavigationRequest: () => true,
    }),
    async abort(reason) {
      playwrightEvents.push(`abort:${reason}`);
    },
    async continue() {
      playwrightEvents.push("continue");
    },
  });
  await playwrightPage.handler({
    request: () => ({
      url: () => "https://cdn.example.com/app.js",
      resourceType: () => "script",
      isNavigationRequest: () => false,
    }),
    async abort() {
      playwrightEvents.push("abort-script");
    },
    async continue() {
      playwrightEvents.push("continue-script");
    },
  });
  assert.deepEqual(playwrightEvents, ["abort:blockedbyclient", "continue-script"]);
});

test("rejects a stale environment variable and does not fall back", () => {
  const stale = "https://catalyst-one-two.vercel.app";
  assert.throws(
    () => resolveProductionBase(stale, catalyst),
    (error) => error.code === "PRODUCTION_TARGET_REJECTED" && error.hostname === "catalyst-one-two.vercel.app",
  );
  assert.equal(resolveProductionBase("", catalyst), CATALYST_ONE_PRODUCTION_ORIGIN);
  assert.equal(resolveProductionBase(undefined, catalyst), CATALYST_ONE_PRODUCTION_ORIGIN);
});

test("does not follow a redirect off the approved host", async () => {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(String(url));
    return {
      status: 302,
      headers: { get: (name) => (name === "location" ? "https://catalyst-one-two.vercel.app/api/auth/login" : null) },
    };
  };
  await assert.rejects(
    () =>
      authoritativeFetch(
        `${CATALYST_ONE_PRODUCTION_ORIGIN}/api/auth/login`,
        { method: "POST" },
        { ...catalyst, fetchImpl },
      ),
    (error) =>
      error.code === "PRODUCTION_TARGET_REJECTED" || error.code === "PRODUCTION_REDIRECT_REJECTED",
  );
  assert.deepEqual(calls, [`${CATALYST_ONE_PRODUCTION_ORIGIN}/api/auth/login`]);
});

test("requires HTTPS for production and fails closed when the target is uncertain", () => {
  assert.throws(
    () => assertAuthoritativeTarget("http://catalyst-one.rupeecatalyst.com", catalyst),
    (error) => error.code === "PRODUCTION_TARGET_INSECURE",
  );
  assert.throws(
    () => assertAuthoritativeTarget("", catalyst),
    (error) => error.code === "PRODUCTION_TARGET_UNIDENTIFIED",
  );
  assert.throws(
    () => assertAuthoritativeTarget("not a url", catalyst),
    (error) => error.code === "PRODUCTION_TARGET_INVALID",
  );
});

test("rejects a stale configured value and leaves an empty configured value empty", () => {
  assert.equal(resolveConfiguredProductionBase("", catalyst), "");
  assert.equal(resolveConfiguredProductionBase("   ", catalyst), "");
  assert.throws(
    () => resolveConfiguredProductionBase("https://catalyst-one-two.vercel.app", catalyst),
    (error) => error.code === "PRODUCTION_TARGET_REJECTED",
  );
});

test("returns a manual redirect without requesting the next location", async () => {
  const calls = [];
  const response = await authoritativeFetch(
    `${CATALYST_ONE_PRODUCTION_ORIGIN}/api/integrations/chatgpt/v1/oauth/authorize`,
    { redirect: "manual" },
    {
      ...catalyst,
      fetchImpl: async (url) => {
        calls.push(String(url));
        return {
          status: 302,
          headers: { get: (name) => (name === "location" ? `${CATALYST_ONE_PRODUCTION_ORIGIN}/consent` : null) },
        };
      },
    },
  );
  assert.equal(response.status, 302);
  assert.deepEqual(calls, [
    `${CATALYST_ONE_PRODUCTION_ORIGIN}/api/integrations/chatgpt/v1/oauth/authorize`,
  ]);
});

test("an explicit local target remains reachable and a stale override does not", async () => {
  const calls = [];
  const response = await authoritativeFetch(
    "http://127.0.0.1:3000/api/auth/login",
    { method: "POST", body: "secret" },
    {
      application: "catalyst-one",
      allowLocal: true,
      fetchImpl: async (url, init) => {
        calls.push({ url: String(url), body: init?.body || null });
        return { status: 200, headers: { get: () => null } };
      },
    },
  );
  assert.equal(response.status, 200);
  assert.deepEqual(calls, [{ url: "http://127.0.0.1:3000/api/auth/login", body: "secret" }]);
  await assert.rejects(
    () =>
      authoritativeFetch(
        "https://catalyst-one-two.vercel.app/api/auth/login",
        { method: "POST", body: "secret" },
        { application: "catalyst-one", allowLocal: true, fetchImpl: async () => { throw new Error("sent"); } },
      ),
    (error) => error.code === "PRODUCTION_TARGET_REJECTED",
  );
});

test("preserves an explicitly designated local development target", () => {
  const target = assertAuthoritativeTarget("http://127.0.0.1:3000", {
    application: "catalyst-one",
    allowLocal: true,
  });
  assert.equal(target.environment, "local");
  assert.equal(target.href, "http://127.0.0.1:3000");
  assert.throws(
    () => assertAuthoritativeTarget("http://127.0.0.1:3000", catalyst),
    (error) => error.code === "LOCAL_TARGET_NOT_ACCEPTED",
  );
});
