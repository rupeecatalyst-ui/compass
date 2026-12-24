/**
 * Isolated User Home lead-acquisition dashboard capture.
 * Loopback only. Does not print secrets or customer PII.
 */
import { createRequire } from "node:module";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require("../compass/node_modules/playwright");

const BASE = "http://127.0.0.1:3000";
if (!BASE.startsWith("http://127.0.0.1:")) throw new Error("Refusing non-loopback capture target.");

const phase = process.argv[2] === "after" ? "after" : "before";
const identitiesPath =
  process.env.C1_ISOLATED_IDENTITIES ||
  join(process.env.LOCALAPPDATA || "", "c1-journey-cert", "isolated-identities.json");
const identities = JSON.parse(readFileSync(identitiesPath, "utf8"));
const maker = identities.maker;
if (!maker?.email || !maker?.password) throw new Error("Isolated maker identity is missing.");

const evidenceDir = join(
  "C:\\c1-journey-foundation-2026-12-06",
  "docs",
  "lead-acquisition-dashboard",
  "screenshots",
);
mkdirSync(evidenceDir, { recursive: true });

const requested = process.argv[3];
const VIEWPORTS = [
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "desktop-1280", width: 1280, height: 800 },
  { name: "laptop-1366", width: 1366, height: 768 },
  { name: "mobile-390", width: 390, height: 844 },
].filter((viewport) => !requested || viewport.name === requested);

async function login(page) {
  const loginResponse = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: maker.email, password: maker.password }),
  });
  const loginPayload = await loginResponse.json().catch(() => ({}));
  const session = loginPayload?.data ?? {};
  const accessToken = session.accessToken || session.tokens?.accessToken;
  const refreshToken = session.refreshToken || session.tokens?.refreshToken;
  const user = session.user || session.tokens?.user;
  if (loginResponse.status !== 200 || !accessToken || !refreshToken || !user) {
    throw new Error(`Isolated login failed with status ${loginResponse.status}`);
  }
  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page.evaluate(
    ({ accessToken: token, refreshToken: refresh, user: sessionUser }) => {
      localStorage.setItem("compass:access-token", token);
      localStorage.setItem("compass:refresh-token", refresh);
      localStorage.setItem("compass:user", JSON.stringify(sessionUser));
      document.cookie = `compass-access-token=${token}; path=/; max-age=${7 * 86400}; SameSite=Lax`;
      document.cookie = `compass-refresh-token=${refresh}; path=/; max-age=${7 * 86400}; SameSite=Lax`;
    },
    { accessToken, refreshToken, user },
  );
}

async function waitReady(page) {
  await page.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded", timeout: 180000 });
  if (page.url().includes("/login")) throw new Error("Dashboard redirected to login");
  await page.getByRole("heading", { name: /Good (Morning|Afternoon|Evening)/ }).waitFor({ timeout: 180000 });
}

const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  for (const viewport of VIEWPORTS) {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    page.setDefaultTimeout(180000);
    await login(page);
    await waitReady(page);
    if (phase === "after") {
      await page.getByRole("button", { name: /Digital Leads|Offline Leads/i }).first().waitFor({ timeout: 180000 });
      await page.waitForFunction(() => {
        const card = [...document.querySelectorAll("button")].find((el) =>
          /Digital Leads \d+|Offline Leads \d+/i.test(el.getAttribute("aria-label") || ""),
        );
        return Boolean(card);
      });
    } else {
      await page.waitForTimeout(1500);
    }
    const file = join(evidenceDir, `${phase}-${viewport.name}.png`);
    await page.screenshot({ path: file, fullPage: false });
    console.log(`${phase} ${viewport.name} captured`);

    if (phase === "after" && viewport.name === "desktop-1440") {
      const digital = page.getByRole("button", { name: /Digital Leads/i });
      if (await digital.count()) {
        await digital.first().click();
        await page.getByRole("dialog").waitFor({ timeout: 30000 });
        await page.screenshot({
          path: join(evidenceDir, "after-desktop-1440-digital-drawer.png"),
          fullPage: false,
        });
        await page.keyboard.press("Escape");
      }
      await page.keyboard.press("Escape");
      await page.waitForTimeout(300);
      const offline = page.getByRole("button", { name: /Offline Leads/i });
      if (await offline.count()) {
        await offline.first().click();
        await page.getByRole("dialog").waitFor({ timeout: 30000 });
        await page.screenshot({
          path: join(evidenceDir, "after-desktop-1440-offline-drawer.png"),
          fullPage: false,
        });
        await page.keyboard.press("Escape");
      }
      await page.getByRole("button", { name: /^Week$/ }).click();
      await page.waitForFunction(() =>
        [...document.querySelectorAll("button")].some((el) => el.getAttribute("aria-label") === "Digital Leads loading"),
      );
      await page.waitForFunction(() => {
        const digital = [...document.querySelectorAll("button")].find((el) => /Digital Leads/i.test(el.getAttribute("aria-label") || ""));
        return Boolean(digital && /Digital Leads\s+\d+/.test(digital.getAttribute("aria-label") || "") && /This week/i.test(document.body.innerText));
      });
      await page.screenshot({
        path: join(evidenceDir, "after-desktop-1440-week.png"),
        fullPage: false,
      });
      await page.getByRole("button", { name: /^Month$/ }).click();
      await page.waitForFunction(() =>
        [...document.querySelectorAll("button")].some((el) => el.getAttribute("aria-label") === "Digital Leads loading"),
      );
      await page.waitForFunction(() => {
        const digital = [...document.querySelectorAll("button")].find((el) => /Digital Leads/i.test(el.getAttribute("aria-label") || ""));
        return Boolean(digital && /Digital Leads\s+\d+/.test(digital.getAttribute("aria-label") || "") && /This month/i.test(document.body.innerText));
      });
      await page.screenshot({
        path: join(evidenceDir, "after-desktop-1440-month.png"),
        fullPage: false,
      });
      await page.getByRole("button", { name: /^Custom$/ }).click();
      await page.waitForFunction(() =>
        [...document.querySelectorAll("button")].some((el) => el.getAttribute("aria-label") === "Digital Leads loading"),
      );
      await page.waitForFunction(() => {
        const digital = [...document.querySelectorAll("button")].find((el) => /Digital Leads/i.test(el.getAttribute("aria-label") || ""));
        return Boolean(digital && /Digital Leads\s+\d+/.test(digital.getAttribute("aria-label") || ""));
      });
      await page.screenshot({
        path: join(evidenceDir, "after-desktop-1440-custom.png"),
        fullPage: false,
      });
    }

    if (phase === "after" && viewport.name === "mobile-390") {
      const digital = page.getByRole("button", { name: /Digital Leads/i });
      if (await digital.count()) {
        await digital.first().click();
        await page.getByRole("dialog").waitFor({ timeout: 30000 });
        await page.screenshot({
          path: join(evidenceDir, "after-mobile-390-digital-drawer.png"),
          fullPage: false,
        });
      }
    }

    await context.close();
  }
} finally {
  await browser.close();
}
