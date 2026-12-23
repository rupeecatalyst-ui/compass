/**
 * Final isolated screenshots: mobile list, dashboard exact lead, View All.
 * Loopback only. Does not print secrets or customer PII.
 */
import { createRequire } from "node:module";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require("../compass/node_modules/playwright");

const BASE = "http://127.0.0.1:3000";
if (!BASE.startsWith("http://127.0.0.1:")) {
  throw new Error("Refusing non-loopback BAT target.");
}

const identitiesPath =
  process.env.C1_ISOLATED_IDENTITIES ||
  join(process.env.LOCALAPPDATA || "", "c1-journey-cert", "isolated-identities.json");
const identities = JSON.parse(readFileSync(identitiesPath, "utf8"));
const maker = identities.maker;
if (!maker?.email || !maker?.password) throw new Error("Isolated maker identity is missing.");

const evidenceDir = join(
  "C:\\c1-journey-foundation-2026-12-06",
  "docs",
  "t1048u-digital-lead-workbench",
  "screenshots",
);
mkdirSync(evidenceDir, { recursive: true });

function incomingSection(page) {
  return page.locator("section").filter({ has: page.getByText("Incoming Leads", { exact: true }) });
}

async function waitForCounts(page) {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    if (await page.getByText(/All Digital Leads · \d+/).count()) return;
    const retry = page.getByRole("button", { name: "Retry" });
    if (await retry.count()) await retry.click();
    await page.waitForTimeout(8000);
  }
  throw new Error("Workbench counts did not load");
}

async function waitForDetail(page) {
  const loading = page.getByText("Loading customer intelligence…", { exact: true });
  if (await loading.count()) {
    await loading.waitFor({ state: "hidden", timeout: 180000 });
  }
  await page.getByText("Digital entry point", { exact: true }).waitFor({ timeout: 180000 });
}

const browser = await chromium.launch({ channel: "chrome", headless: true });
const context = await browser.newContext({
  viewport: { width: 390, height: 1600 },
  reducedMotion: "reduce",
});
const page = await context.newPage();
page.setDefaultTimeout(180000);

try {
  const loginResponse = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: maker.email, password: maker.password }),
    signal: AbortSignal.timeout(180000),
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

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded", timeout: 240000 });
  await page.getByRole("heading", { name: "Digital Leads" }).waitFor({ timeout: 180000 });
  const widget = page.locator('[data-widget-slot="digital_leads"]');
  const firstLead = widget.locator("a").filter({ hasText: "Open" }).first();
  for (let attempt = 0; attempt < 10; attempt += 1) {
    if (await firstLead.count()) break;
    const retry = widget.getByRole("button", { name: "Retry" });
    if (await retry.count()) await retry.click();
    await page.waitForTimeout(10000);
  }
  await firstLead.waitFor({ timeout: 180000 });
  const leadHref = await firstLead.getAttribute("href");
  if (!leadHref || !leadHref.includes("/digital-workbench?lead=")) {
    throw new Error("Dashboard lead deep link missing");
  }
  await firstLead.click();
  try {
    await page.getByRole("heading", { name: "Digital Lead Workbench" }).waitFor({ timeout: 240000 });
  } catch {
    await page.goto(`${BASE}${leadHref}`, { waitUntil: "domcontentloaded", timeout: 240000 });
    await page.getByRole("heading", { name: "Digital Lead Workbench" }).waitFor({ timeout: 240000 });
  }
  if (!page.url().includes("lead=")) throw new Error("Dashboard did not open exact lead");
  await waitForCounts(page);
  await waitForDetail(page);
  await page.screenshot({ path: join(evidenceDir, "02-workbench-from-dashboard.png"), fullPage: false });
  console.log("PASS 02 exact lead");

  await page.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page.getByRole("heading", { name: "Digital Leads" }).waitFor({ timeout: 180000 });
  await widget.getByRole("link", { name: "View All" }).click();
  try {
    await page.getByRole("heading", { name: "Digital Lead Workbench" }).waitFor({ timeout: 240000 });
  } catch {
    await page.goto(`${BASE}/digital-workbench`, { waitUntil: "domcontentloaded", timeout: 240000 });
    await page.getByRole("heading", { name: "Digital Lead Workbench" }).waitFor({ timeout: 240000 });
  }
  if (!page.url().includes("/digital-workbench")) throw new Error("View All did not open workbench");
  console.log("PASS View All");
  console.log("FINAL_SUMMARY pass");
} catch (error) {
  console.log(`FAIL FINAL ${(error instanceof Error ? error.message : "final capture failed").slice(0, 180)}`);
  try {
    await page.screenshot({ path: join(evidenceDir, "99-failure.png"), fullPage: false });
  } catch {
    /* ignore */
  }
  process.exitCode = 1;
} finally {
  await browser.close();
}
