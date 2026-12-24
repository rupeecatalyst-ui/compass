/**
 * Isolated User Home lead-acquisition dashboard BAT.
 * Loopback only. Does not print secrets or customer PII.
 */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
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
const manager = identities.manager;
const banker = identities.banker;
if (!maker?.email || !maker?.password) throw new Error("Isolated maker identity is missing.");

const results = [];
function record(id, ok, note) {
  results.push({ id, ok, note });
  console.log(`${ok ? "PASS" : "FAIL"} ${id} ${note}`);
}

function localDay(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function ids(items) {
  return new Set((items ?? []).map((row) => row.id));
}

function offlineIds(payload) {
  return ids(payload?.offline?.items);
}

function digitalOppIds(payload) {
  return new Set(
    (payload?.digital?.items ?? [])
      .map((row) => (String(row.id).startsWith("opp:") ? String(row.id).slice(4) : null))
      .filter(Boolean),
  );
}

function drawerMatches(payload, kind) {
  const bucket = kind === "digital" ? payload?.digital : payload?.offline;
  if (!bucket) return false;
  return bucket.count === bucket.items.length;
}

function inRange(items, from, to) {
  return (items ?? []).every((row) => {
    const day = localDay(row.acquiredAt);
    return day >= from && day <= to;
  });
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

async function apiGet(token, path) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  const response = await fetch(`${BASE}${path}`, { headers });
  const payload = await response.json().catch(() => ({}));
  return { status: response.status, payload };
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

async function waitKpis(page, { digital = true } = {}) {
  await page.locator('[data-widget-slot="lead_acquisition_kpis"]').waitFor({ timeout: 180000 });
  await page.getByRole("heading", { name: /Good (Morning|Afternoon|Evening)/ }).waitFor();
  await page.getByRole("button", { name: /Offline Leads/i }).waitFor();
  await page.waitForFunction((needDigital) => {
    const offline = [...document.querySelectorAll("button")].find((el) =>
      /Offline Leads/i.test(el.getAttribute("aria-label") || ""),
    );
    const digitalCard = [...document.querySelectorAll("button")].find((el) =>
      /Digital Leads/i.test(el.getAttribute("aria-label") || ""),
    );
    const offlineReady = Boolean(offline && /Offline Leads\s+\d+/.test(offline.getAttribute("aria-label") || ""));
    const digitalReady = !needDigital || Boolean(digitalCard && /Digital Leads\s+\d+/.test(digitalCard.getAttribute("aria-label") || ""));
    return offlineReady && digitalReady;
  }, digital);
}

async function cardCount(page, kind) {
  const label = await page.getByRole("button", { name: new RegExp(`${kind} Leads`, "i") }).getAttribute("aria-label");
  const match = String(label || "").match(/(\d+)\s*$/);
  return match ? Number(match[1]) : -1;
}

const unauth = await apiGet(null, "/api/lead-acquisition-dashboard?preset=date");
record("unauth-denied", unauth.status === 401, `status=${unauth.status}`);

const makerSession = await login(maker);
if (makerSession.status !== 200 || !makerSession.token) throw new Error("Isolated maker login failed");

const today = await apiGet(makerSession.token, "/api/lead-acquisition-dashboard?preset=date");
const todayData = today.payload?.data;
record(
  "api-today",
  today.status === 200 && todayData?.range?.preset === "date" && todayData?.digital && todayData?.offline,
  `status=${today.status} digital=${todayData?.digital?.count ?? "n/a"} offline=${todayData?.offline?.count ?? "n/a"}`,
);
record("count-matches-digital-drawer", drawerMatches(todayData, "digital"), `count=${todayData?.digital?.count} items=${todayData?.digital?.items?.length}`);
record("count-matches-offline-drawer", drawerMatches(todayData, "offline"), `count=${todayData?.offline?.count} items=${todayData?.offline?.items?.length}`);
record("offline-nonzero", (todayData?.offline?.count ?? 0) > 0, `offline=${todayData?.offline?.count}`);

const todayOffline = offlineIds(todayData);
const todayDigitalOpps = digitalOppIds(todayData);
record("fixture-walkin-today", todayOffline.has("lad-fix-walkin-today"), "walk-in today present");
record("fixture-referral-today", todayOffline.has("lad-fix-referral-today"), "referral today present");
record("fixture-captured-today", todayOffline.has("lad-fix-walkin-captured"), "captured walk-in today present");
record("fixture-week-excluded-today", !todayOffline.has("lad-fix-empref-week"), "week fixture absent from Date today");
record("fixture-month-excluded-today", !todayOffline.has("lad-fix-walkin-month"), "month fixture absent from Date today");
record("fixture-prev-excluded-today", !todayOffline.has("lad-fix-referral-prev"), "previous-month fixture absent from Date today");
record("unknown-excluded", !todayOffline.has("lad-fix-unknown-today") && !todayDigitalOpps.has("lad-fix-unknown-today"), "unknown source excluded from both cards");
record("unattributed-excluded", !todayOffline.has("lad-fix-unattrib-today") && !todayDigitalOpps.has("lad-fix-unattrib-today"), "unattributed source excluded from both cards");
record("foreign-org-excluded", !todayOffline.has("lad-fix-foreign-offline"), "foreign organisation fixture excluded");
record(
  "converted-digital-once",
  todayDigitalOpps.has("lad-fix-digital-converted") && !todayOffline.has("lad-fix-digital-converted"),
  "converted digital appears only on Digital card",
);
const overlap = [...todayDigitalOpps].filter((id) => todayOffline.has(id));
record("no-double-count", overlap.length === 0, `overlap=${overlap.length}`);

const digitalSources = (todayData?.digital?.items ?? []).every((row) => row.acquisition === "digital");
const offlineSources = (todayData?.offline?.items ?? []).every((row) => row.acquisition === "offline");
record("classification-digital", digitalSources, "digital drawer rows classified digital");
record("classification-offline", offlineSources, "offline drawer rows classified offline");
record(
  "offline-positive-sources",
  (todayData?.offline?.items ?? []).every((row) => !/Not Specified/i.test(row.acquisitionSource || "")),
  "offline rows carry attributed sources",
);
record("today-range-acquired", inRange(todayData?.offline?.items, todayData?.range?.from, todayData?.range?.to), "offline acquired dates fall on selected day");
const walkin = (todayData?.offline?.items ?? []).find((row) => row.id === "lad-fix-walkin-today");
const referral = (todayData?.offline?.items ?? []).find((row) => row.id === "lad-fix-referral-today");
record("original-date-walkin", localDay(walkin?.acquiredAt) === "2026-12-24", `acquired=${localDay(walkin?.acquiredAt)}`);
record("original-date-referral", localDay(referral?.acquiredAt) === "2026-12-24", `acquired=${localDay(referral?.acquiredAt)}`);
record("referral-source-label", /referral/i.test(referral?.acquisitionSource || ""), "referral source labelled");

const dateWeekDay = await apiGet(makerSession.token, "/api/lead-acquisition-dashboard?preset=date&date=2026-12-22");
const dateWeekData = dateWeekDay.payload?.data;
record(
  "api-date-selected",
  dateWeekDay.status === 200 && dateWeekData?.range?.from === "2026-12-22" && dateWeekData?.range?.to === "2026-12-22",
  `from=${dateWeekData?.range?.from} to=${dateWeekData?.range?.to}`,
);
record("date-selected-reconcile", drawerMatches(dateWeekData, "digital") && drawerMatches(dateWeekData, "offline"), "selected Date drawers match counts");
record("date-selected-week-fixture", offlineIds(dateWeekData).has("lad-fix-empref-week"), "22 Dec includes employee referral");
record("date-selected-excludes-today", !offlineIds(dateWeekData).has("lad-fix-walkin-today"), "22 Dec excludes today walk-in");
record("date-selected-original", localDay((dateWeekData?.offline?.items ?? []).find((row) => row.id === "lad-fix-empref-week")?.acquiredAt) === "2026-12-22", "week fixture keeps original acquisition date");

const week = await apiGet(makerSession.token, "/api/lead-acquisition-dashboard?preset=week");
const weekData = week.payload?.data;
record("api-week", week.status === 200 && weekData?.range?.preset === "week", `status=${week.status} from=${weekData?.range?.from} to=${weekData?.range?.to}`);
record("week-reconcile", drawerMatches(weekData, "digital") && drawerMatches(weekData, "offline"), "week drawers match counts");
record("week-includes-today-and-22", offlineIds(weekData).has("lad-fix-walkin-today") && offlineIds(weekData).has("lad-fix-empref-week"), "week includes distinct week fixtures");
record("week-excludes-10-dec", !offlineIds(weekData).has("lad-fix-walkin-month"), "week excludes 10 Dec fixture");
record("week-range-acquired", inRange(weekData?.offline?.items, weekData?.range?.from, weekData?.range?.to) && inRange(weekData?.digital?.items, weekData?.range?.from, weekData?.range?.to), "week acquired dates in range");

const month = await apiGet(makerSession.token, "/api/lead-acquisition-dashboard?preset=month");
const monthData = month.payload?.data;
record("api-month", month.status === 200 && monthData?.range?.preset === "month", `status=${month.status} from=${monthData?.range?.from} to=${monthData?.range?.to}`);
record("month-reconcile", drawerMatches(monthData, "digital") && drawerMatches(monthData, "offline"), "month drawers match counts");
record("month-includes-10-dec", offlineIds(monthData).has("lad-fix-walkin-month"), "month includes 10 Dec fixture");
record("month-excludes-prev", !offlineIds(monthData).has("lad-fix-referral-prev"), "month excludes previous-month fixture");
record("month-original", localDay((monthData?.offline?.items ?? []).find((row) => row.id === "lad-fix-walkin-month")?.acquiredAt) === "2026-12-10", "month fixture keeps original acquisition date");

const custom = await apiGet(makerSession.token, "/api/lead-acquisition-dashboard?preset=custom&from=2026-11-15&to=2026-11-15");
const customData = custom.payload?.data;
record("api-custom", custom.status === 200 && customData?.range?.from === "2026-11-15" && customData?.range?.to === "2026-11-15", `from=${customData?.range?.from} to=${customData?.range?.to}`);
record("custom-reconcile", drawerMatches(customData, "digital") && drawerMatches(customData, "offline"), "custom drawers match counts");
record("custom-includes-prev-referral", offlineIds(customData).has("lad-fix-referral-prev"), "custom includes previous-month referral");
record("custom-excludes-today", !offlineIds(customData).has("lad-fix-walkin-today"), "custom previous-month excludes today");
record("custom-original", localDay((customData?.offline?.items ?? []).find((row) => row.id === "lad-fix-referral-prev")?.acquiredAt) === "2026-11-15", "custom fixture keeps original acquisition date");

const workbench = await apiGet(makerSession.token, "/api/digital-lead-workbench");
record("workbench-preserved", workbench.status === 200 && Array.isArray(workbench.payload?.data?.items), `status=${workbench.status}`);

if (viewer?.email && viewer?.password) {
  const viewerSession = await login(viewer);
  const viewerDash = await apiGet(viewerSession.token, "/api/lead-acquisition-dashboard?preset=date");
  record(
    "viewer-digital-hidden",
    viewerDash.status === 200 && viewerDash.payload?.data?.digital == null && viewerDash.payload?.data?.permissions?.digital === false,
    `status=${viewerDash.status} digital=${viewerDash.payload?.data?.digital == null ? "hidden" : "visible"}`,
  );
  record("viewer-offline-visible", viewerDash.payload?.data?.permissions?.offline === true && viewerDash.payload?.data?.offline, "viewer retains offline card");
  const viewerWorkbench = await apiGet(viewerSession.token, "/api/digital-lead-workbench");
  record("viewer-workbench-forbidden", viewerWorkbench.status === 403, `status=${viewerWorkbench.status}`);
}

if (manager?.email && manager?.password) {
  const managerSession = await login(manager);
  const managerDash = await apiGet(managerSession.token, "/api/lead-acquisition-dashboard?preset=date");
  record(
    "manager-digital-visible",
    managerDash.status === 200 && managerDash.payload?.data?.permissions?.digital === true && managerDash.payload?.data?.digital,
    `status=${managerDash.status}`,
  );
}

if (banker?.email && banker?.password) {
  const bankerSession = await login(banker);
  const bankerDash = await apiGet(bankerSession.token, "/api/lead-acquisition-dashboard?preset=date");
  const bankerRole = bankerSession.user?.role;
  const bankerCanDigital = ["SUPER_ADMIN", "ADMIN", "MANAGER", "ANALYST"].includes(bankerRole);
  record(
    "banker-digital-permission",
    bankerDash.status === 200 && Boolean(bankerDash.payload?.data?.digital) === bankerCanDigital,
    `role=${bankerRole} digital=${bankerDash.payload?.data?.digital ? "visible" : "hidden"}`,
  );
  const orgWide = bankerRole === "SUPER_ADMIN" || bankerRole === "ADMIN";
  if (!orgWide) {
    record(
      "banker-assignment-isolation",
      !offlineIds(bankerDash.payload?.data).has("lad-fix-walkin-today"),
      "non-admin banker does not see maker-owned offline fixture",
    );
  }
}

const dialogueHref = (todayData?.offline?.items ?? []).find((row) => row.id === "lad-fix-walkin-today")?.openHref || "";
const capturedHref = (todayData?.offline?.items ?? []).find((row) => row.id === "lad-fix-walkin-captured")?.openHref || "";
const convertedHref = (todayData?.digital?.items ?? []).find((row) => row.id === "opp:lad-fix-digital-converted")?.openHref || "";
record("nav-dialogue-lead-information", dialogueHref.startsWith("/lead-information"), `href=${dialogueHref ? "present" : "missing"}`);
record(
  "nav-captured-opportunity-workspace",
  capturedHref.includes("opportunityId=lad-fix-walkin-captured") &&
    (capturedHref.startsWith("/credit-bench") || capturedHref.startsWith("/opportunities")),
  `href=${capturedHref ? "present" : "missing"}`,
);
record("nav-converted-digital-opportunity", convertedHref.includes("lad-fix-digital-converted"), `href=${convertedHref ? "present" : "missing"}`);

const unconverted = (todayData?.digital?.items ?? []).find((row) => String(row.id).startsWith("qc:"));
if (unconverted) {
  record("nav-unconverted-workbench", String(unconverted.openHref).startsWith("/digital-workbench"), "unconverted digital opens workbench");
}

const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  page.setDefaultTimeout(180000);
  await openAs(page, makerSession);
  await page.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded", timeout: 180000 });
  await waitKpis(page);
  const digitalSlot = await page.locator('[data-widget-slot="digital_leads"]').count();
  const kpiSlot = await page.locator('[data-widget-slot="lead_acquisition_kpis"]').count();
  record("live-feed-removed", digitalSlot === 0 && kpiSlot === 1, `digitalSlot=${digitalSlot} kpiSlot=${kpiSlot}`);

  const digitalUi = await cardCount(page, "Digital");
  const offlineUi = await cardCount(page, "Offline");
  record("ui-today-reconcile", digitalUi === todayData?.digital?.count && offlineUi === todayData?.offline?.count, `uiDigital=${digitalUi} uiOffline=${offlineUi}`);

  await page.getByRole("button", { name: /Digital Leads/i }).click();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor();
  const digitalRows = await dialog.locator("article").count();
  record("digital-drawer", digitalRows === (todayData?.digital?.count ?? -1), `drawerRows=${digitalRows} apiCount=${todayData?.digital?.count}`);
  await page.getByRole("button", { name: "Close lead drawer" }).click();
  await dialog.waitFor({ state: "hidden" });

  await page.getByRole("button", { name: /Offline Leads/i }).click();
  await dialog.waitFor();
  const offlineRows = await dialog.locator("article").count();
  record("offline-drawer", offlineRows === (todayData?.offline?.count ?? -1), `drawerRows=${offlineRows} apiCount=${todayData?.offline?.count}`);
  const convertedOfflineVisible = await dialog.getByText("Synthetic Converted Digital").count();
  const unknownVisible = await dialog.getByText("Synthetic Unknown Today").count();
  record("offline-drawer-excludes-digital", convertedOfflineVisible === 0, "converted digital absent from offline drawer");
  record("offline-drawer-excludes-unknown", unknownVisible === 0, "unknown source absent from offline drawer");
  const capturedArticle = dialog.locator("article").filter({ hasText: "Synthetic Walk-in Captured" });
  if (await capturedArticle.count()) {
    await capturedArticle.getByRole("link").click();
    await page.waitForURL(/\/credit-bench|\/opportunities|\/lead-information/, { timeout: 60000 });
    record(
      "ui-captured-nav",
      page.url().includes("lad-fix-walkin-captured") &&
        (page.url().includes("/credit-bench") || page.url().includes("/opportunities")),
      `path=${new URL(page.url()).pathname}`,
    );
    await page.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded", timeout: 180000 });
    await waitKpis(page);
  } else {
    record("ui-captured-nav", false, "captured fixture missing from offline drawer");
  }

  await page.getByLabel("Lead acquisition date").fill("2026-12-22");
  await page.waitForFunction(() =>
    [...document.querySelectorAll("button")].some((el) => el.getAttribute("aria-label") === "Offline Leads loading"),
  );
  await waitKpis(page);
  const dateOfflineUi = await cardCount(page, "Offline");
  record("ui-date-selected", dateOfflineUi === dateWeekData?.offline?.count, `uiOffline=${dateOfflineUi} api=${dateWeekData?.offline?.count}`);
  await page.getByRole("button", { name: /Offline Leads/i }).click();
  await dialog.waitFor();
  record("ui-date-drawer", (await dialog.locator("article").count()) === dateWeekData?.offline?.count, "selected Date drawer matches card");
  await page.getByRole("button", { name: "Close lead drawer" }).click();

  await page.getByRole("button", { name: /^Week$/ }).click();
  await page.waitForFunction(() =>
    [...document.querySelectorAll("button")].some((el) => el.getAttribute("aria-label") === "Offline Leads loading"),
  );
  await waitKpis(page);
  record("ui-week-filter", (await page.getByRole("button", { name: /^Week$/ }).getAttribute("aria-pressed")) === "true", "week selected");
  const weekOfflineUi = await cardCount(page, "Offline");
  const weekDigitalUi = await cardCount(page, "Digital");
  record("ui-week-reconcile", weekOfflineUi === weekData?.offline?.count && weekDigitalUi === weekData?.digital?.count, `uiDigital=${weekDigitalUi} uiOffline=${weekOfflineUi}`);
  await page.getByRole("button", { name: /Offline Leads/i }).click();
  await dialog.waitFor();
  record("ui-week-drawer", (await dialog.locator("article").count()) === weekData?.offline?.count, "week drawer matches card");
  await page.getByRole("button", { name: "Close lead drawer" }).click();

  await page.getByRole("button", { name: /^Month$/ }).click();
  await page.waitForFunction(() =>
    [...document.querySelectorAll("button")].some((el) => el.getAttribute("aria-label") === "Offline Leads loading"),
  );
  await waitKpis(page);
  record("ui-month-filter", (await page.getByRole("button", { name: /^Month$/ }).getAttribute("aria-pressed")) === "true", "month selected");
  const monthOfflineUi = await cardCount(page, "Offline");
  const monthDigitalUi = await cardCount(page, "Digital");
  record("ui-month-reconcile", monthOfflineUi === monthData?.offline?.count && monthDigitalUi === monthData?.digital?.count, `uiDigital=${monthDigitalUi} uiOffline=${monthOfflineUi}`);
  await page.getByRole("button", { name: /Offline Leads/i }).click();
  await dialog.waitFor();
  record("ui-month-drawer", (await dialog.locator("article").count()) === monthData?.offline?.count, "month drawer matches card");
  await page.getByRole("button", { name: "Close lead drawer" }).click();

  await page.getByRole("button", { name: /^Custom$/ }).click();
  await page.getByLabel("Custom from date").fill("2026-11-15");
  await page.getByLabel("Custom to date").fill("2026-11-15");
  await page.waitForFunction(() =>
    [...document.querySelectorAll("button")].some((el) => el.getAttribute("aria-label") === "Offline Leads loading"),
  );
  await waitKpis(page);
  const customOfflineUi = await cardCount(page, "Offline");
  record("ui-custom-filter", customOfflineUi === customData?.offline?.count, `uiOffline=${customOfflineUi} api=${customData?.offline?.count}`);
  await page.getByRole("button", { name: /Offline Leads/i }).click();
  await dialog.waitFor();
  record("ui-custom-drawer", (await dialog.locator("article").count()) === customData?.offline?.count, "custom drawer matches card");
  await page.getByRole("button", { name: "Close lead drawer" }).click();

  await page.goto(`${BASE}/digital-workbench`, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page.getByRole("heading", { name: "Digital Lead Workbench" }).waitFor();
  record("workbench-ui-preserved", true, "Digital Lead Workbench still opens");
  await context.close();

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  const mobilePage = await mobile.newPage();
  mobilePage.setDefaultTimeout(180000);
  await openAs(mobilePage, makerSession);
  await mobilePage.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded", timeout: 180000 });
  await waitKpis(mobilePage, { digital: true });
  await mobilePage.getByRole("button", { name: /Offline Leads/i }).click();
  await mobilePage.getByRole("dialog").waitFor();
  const box = await mobilePage.getByRole("dialog").boundingBox();
  record("mobile-drawer", Boolean(box && box.width >= 300), `width=${box?.width ?? 0}`);
  await mobile.close();

  if (viewer?.email && viewer?.password) {
    const viewerSession = await login(viewer);
    const viewerContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
    const viewerPage = await viewerContext.newPage();
    viewerPage.setDefaultTimeout(180000);
    await openAs(viewerPage, viewerSession);
    await viewerPage.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded", timeout: 180000 });
    await waitKpis(viewerPage, { digital: false });
    const viewerDigital = await viewerPage.getByRole("button", { name: /Digital Leads/i }).count();
    record("viewer-ui-digital-hidden", viewerDigital === 0, `digitalCards=${viewerDigital}`);
    await viewerContext.close();
  }
} finally {
  await browser.close();
}

const failed = results.filter((row) => !row.ok);
console.log(`BAT ${results.length - failed.length}/${results.length}`);
if (failed.length) process.exit(1);
