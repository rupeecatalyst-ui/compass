/**
 * Isolated Digital Lead Workbench UI refinement capture and measurement.
 * Loopback only. Does not print secrets or customer PII.
 */
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require("../compass/node_modules/playwright");

const BASE = "http://127.0.0.1:3000";
if (!BASE.startsWith("http://127.0.0.1:")) throw new Error("Refusing non-loopback BAT target.");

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
  "digital-lead-workbench-ui-refinement",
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
    ({ accessToken: access, refreshToken: refresh, user: storedUser }) => {
      localStorage.setItem("compass:access-token", access);
      localStorage.setItem("compass:refresh-token", refresh);
      localStorage.setItem("compass:user", JSON.stringify(storedUser));
      document.cookie = `compass-access-token=${access}; path=/; max-age=${7 * 86400}; SameSite=Lax`;
      document.cookie = `compass-refresh-token=${refresh}; path=/; max-age=${7 * 86400}; SameSite=Lax`;
    },
    { accessToken, refreshToken, user },
  );
}

async function waitReady(page) {
  await page.getByRole("heading", { name: "Digital Lead Workbench" }).waitFor({ timeout: 180000 });
  if (page.url().includes("/login")) throw new Error("Workbench redirected to login");
  await page.getByText(/All Digital Leads · \d+/).waitFor({ timeout: 180000 });
  const deadline = Date.now() + 180000;
  while (Date.now() < deadline) {
    const loading = await page.getByText("Loading incoming leads…", { exact: true }).count();
    const empty = await page.getByText("No digital leads match the current filters.").count();
    const rows = await page.locator("section").filter({ has: page.getByText("Incoming Leads", { exact: true }) }).locator("button").count();
    if (!loading && (empty > 0 || rows > 0)) return;
    await page.waitForTimeout(1500);
  }
  throw new Error("Incoming leads did not become ready");
}

async function measure(page) {
  return page.evaluate(() => {
    const panels = [...document.querySelectorAll("section")].filter((el) =>
      /Incoming Leads|Customer Intelligence|Banker Workspace/.test(el.textContent || ""),
    );
    const boxes = panels.map((el) => {
      const rect = el.getBoundingClientRect();
      return { top: rect.top, height: rect.height, bottom: rect.bottom };
    });
    const top = boxes.length ? Math.min(...boxes.map((box) => box.top)) : 0;
    const bottom = boxes.length ? Math.max(...boxes.map((box) => box.bottom)) : 0;
    const operationalHeight = Math.max(0, bottom - top);
    return {
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      operationalTop: Math.round(top),
      operationalHeight: Math.round(operationalHeight),
      operationalShare: Number(((operationalHeight / window.innerHeight) * 100).toFixed(1)),
      chromeShare: Number((((window.innerHeight - operationalHeight) / window.innerHeight) * 100).toFixed(1)),
    };
  });
}

const browser = await chromium.launch({ channel: "chrome", headless: true });
const measurements = [];

try {
  for (const viewport of VIEWPORTS) {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    page.setDefaultTimeout(180000);
    await login(page);
    await page.goto(`${BASE}/digital-workbench`, { waitUntil: "domcontentloaded", timeout: 180000 });
    await waitReady(page);
    const firstLead = page.locator("section").filter({ has: page.getByText("Incoming Leads", { exact: true }) }).locator("button").first();
    if (await firstLead.count()) {
      await firstLead.click();
      await page.getByText("Digital entry point", { exact: true }).waitFor({ timeout: 180000 });
    }
    const shot = join(evidenceDir, `${phase}-${viewport.name}.png`);
    await page.screenshot({ path: shot, fullPage: false });
    const stats = await measure(page);
    measurements.push({ viewport: viewport.name, ...stats, screenshot: shot });
    console.log(`${phase} ${viewport.name} operationalShare=${stats.operationalShare}% height=${stats.operationalHeight}/${stats.viewportHeight}`);

    if (viewport.name === "desktop-1440") {
      await page.getByRole("button", { name: /Saarathi ·/ }).click();
      await waitReady(page);
      const saarathiLead = page.locator("section").filter({ has: page.getByText("Incoming Leads", { exact: true }) }).locator("button").first();
      if (await saarathiLead.count()) {
        await saarathiLead.click();
        await page.getByText("Digital entry point", { exact: true }).waitFor({ timeout: 180000 });
      }
      const conversation = page.getByRole("button", { name: "Conversation" });
      if (await conversation.count()) {
        await conversation.click();
        await page.waitForTimeout(800);
        await page.screenshot({
          path: join(evidenceDir, `${phase}-desktop-1440-conversation.png`),
          fullPage: false,
        });
      }
    }
    await context.close();
  }
  writeFileSync(
    join(evidenceDir, `${phase}-measurements.json`),
    JSON.stringify({ phase, measurements }, null, 2),
  );
} finally {
  await browser.close();
}
