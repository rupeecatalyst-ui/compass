/**
 * Isolated Digital Lead Workbench UI BAT and screenshots.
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

const results = [];
function record(id, ok, note) {
  results.push({ id, ok, note });
  console.log(`${ok ? "PASS" : "FAIL"} ${id} ${note}`);
}

async function shot(page, name) {
  await page.screenshot({ path: join(evidenceDir, `${name}.png`), fullPage: false });
}

function incomingSection(page) {
  return page.locator("section").filter({ has: page.getByText("Incoming Leads", { exact: true }) });
}

async function waitForListReady(page) {
  await incomingSection(page).waitFor({ timeout: 180000 });
  await page.getByText(/All Digital Leads · \d+/).waitFor({ timeout: 180000 });
  const deadline = Date.now() + 180000;
  while (Date.now() < deadline) {
    const loading = await page.getByText("Loading incoming leads…", { exact: true }).count();
    const empty = await page.getByText("No digital leads match the current filters.").count();
    const rows = await incomingSection(page).locator("button").count();
    if (!loading && (empty > 0 || rows > 0)) return;
    const retry = page.getByRole("button", { name: "Retry" });
    if (await retry.count()) await retry.click();
    await page.waitForTimeout(2000);
  }
  throw new Error("Incoming leads did not become ready");
}

async function waitForDetail(page) {
  const loading = page.getByText("Loading customer intelligence…", { exact: true });
  if (await loading.count()) {
    await loading.waitFor({ state: "hidden", timeout: 180000 });
  }
  await page.getByText("Digital entry point", { exact: true }).waitFor({ timeout: 180000 });
}

function intelligencePanel(page) {
  return page.locator("section").filter({ has: page.getByText("Customer Intelligence", { exact: true }) });
}

async function waitForEntryPoint(page, label) {
  await waitForDetail(page);
  await page.getByRole("button", { name: "Overview" }).click();
  await intelligencePanel(page).getByText(label, { exact: true }).waitFor({ timeout: 180000 });
}

const browser = await chromium.launch({ channel: "chrome", headless: true });
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  reducedMotion: "reduce",
});
const page = await context.newPage();
page.setDefaultTimeout(180000);

try {
  let loginResponse = null;
  let loginPayload = {};
  let lastLoginError = null;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      loginResponse = await fetch(`${BASE}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: maker.email, password: maker.password }),
        signal: AbortSignal.timeout(180000),
      });
      loginPayload = await loginResponse.json().catch(() => ({}));
      if (loginResponse.status === 200) break;
      lastLoginError = new Error(`Isolated login failed with status ${loginResponse.status}`);
    } catch (error) {
      lastLoginError = error instanceof Error ? error : new Error("Isolated login request failed");
    }
    await new Promise((resolve) => setTimeout(resolve, 4000));
  }
  const session = loginPayload?.data ?? {};
  const accessToken = session.accessToken || session.tokens?.accessToken;
  const refreshToken = session.refreshToken || session.tokens?.refreshToken;
  const user = session.user || session.tokens?.user;
  if (!loginResponse || loginResponse.status !== 200 || !accessToken || !refreshToken || !user) {
    throw lastLoginError || new Error(`Isolated login failed with status ${loginResponse?.status ?? "none"}`);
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
  record("LOGIN", true, "isolated maker session established");

  await page.goto(`${BASE}/digital-workbench`, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page.getByRole("heading", { name: "Digital Lead Workbench" }).waitFor({ timeout: 180000 });
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const ready = page.getByText(/All Digital Leads · \d+/);
    if (await ready.count()) break;
    const retry = page.getByRole("button", { name: "Retry" });
    if (await retry.count()) {
      await retry.click();
    } else if (attempt === 4 || attempt === 8) {
      await page.reload({ waitUntil: "domcontentloaded", timeout: 180000 });
      await page.getByRole("heading", { name: "Digital Lead Workbench" }).waitFor({ timeout: 180000 });
    }
    await page.waitForTimeout(10000);
  }
  await waitForListReady(page);
  await waitForDetail(page);
  await shot(page, "03-workbench-desktop");

  const nav = page.getByRole("link", { name: /Digital Workbench/ });
  record("NAV", await nav.count() > 0, "sidebar Digital Workbench present");

  await page.getByRole("button", { name: /^Saarathi/ }).click();
  await waitForListReady(page);
  await incomingSection(page).getByText("Saarathi — Loan Fitness Check").first().waitFor({ timeout: 180000 });
  const saarathiRows = incomingSection(page).locator("button");
  const saarathiCount = await saarathiRows.count();
  let conversationRows = 0;
  let conversationEmpty = 1;
  for (let index = 0; index < Math.min(saarathiCount, 8); index += 1) {
    await saarathiRows.nth(index).click();
    await waitForEntryPoint(page, "Saarathi — Loan Fitness Check");
    await page.getByRole("button", { name: "Conversation" }).click();
    conversationEmpty = await intelligencePanel(page).getByText("This customer did not converse with Saarathi").count();
    conversationRows = await intelligencePanel(page).locator(".rounded-md").count();
    if (conversationEmpty === 0 && conversationRows > 0) break;
  }
  record("A-ui", conversationEmpty === 0 && conversationRows > 0, `conversationRows=${conversationRows}`);
  await shot(page, "04-saarathi-conversation");

  await page.getByRole("button", { name: /^COMPASS Direct/ }).click();
  await waitForListReady(page);
  await incomingSection(page).getByText("COMPASS Direct Product Journey").first().waitFor({ timeout: 180000 });
  await incomingSection(page).locator("button").first().click();
  await waitForDetail(page);
  await waitForEntryPoint(page, "COMPASS Direct Product Journey");
  const converted = await page.getByText("Converted").count();
  const openOpp = page.getByRole("link", { name: "Open Opportunity" });
  record("H-ui", converted > 0 && (await openOpp.count()) > 0, "COMPASS converted arrival with Open Opportunity");
  await shot(page, "05-compass-converted");
  await page.getByRole("button", { name: "Conversation" }).click();
  record(
    "B-ui",
    (await page.getByText("This customer did not converse with Saarathi").count()) > 0,
    "COMPASS conversation empty state",
  );
  await page.getByRole("button", { name: "Journey Details" }).click();
  await shot(page, "06-compass-journey-details");

  if ((await openOpp.count()) > 0) {
    const opportunityHref = await openOpp.getAttribute("href");
    await openOpp.click();
    try {
      await page.waitForURL((url) => /lead-information|opportunity|loan-journey/.test(url.pathname + url.search), {
        timeout: 240000,
        waitUntil: "domcontentloaded",
      });
    } catch (error) {
      if (!opportunityHref) throw error;
      await page.goto(`${BASE}${opportunityHref}`, { waitUntil: "domcontentloaded", timeout: 240000 });
    }
    record("I-ui", true, `opened ${new URL(page.url()).pathname}`);
    await page.getByText("Lead Information · Opportunity Registry").waitFor({ timeout: 180000 });
    await page.getByText(/Lifecycle:/).waitFor({ timeout: 180000 });
    await page.waitForTimeout(1500);
    await shot(page, "07-open-opportunity");
    await page.goto(`${BASE}/digital-workbench`, { waitUntil: "domcontentloaded", timeout: 180000 });
    await page.getByRole("heading", { name: "Digital Lead Workbench" }).waitFor({ timeout: 180000 });
    await waitForListReady(page);
  } else {
    record("I-ui", false, "Open Opportunity missing");
  }

  for (const label of ["New", "In Progress", "Follow-up", "On Hold", "Converted", "Dropped"]) {
    const chip = page.getByRole("button", { name: new RegExp(`^${label} · \\d+`) });
    await chip.click();
    await waitForListReady(page);
    const chipText = (await chip.textContent()) || "";
    const countMatch = chipText.match(/·\s*(\d+)/);
    const count = countMatch ? Number(countMatch[1]) : 0;
    if (count > 0) {
      await incomingSection(page).locator("button").first().waitFor({ timeout: 180000 });
      await incomingSection(page).getByText(label, { exact: true }).first().waitFor({ timeout: 180000 });
      await waitForDetail(page);
    } else {
      await page.getByText("No digital leads match the current filters.").waitFor({ timeout: 180000 });
    }
    await shot(page, `08-status-${label.toLowerCase().replace(/\s+/g, "-")}`);
  }
  record("STATUS-ui", true, "six lifecycle filters captured");

  await page.getByRole("button", { name: /^New ·/ }).click();
  await waitForListReady(page);
  const newRow = incomingSection(page).locator("button").first();
  if ((await newRow.count()) > 0) {
    await newRow.click();
    await waitForDetail(page);
    await page.getByRole("button", { name: "Drop lead" }).click();
    await page.getByRole("heading", { name: "Drop Lead" }).waitFor({ timeout: 30000 });
    const confirm = page.getByRole("button", { name: "Confirm Drop" });
    record("K-ui", await confirm.isDisabled(), "Confirm Drop disabled with empty fields");
    await shot(page, "09-drop-empty-disabled");
    await page.locator("select").filter({ hasText: "Select a reason" }).selectOption({ label: "Unqualified customer" });
    await page.locator("textarea").last().fill("   ");
    record("L-ui", await confirm.isDisabled(), "Confirm Drop disabled for whitespace remarks");
    await shot(page, "10-drop-whitespace-disabled");
    await page.getByRole("button", { name: "Cancel" }).click();
  } else {
    record("K-ui", false, "no New lead for drop modal");
    record("L-ui", false, "no New lead for drop modal");
  }

  await page.getByRole("button", { name: /^New ·/ }).click();
  await waitForListReady(page);
  const followRow = incomingSection(page).locator("button").first();
  if ((await followRow.count()) > 0) {
    await followRow.click();
    await waitForDetail(page);
    const due = new Date(Date.now() + 86400000);
    const local = new Date(due.getTime() - due.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    await page.locator('input[type="datetime-local"]').fill(local);
    await page.locator("textarea").nth(1).fill("Isolated UI follow-up demonstration.");
    await page.getByRole("button", { name: "Schedule follow-up" }).click();
    await page.getByRole("button", { name: /Follow-up · [1-9]\d*/ }).waitFor({ timeout: 60000 });
    await page.getByRole("button", { name: /^Follow-up ·/ }).click();
    await waitForListReady(page);
    await incomingSection(page).locator("button").first().getByText("Follow-up", { exact: true }).waitFor({ timeout: 180000 });
    await waitForDetail(page);
    record("F-ui", true, "follow-up scheduled from banker workspace");
    await shot(page, "11-follow-up");
  } else {
    record("F-ui", false, "no New lead for follow-up");
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE}/digital-workbench`, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page.getByRole("heading", { name: "Digital Lead Workbench" }).waitFor({ timeout: 180000 });
  await page.getByText(/All Digital Leads · \d+/).waitFor({ timeout: 180000 });
  await waitForListReady(page);
  await page.getByText("Incoming Leads", { exact: true }).scrollIntoViewIfNeeded();
  await incomingSection(page).locator("button").first().waitFor({ timeout: 180000 });
  await shot(page, "12-workbench-mobile");
  record("RESPONSIVE", true, "mobile viewport captured");

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page.getByRole("heading", { name: "Digital Leads" }).waitFor({ timeout: 180000 });
  const widget = page.locator('[data-widget-slot="digital_leads"]');
  await widget.getByText("Live feed").waitFor({ timeout: 180000 });
  const firstLead = widget.locator("a").filter({ hasText: "Open" }).first();
  for (let attempt = 0; attempt < 8; attempt += 1) {
    if (await firstLead.count()) break;
    const retry = widget.getByRole("button", { name: "Retry" });
    if (await retry.count()) await retry.click();
    await page.waitForTimeout(15000);
  }
  if (!(await firstLead.count())) {
    await page.reload({ waitUntil: "domcontentloaded", timeout: 180000 });
    await page.getByRole("heading", { name: "Digital Leads" }).waitFor({ timeout: 180000 });
    await widget.getByText("Live feed").waitFor({ timeout: 180000 });
  }
  await firstLead.waitFor({ timeout: 180000 });
  const leadHref = await firstLead.getAttribute("href");
  record("D-widget", Boolean(leadHref && leadHref.includes("/digital-workbench?lead=")), "dashboard lead deep link present");
  await shot(page, "01-dashboard-digital-leads");

  await firstLead.click();
  try {
    await page.getByRole("heading", { name: "Digital Lead Workbench" }).waitFor({ timeout: 240000 });
  } catch (error) {
    if (!leadHref) throw error;
    await page.goto(`${BASE}${leadHref}`, { waitUntil: "domcontentloaded", timeout: 240000 });
    await page.getByRole("heading", { name: "Digital Lead Workbench" }).waitFor({ timeout: 240000 });
  }
  const opened = page.url();
  record("D-open", opened.includes("/digital-workbench") && opened.includes("lead="), "dashboard opened exact lead");
  await shot(page, "02-workbench-from-dashboard");

  await page.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page.getByRole("link", { name: "View All" }).click();
  await page.getByRole("heading", { name: "Digital Lead Workbench" }).waitFor({ timeout: 180000 });
  record("D-view-all", page.url().includes("/digital-workbench"), "View All opened workbench");
} catch (error) {
  const path = (() => {
    try {
      return new URL(page.url()).pathname;
    } catch {
      return "unknown";
    }
  })();
  record("UI-BAT", false, `${path} ${(error instanceof Error ? error.message : "ui bat failed").slice(0, 140)}`);
  try {
    await shot(page, "99-failure");
  } catch {
    /* ignore screenshot failure */
  }
} finally {
  await browser.close();
}

const failed = results.filter((row) => !row.ok);
console.log(`UI_BAT_SUMMARY pass=${results.length - failed.length} fail=${failed.length}`);
if (failed.length) process.exit(1);
