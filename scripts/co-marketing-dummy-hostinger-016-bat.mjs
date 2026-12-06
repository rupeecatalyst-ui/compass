/**
 * CO-MARKETING-DUMMY-HOSTINGER-CUTOVER-016 — authenticated Marketing BAT (Hostinger).
 * Uses puppeteer (repo dependency). Never prints secrets.
 */
import { resolveProductionBase, installProductionBoundary, guardBrowserPage } from "./_lib/authoritative-production-environment.mjs";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer";
import { chromePath } from "./_lib/production-shell-metrics.mjs";

installProductionBoundary({ application: "catalyst-one" });
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
function loadEnv(file) {
  const p = path.join(root, file);
  if (!fs.existsSync(p)) return;
  for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([^#=\s]+)=(.*)$/);
    if (!m) continue;
    if (process.env[m[1]] == null) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
loadEnv(".env.local");

const base = (resolveProductionBase(process.env.CATALYST_BAT_URL, { application: "catalyst-one" })).replace(
  /\/$/,
  "",
);
const email = process.env.CATALYST_BAT_EMAIL;
const password = process.env.CATALYST_BAT_PASSWORD;

let failed = 0;
function ok(m) {
  console.log(`PASS  ${m}`);
}
function fail(m) {
  failed += 1;
  console.error(`FAIL  ${m}`);
}

if (!email || !password) {
  console.error("BAT credentials are not configured. Authenticated certification cannot continue.");
  process.exit(2);
}

const browser = await puppeteer.launch({
  headless: true,
  executablePath: chromePath(),
  args: ["--no-sandbox", "--disable-setuid-sandbox"],
});
const page = await browser.newPage();
await guardBrowserPage(page, { application: "catalyst-one" });
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(String(e.message || e)));

try {
  await page.goto(`${base}/login`, { waitUntil: "domcontentloaded", timeout: 60000 });
  ok("Login page loads");

  await page.type('input[type="email"], input[name="email"]', email, { delay: 10 });
  await page.type('input[type="password"], input[name="password"]', password, { delay: 10 });
  await Promise.all([
    page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => null),
    page.click('button[type="submit"]'),
  ]);
  await new Promise((r) => setTimeout(r, 2500));
  if (page.url().includes("/login")) fail("Login did not leave /login");
  else ok("Login succeeds");

  const routes = [
    ["/dashboard", "Dashboard"],
    ["/my-deals", "My Deals"],
    ["/documents", "Documents"],
    ["/credit-workbench", "Credit Workbench"],
    ["/admin/marketing", "Marketing area"],
    ["/admin/marketing/campaigns", "Marketing Campaign Builder"],
  ];

  for (const [pathName, label] of routes) {
    const res = await page.goto(`${base}${pathName}`, {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await new Promise((r) => setTimeout(r, 1500));
    const status = res?.status() ?? 0;
    const body = await page.evaluate(() => document.body?.innerText || "");
    if (status >= 400) fail(`${label} HTTP ${status}`);
    else if (/something went wrong|application error/i.test(body)) fail(`${label} error surface`);
    else ok(`${label} loads (${status})`);
  }

  const mktText = await page.evaluate(() => document.body?.innerText || "");
  if (/campaign/i.test(mktText)) ok("Campaign copy visible on campaigns desk");
  else fail("Campaign copy not found on campaigns desk");

  if (/No audience available|Select audience|Audience|Preview|Message editor|Campaign Builder/i.test(mktText)) {
    ok("Builder UX markers present (audience/preview/builder)");
  } else {
    console.log("WARN  Builder UX markers not fully visible (list view / empty state)");
  }

  const html = await page.content();
  if (/enterprise-read-context|CO-CHANAKYA-ENTERPRISE-READ-CONTEXT-002/i.test(html)) {
    fail("Unexpected Chanakya enterprise-read-context-002 markers in Marketing HTML");
  } else ok("No Chanakya enterprise-read-context-002 markers on Marketing page");

  if (pageErrors.length) fail(`pageerrors: ${pageErrors.slice(0, 3).join(" | ")}`);
  else ok("No pageerrors during Marketing BAT");
} catch (err) {
  fail(err instanceof Error ? err.message : String(err));
} finally {
  await browser.close();
}

if (failed) {
  console.error(`\nCO-MARKETING-016 BAT FAIL (${failed})`);
  process.exit(1);
}
console.log("\nCO-MARKETING-016 BAT PASS");
