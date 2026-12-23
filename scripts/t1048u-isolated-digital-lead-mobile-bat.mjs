/**
 * Enhanced isolated mobile interaction BAT for Digital Lead Workbench.
 * Verifies lead-row visibility, selection, intelligence, and banker actions.
 * Loopback only. Does not print secrets or customer PII.
 */
import { createRequire } from "node:module";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require("../compass/node_modules/playwright");

const BASE = "http://127.0.0.1:3000";
if (!BASE.startsWith("http://127.0.0.1:")) throw new Error("Refusing non-loopback BAT target.");

const identitiesPath =
  process.env.C1_ISOLATED_IDENTITIES ||
  join(process.env.LOCALAPPDATA || "", "c1-journey-cert", "isolated-identities.json");
const identities = JSON.parse(readFileSync(identitiesPath, "utf8"));
const maker = identities.maker;
if (!maker?.email || !maker?.password) throw new Error("Isolated maker identity is missing.");

const evidenceDir = join("C:\\c1-journey-foundation-2026-12-06", "docs", "t1048u-digital-lead-workbench", "screenshots");
mkdirSync(evidenceDir, { recursive: true });

const VIEWPORTS = [
  { name: "mobile-320", width: 320, height: 720 },
  { name: "mobile-360", width: 360, height: 800 },
  { name: "mobile-390", width: 390, height: 844 },
  { name: "mobile-430", width: 430, height: 932 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "desktop-1440", width: 1440, height: 900 },
];

const results = [];
function record(id, ok, note) {
  results.push({ id, ok, note });
  console.log(`${ok ? "PASS" : "FAIL"} ${id} ${note}`);
}

function incomingSection(page) {
  return page.locator("section").filter({ has: page.getByText("Incoming Leads", { exact: true }) });
}

async function loginSession() {
  const response = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: maker.email, password: maker.password }),
  });
  const payload = await response.json().catch(() => ({}));
  const session = payload?.data ?? {};
  return {
    status: response.status,
    accessToken: session.accessToken || session.tokens?.accessToken,
    refreshToken: session.refreshToken || session.tokens?.refreshToken,
    user: session.user || session.tokens?.user,
  };
}

async function visibleInViewport(locator, viewport) {
  const box = await locator.boundingBox();
  if (!box) return false;
  return box.y >= 0 && box.y + Math.min(box.height, 24) <= viewport.height && box.x >= 0 && box.x < viewport.width;
}

const session = await loginSession();
if (session.status !== 200 || !session.accessToken || !session.refreshToken || !session.user) {
  throw new Error(`Isolated login failed with status ${session.status}`);
}

const browser = await chromium.launch({ channel: "chrome", headless: true });
const context = await browser.newContext({
  viewport: { width: VIEWPORTS[0].width, height: VIEWPORTS[0].height },
  reducedMotion: "reduce",
});
const page = await context.newPage();
page.setDefaultTimeout(180000);
try {
  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page.evaluate(
    ({ accessToken, refreshToken, user }) => {
      localStorage.setItem("compass:access-token", accessToken);
      localStorage.setItem("compass:refresh-token", refreshToken);
      localStorage.setItem("compass:user", JSON.stringify(user));
      document.cookie = `compass-access-token=${accessToken}; path=/; max-age=${7 * 86400}; SameSite=Lax`;
      document.cookie = `compass-refresh-token=${refreshToken}; path=/; max-age=${7 * 86400}; SameSite=Lax`;
    },
    session,
  );
  for (const viewport of VIEWPORTS) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    let loaded = false;
    for (let attempt = 0; attempt < 3 && !loaded; attempt += 1) {
      await page.goto(`${BASE}/digital-workbench`, { waitUntil: "domcontentloaded", timeout: 180000 });
      try {
        await page.getByRole("heading", { name: "Digital Lead Workbench" }).waitFor({ timeout: 60000 });
        loaded = true;
      } catch (error) {
        if (attempt === 2) {
          await page.screenshot({ path: join(evidenceDir, `mobile-bat-${viewport.name}-failure.png`), fullPage: false });
          throw new Error(`${viewport.name} workbench heading missing at ${page.url()}: ${error instanceof Error ? error.message : "timeout"}`);
        }
        await page.waitForTimeout(3000);
      }
    }
    await page.getByText(/All Digital Leads · \d+/).waitFor({ timeout: 180000 });
    const incoming = incomingSection(page);
    await incoming.getByText("Incoming Leads", { exact: true }).waitFor({ timeout: 180000 });
    const firstRow = incoming.locator("button").first();
    await firstRow.waitFor({ timeout: 180000 });

    const overflowX = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
    record(`${viewport.name}-NO-H-OVERFLOW`, !overflowX, `scrollWidthOk=${!overflowX}`);

    let rowVisible = await visibleInViewport(firstRow, viewport);
    if (!rowVisible) {
      await firstRow.scrollIntoViewIfNeeded();
      rowVisible = await visibleInViewport(firstRow, viewport);
    }
    record(`${viewport.name}-ROW-VISIBLE`, rowVisible, `visible=${rowVisible}`);
    await page.screenshot({
      path: join(evidenceDir, `mobile-bat-${viewport.name}-list.png`),
      fullPage: false,
    });

    await firstRow.click();
    await page.getByText("Digital entry point", { exact: true }).waitFor({ timeout: 180000 });
    const intelligence = page.getByText("Customer Intelligence", { exact: true });
    await intelligence.scrollIntoViewIfNeeded();
    record(`${viewport.name}-INTEL`, (await intelligence.count()) > 0, "customer intelligence loaded");

    const conversationTab = page.getByRole("button", { name: "Conversation", exact: true });
    await conversationTab.scrollIntoViewIfNeeded();
    await conversationTab.click();
    record(`${viewport.name}-CONVERSATION`, (await conversationTab.count()) > 0, "conversation tab accessible");

    const banker = page.getByText("Banker Workspace", { exact: true });
    await banker.scrollIntoViewIfNeeded();
    const assign = page.getByRole("button", { name: "Assign", exact: true });
    const activity = page.getByRole("button", { name: "Record activity", exact: true });
    await assign.waitFor({ timeout: 180000 });
    record(
      `${viewport.name}-BANKER`,
      (await banker.count()) > 0 && (await assign.count()) > 0 && (await activity.count()) > 0,
      "banker actions accessible",
    );

    const openOpp = page.getByRole("link", { name: "Open Opportunity", exact: true });
    if ((await openOpp.count()) > 0) {
      await openOpp.scrollIntoViewIfNeeded();
      record(`${viewport.name}-OPP-NAV`, true, "Open Opportunity accessible");
    } else {
      const createOpp = page.getByRole("button", { name: "Create Opportunity", exact: true });
      record(`${viewport.name}-OPP-NAV`, (await createOpp.count()) > 0, "opportunity action accessible");
    }

    await page.screenshot({
      path: join(evidenceDir, `mobile-bat-${viewport.name}.png`),
      fullPage: false,
    });
  }
} finally {
  await context.close();
  await browser.close();
}

const failed = results.filter((row) => !row.ok);
console.log(`MOBILE_BAT_SUMMARY pass=${results.length - failed.length} fail=${failed.length}`);
if (failed.length) process.exit(1);
