/**
 * Isolated Digital Lead Workbench UI refinement BAT.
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
const viewer = identities.viewer;
if (!maker?.email || !maker?.password) throw new Error("Isolated maker identity is missing.");

const evidenceDir = join(
  "C:\\c1-journey-foundation-2026-12-06",
  "docs",
  "digital-lead-workbench-ui-refinement",
  "screenshots",
);
mkdirSync(evidenceDir, { recursive: true });

const results = [];
function record(id, ok, note) {
  results.push({ id, ok, note });
  console.log(`${ok ? "PASS" : "FAIL"} ${id} ${note}`);
}

async function login(identity) {
  const response = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: identity.email, password: identity.password }),
  });
  const payload = await response.json().catch(() => ({}));
  const session = payload?.data ?? {};
  return {
    status: response.status,
    token: session.accessToken || session.tokens?.accessToken,
    refresh: session.refreshToken || session.tokens?.refreshToken,
    user: session.user || session.tokens?.user,
  };
}

async function openAs(page, session) {
  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page.evaluate(
    ({ accessToken, refreshToken, user }) => {
      localStorage.setItem("compass:access-token", accessToken);
      localStorage.setItem("compass:refresh-token", refreshToken);
      localStorage.setItem("compass:user", JSON.stringify(user));
      document.cookie = `compass-access-token=${accessToken}; path=/; max-age=${7 * 86400}; SameSite=Lax`;
      document.cookie = `compass-refresh-token=${refreshToken}; path=/; max-age=${7 * 86400}; SameSite=Lax`;
    },
    { accessToken: session.token, refreshToken: session.refresh, user: session.user },
  );
}

const makerSession = await login(maker);
if (makerSession.status !== 200 || !makerSession.token) throw new Error("Isolated maker login failed");

const browser = await chromium.launch({ channel: "chrome", headless: true });
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  reducedMotion: "reduce",
});
const page = await context.newPage();
page.setDefaultTimeout(180000);

try {
  await openAs(page, makerSession);
  await page.goto(`${BASE}/digital-workbench`, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page.getByRole("heading", { name: "Digital Lead Workbench" }).waitFor({ timeout: 180000 });
  await page.getByText(/All Digital Leads · \d+/).waitFor({ timeout: 180000 });

  const filtersHidden = !(await page.getByPlaceholder("Product").isVisible().catch(() => false));
  record("FILTERS-COLLAPSED", filtersHidden, `productHidden=${filtersHidden}`);
  await page.screenshot({ path: join(evidenceDir, "after-desktop-1440-filters-collapsed.png"), fullPage: false });

  await page.getByRole("button", { name: "Show filters" }).click();
  await page.getByPlaceholder("Product").waitFor({ state: "visible", timeout: 30000 });
  await page.getByPlaceholder("Product").fill("Home Loan");
  await page.getByText(/Product: Home Loan/).waitFor({ timeout: 30000 });
  record("FILTER-INDICATOR", true, "active product filter chip visible");
  await page.screenshot({ path: join(evidenceDir, "after-desktop-1440-filters-open.png"), fullPage: false });
  await page.getByRole("button", { name: "Clear filters" }).click();
  const productCleared = (await page.getByPlaceholder("Product").inputValue()) === "";
  record("FILTER-CLEAR", productCleared, `productCleared=${productCleared}`);

  const nameSearch = page.getByPlaceholder("Customer name");
  const mobileSearch = page.getByPlaceholder("Authorised mobile search");
  record(
    "FREQUENT-CONTROLS",
    (await nameSearch.isVisible()) &&
      (await mobileSearch.isVisible()) &&
      (await page.getByText("My Assigned Leads").isVisible()) &&
      (await page.getByText("Unassigned leads").isVisible()),
    "search and assignment controls remain accessible",
  );

  const incoming = page.locator("section").filter({ has: page.getByText("Incoming Leads", { exact: true }) });
  const overflow = await incoming.evaluate((el) => getComputedStyle(el).overflowY);
  record("PANEL-SCROLL", overflow === "auto" || overflow === "scroll", `incomingOverflow=${overflow}`);

  await page.getByRole("button", { name: /Saarathi ·/ }).click();
  await page.getByText(/All Digital Leads · \d+/).waitFor({ timeout: 180000 });
  const rows = incoming.locator("button");
  const rowCount = await rows.count();
  let foundBoth = false;
  for (let i = 0; i < Math.min(rowCount, 12); i += 1) {
    await rows.nth(i).click();
    await page.getByText("Digital entry point", { exact: true }).waitFor({ timeout: 180000 });
    await page.getByRole("button", { name: "Conversation" }).click();
    const log = page.getByRole("log", { name: "Saarathi conversation" });
    if (!(await log.count())) continue;
    const saarathi = await log.getByText("Saarathi", { exact: true }).count();
    const customerAlign = await log.locator(".justify-end").count();
    if (saarathi > 0 && customerAlign > 0) {
      foundBoth = true;
      await page.screenshot({ path: join(evidenceDir, "after-desktop-1440-conversation-both.png"), fullPage: false });
      break;
    }
  }
  record("CONVERSATION-BOTH-SIDES", foundBoth, foundBoth ? "saarathi and customer bubbles present" : "no dual-sided transcript in first Saarathi leads");

  await page.evaluate(() => {
    localStorage.setItem("theme", "light");
    document.documentElement.classList.remove("dark");
    document.documentElement.classList.add("light");
    document.documentElement.style.colorScheme = "light";
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(evidenceDir, "after-desktop-1440-conversation-light.png"), fullPage: false });
  record("LIGHT-THEME", true, "light theme conversation captured");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE}/digital-workbench`, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page.getByRole("heading", { name: "Digital Lead Workbench" }).waitFor({ timeout: 180000 });
  await page.getByRole("button", { name: "Show filters" }).waitFor({ timeout: 30000 });
  const firstRow = page.locator("section").filter({ has: page.getByText("Incoming Leads", { exact: true }) }).locator("button").first();
  await firstRow.click();
  await page.getByText("Digital entry point", { exact: true }).waitFor({ timeout: 180000 });
  record("MOBILE-390", true, "mobile selection and Show filters remain available");
  await page.screenshot({ path: join(evidenceDir, "after-mobile-390-selected.png"), fullPage: false });
} finally {
  await context.close();
}

if (viewer?.email && viewer?.password) {
  const viewerSession = await login(viewer);
  const denied = await fetch(`${BASE}/api/digital-lead-workbench`, {
    headers: { Authorization: `Bearer ${viewerSession.token}` },
  });
  record("RBAC-VIEWER-API", denied.status === 403, `list=${denied.status}`);
} else {
  record("RBAC-VIEWER-API", false, "viewer identity missing");
}

await browser.close();
const failed = results.filter((row) => !row.ok);
console.log(`UI_REFINEMENT_BAT pass=${results.length - failed.length} fail=${failed.length}`);
if (failed.length) process.exit(1);
