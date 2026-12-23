/**
 * Isolated Digital Lead Workbench RBAC, isolation, and persistence BAT.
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
const evidenceDir = join("C:\\c1-journey-foundation-2026-12-06", "docs", "t1048u-digital-lead-workbench", "screenshots");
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
    role: session.user?.role || session.tokens?.user?.role,
  };
}

async function api(path, token) {
  const response = await fetch(`${BASE}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  return { status: response.status, payload: await response.json().catch(() => ({})) };
}

const authorised = [
  ["SUPER_ADMIN", identities.superadmin],
  ["ADMIN", identities.maker],
  ["MANAGER", identities.manager],
  ["ANALYST", identities.banker],
];
const unauthorised = [["VIEWER", identities.viewer]];

for (const [role, identity] of authorised) {
  if (!identity?.email || !identity?.password) {
    record(`AUTHZ-${role}`, false, "identity missing");
    continue;
  }
  const session = await login(identity);
  const list = await api("/api/digital-lead-workbench", session.token);
  record(`AUTHZ-${role}-API`, session.status === 200 && list.status === 200, `login=${session.status} list=${list.status}`);
}

for (const [role, identity] of unauthorised) {
  const session = await login(identity);
  const list = await api("/api/digital-lead-workbench", session.token);
  record(`DENY-${role}-API`, list.status === 403, `list=${list.status}`);
}

const maker = await login(identities.maker);
const makerList = await api("/api/digital-lead-workbench", maker.token);
const items = makerList.payload?.data?.items ?? [];
const foreign = items.some((row) => String(row.customerName || "").includes("Other Org Hidden"));
record("ORG-ISOLATION", makerList.status === 200 && !foreign, foreign ? "foreign org lead visible" : "foreign org lead absent");

const beforeReload = items.length;
record("PERSIST-LIST", beforeReload > 0, `items=${beforeReload}`);

const unauthPage = await fetch(`${BASE}/digital-workbench`, { redirect: "manual" });
const unauthLocation = unauthPage.headers.get("location") || "";
record(
  "DENY-UNAUTH-PAGE",
  (unauthPage.status === 307 || unauthPage.status === 302 || unauthPage.status === 303) && unauthLocation.includes("/login"),
  `status=${unauthPage.status} loginRedirect=${unauthLocation.includes("/login")}`,
);

const browser = await chromium.launch({ channel: "chrome", headless: true });

const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
const page = await context.newPage();
page.setDefaultTimeout(180000);

async function openAs(session) {
  await context.clearCookies();
  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page.evaluate(
    ({ accessToken, refreshToken, user }) => {
      localStorage.clear();
      localStorage.setItem("compass:access-token", accessToken);
      localStorage.setItem("compass:refresh-token", refreshToken);
      localStorage.setItem("compass:user", JSON.stringify(user));
      document.cookie = `compass-access-token=${accessToken}; path=/; max-age=${7 * 86400}; SameSite=Lax`;
      document.cookie = `compass-refresh-token=${refreshToken}; path=/; max-age=${7 * 86400}; SameSite=Lax`;
    },
    { accessToken: session.token, refreshToken: session.refresh, user: session.user },
  );
}

try {
  const makerReload = await login(identities.maker);
  await openAs(makerReload);
  await page.goto(`${BASE}/digital-workbench`, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page.getByRole("heading", { name: "Digital Lead Workbench" }).waitFor({ timeout: 180000 });
  await page.reload({ waitUntil: "domcontentloaded", timeout: 180000 });
  await page.getByRole("heading", { name: "Digital Lead Workbench" }).waitFor({ timeout: 180000 });
  await page.getByText(/All Digital Leads · \d+/).waitFor({ timeout: 180000 });
  const after = await api("/api/digital-lead-workbench", makerReload.token);
  record("RELOAD", after.status === 200 && (after.payload?.data?.items?.length ?? 0) === beforeReload, `items=${after.payload?.data?.items?.length ?? 0}`);
  await page.screenshot({ path: join(evidenceDir, "13-workbench-reload.png"), fullPage: false });

  for (const [role, identity] of authorised) {
    const session = await login(identity);
    await openAs(session);
    await page.goto(`${BASE}/digital-workbench`, { waitUntil: "domcontentloaded", timeout: 180000 });
    const heading = page.getByRole("heading", { name: "Digital Lead Workbench" });
    await heading.waitFor({ timeout: 180000 });
    record(`AUTHZ-${role}-PAGE`, page.url().includes("/digital-workbench") && (await heading.count()) > 0, `url=${new URL(page.url()).pathname}`);
  }

  const viewer = await login(identities.viewer);
  await openAs(viewer);
  await page.goto(`${BASE}/digital-workbench`, { waitUntil: "domcontentloaded", timeout: 180000 });
  try {
    await page.waitForURL((url) => url.pathname === "/contacts", { timeout: 90000 });
  } catch {
    /* classify below */
  }
  const path = new URL(page.url()).pathname;
  const heading = await page.getByRole("heading", { name: "Digital Lead Workbench" }).count();
  const workbenchCustomer =
    (await page.getByText("Digital entry point", { exact: true }).count()) +
    (await page.getByText("Customer Intelligence", { exact: true }).count());
  const shellBits =
    (await page.getByText("Incoming Leads", { exact: true }).count()) +
    (await page.getByText("Customer Intelligence", { exact: true }).count()) +
    (await page.getByText("Banker Workspace", { exact: true }).count());
  await page.screenshot({ path: join(evidenceDir, "14-viewer-access.png"), fullPage: false });
  record(
    "DENY-VIEWER-PAGE",
    path === "/contacts" && heading === 0 && workbenchCustomer === 0 && shellBits === 0,
    `url=${path} heading=${heading} workbenchCustomer=${workbenchCustomer} shell=${shellBits}`,
  );
} finally {
  await context.close();
  await browser.close();
}

const failed = results.filter((row) => !row.ok);
console.log(`RBAC_BAT_SUMMARY pass=${results.length - failed.length} fail=${failed.length}`);
if (failed.length) process.exit(1);
