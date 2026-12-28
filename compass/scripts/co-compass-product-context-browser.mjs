/**
 * Browser regression for Home Loan / Balance Transfer product identity and Saarthi context.
 * Runs only against a loopback COMPASS server. Non-loopback requests are blocked.
 *
 * COMPASS_ISOLATED_URL=http://127.0.0.1:3001 node scripts/co-compass-product-context-browser.mjs
 */
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";

const base = process.env.COMPASS_ISOLATED_URL ?? "";
const local = (url) => ["127.0.0.1", "localhost"].includes(new URL(url).hostname);
if (!base || !local(base)) throw new Error("Refusing to run: COMPASS_ISOLATED_URL must be loopback.");
const out = process.env.COMPASS_EVIDENCE_DIR;
if (out) mkdirSync(out, { recursive: true });

const HL = "/home-loan";
const BT = "/home-loan?product=home-loan-balance-transfer";
const products = {
  "home-loan": { path: HL, hero: "Find your best way home.", title: /^Home Loan \|/, stage: "Your Home", opener: "Planning to buy your dream home?" },
  "home-loan-balance-transfer": { path: BT, hero: "Could you save on your existing home loan?", title: /^Home Loan Balance Transfer \|/, stage: "Your Existing Loan", opener: "Could you be saving on your existing home loan?" },
  "loan-against-property": { path: "/loan-against-property", opener: "Discover the financial potential of your property." },
  "personal-loan": { path: "/personal-loan", opener: "Let's explore your personal financing needs." },
  "business-loan": { path: "/business-loan", opener: "Let's find funding options for your business." },
};

const results = [];
const pass = (id, detail = "") => {
  results.push({ id, status: "PASS", detail });
  console.log(`${id} PASS ${detail}`);
};
const browser = await chromium.launch({ headless: true, channel: process.env.COMPASS_BROWSER_CHANNEL || "chrome" });

async function open(viewport) {
  const context = await browser.newContext({ viewport, serviceWorkers: "block" });
  await context.route("**/*", (route) => {
    const url = route.request().url();
    return url.startsWith("data:") || local(url) ? route.continue() : route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);
  page.setDefaultNavigationTimeout(120_000);
  return { context, page };
}
const shot = (page, name) => (out ? page.screenshot({ path: join(out, `${name}.png`) }) : Promise.resolve());
const dialog = (page) => page.getByRole("dialog", { name: "COMPASS Discovery Journey" });

async function expectProduct(page, code) {
  const product = products[code];
  await page.waitForURL(`${base}${product.path}`);
  await page.locator(`[data-product-experience="${code}"]`).waitFor();
  await page.waitForFunction((hero) => document.querySelector("h1")?.textContent?.trim() === hero, product.hero);
  await page.waitForFunction((source) => new RegExp(source).test(document.title), product.title.source);
  const description = await page.locator('meta[name="description"]').getAttribute("content");
  assert.match(description, code === "home-loan" ? /best way home/ : /existing home loan/);
  const cta = await page.locator("section a", { hasText: "Let's Begin" }).first().getAttribute("href");
  assert.equal(cta.includes("home-loan-balance-transfer"), code !== "home-loan", cta);
  await expectSaarthi(page, code);
}

async function expectSaarthi(page, code) {
  await page.locator(`[data-saarathi-entry="floating"][data-saarathi-context="${code}"]`).waitFor();
  const entries = await page.$$eval('a[href^="/quick-compare"]', (links) =>
    links.map((link) => ({ entry: link.getAttribute("data-saarathi-entry"), href: link.getAttribute("href") })),
  );
  for (const entry of ["floating", "in-page", "header"]) assert.ok(entries.some((item) => item.entry === entry), entry);
  for (const item of entries) {
    assert.equal(new URL(item.href, base).searchParams.get("context"), code, `${item.entry} ${item.href}`);
  }
  return entries;
}

async function footerHomeLoan(page) {
  await page.locator('footer a[href="/home-loan"]').first().click();
  await expectProduct(page, "home-loan");
}

async function toBalanceTransfer(page) {
  await page.locator('footer a[href="/borrow"]').first().click();
  await page.waitForURL(`${base}/borrow`);
  await page.locator(`a[href="${BT}"]`).first().click();
  await expectProduct(page, "home-loan-balance-transfer");
}

async function launch(page, code) {
  const config = page.waitForResponse((r) => r.url().includes("/api/journey/config") && r.url().includes(`productCode=${code}`));
  await page.locator("section a", { hasText: "Let's Begin" }).first().click();
  const response = await config;
  assert.equal(new URL(response.url()).searchParams.get("productCode"), code);
  await dialog(page).waitFor();
  const stages = await dialog(page).locator('nav[aria-label="Journey progress"] li').allTextContents();
  assert.ok(stages.some((stage) => stage.includes(products[code].stage)), stages.join("|"));
  return stages;
}

async function close(page) {
  await dialog(page).getByRole("button", { name: "Close journey" }).click();
  await dialog(page).waitFor({ state: "detached" });
}

const draftMobiles = new Map();

async function startDraft(page, code, name) {
  await launch(page, code);
  const d = dialog(page);
  const mobile = d.getByPlaceholder(/mobile/i);
  await mobile.waitFor();
  await page.waitForTimeout(1500);
  const next = d.getByRole("button", { name: "Continue", exact: true }).first();
  for (let i = 0; i < 5; i += 1) {
    await mobile.fill("");
    await mobile.pressSequentially(`9${String(Date.now()).slice(-9)}`);
    await page.waitForTimeout(300);
    if (!(await next.isDisabled())) break;
  }
  draftMobiles.set(name, await mobile.inputValue());
  await next.click();
  const fullName = d.getByPlaceholder("Your full name");
  await fullName.waitFor();
  await fullName.fill(name);
  const saved = page.waitForResponse((r) => r.url().includes("/api/journey/answers") && (r.request().postData() ?? "").includes(name));
  await next.click();
  await saved;
  const answered = page.waitForResponse((r) => r.url().includes("/api/journey/answers") && (r.request().postData() ?? "").includes("salaried"));
  await d.getByRole("button", { name: "Salaried employee", exact: true }).click();
  await answered;
  await page.waitForTimeout(800);
  const heading = await d.locator("h2").first().innerText();
  await close(page);
  return heading;
}

async function resumeDraft(page, code, name, heading) {
  const resumed = page.waitForResponse((r) => r.url().includes("/api/journey/resume"));
  await launch(page, code);
  const body = await (await resumed).json();
  assert.equal(body.displayName, name);
  assert.equal(body.answers.employmentTypeCode, "salaried");
  const d = dialog(page);
  await d.getByRole("button", { name: "Begin", exact: true }).click();
  const mobile = d.getByPlaceholder(/mobile/i);
  const question = d.locator("h2", { hasText: heading });
  await mobile.or(question).first().waitFor();
  if (await mobile.isVisible()) {
    // With OTP off the mobile step is shown again on resume.
    if ((await mobile.inputValue()).length < 10) await mobile.pressSequentially(draftMobiles.get(name));
    await d.getByRole("button", { name: "Continue", exact: true }).first().click();
  }
  await question.waitFor();
  await close(page);
  return body.opportunityRef;
}

async function openSaarthi(page, code) {
  const started = page.waitForRequest((r) => r.url().includes("/api/quick-compare/"));
  await page.locator('[data-saarathi-entry="floating"]').click();
  await page.waitForURL(/\/quick-compare\?/);
  assert.equal(new URL(page.url()).searchParams.get("context"), code);
  await page.getByText(products[code].opener, { exact: true }).waitFor();
  return JSON.parse((await started).postData() ?? "{}");
}

try {
  const { context, page } = await open({ width: 1440, height: 900 });
  await page.goto(`${base}${HL}`, { waitUntil: "networkidle" });
  await expectProduct(page, "home-loan");
  pass("P1-01");
  await page.goto(`${base}${BT}`, { waitUntil: "networkidle" });
  await expectProduct(page, "home-loan-balance-transfer");
  await shot(page, "after-bt");
  pass("P1-02");
  await footerHomeLoan(page);
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForTimeout(800);
  await shot(page, "after-bt-to-hl");
  pass("P1-03");
  await toBalanceTransfer(page);
  pass("P1-04");
  for (let i = 0; i < 3; i += 1) {
    await footerHomeLoan(page);
    await toBalanceTransfer(page);
  }
  pass("P1-05", "3 rounds");
  await footerHomeLoan(page);
  await page.goBack();
  await expectProduct(page, "home-loan-balance-transfer");
  await page.goForward();
  await expectProduct(page, "home-loan");
  await page.goBack();
  await expectProduct(page, "home-loan-balance-transfer");
  await launch(page, "home-loan-balance-transfer");
  await page.goForward();
  await expectProduct(page, "home-loan");
  await dialog(page).waitFor({ state: "detached" });
  pass("P1-06");
  await page.reload({ waitUntil: "networkidle" });
  await expectProduct(page, "home-loan");
  await page.goto(`${base}${BT}`, { waitUntil: "networkidle" });
  await page.reload({ waitUntil: "networkidle" });
  await expectProduct(page, "home-loan-balance-transfer");
  pass("P1-07");
  const btStages = await launch(page, "home-loan-balance-transfer");
  await close(page);
  await footerHomeLoan(page);
  const hlStages = await launch(page, "home-loan");
  await shot(page, "after-hl-journey");
  await close(page);
  pass("P1-08");
  pass("P1-09", `${hlStages[1]} / ${btStages[1]}`);

  const hlHeading = await startDraft(page, "home-loan", "Synthetic Home Draft");
  await toBalanceTransfer(page);
  const btHeading = await startDraft(page, "home-loan-balance-transfer", "Synthetic Transfer Draft");
  assert.notEqual(hlHeading, btHeading);
  const keys = await page.evaluate(() => Object.keys(sessionStorage).filter((key) => key.startsWith("compass.discovery.session.")));
  assert.equal(keys.length, 2, keys.join(","));
  pass("P1-10");
  const btRef = await resumeDraft(page, "home-loan-balance-transfer", "Synthetic Transfer Draft", btHeading);
  await footerHomeLoan(page);
  const hlRef = await resumeDraft(page, "home-loan", "Synthetic Home Draft", hlHeading);
  assert.notEqual(btRef, hlRef);
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await resumeDraft(page, "home-loan", "Synthetic Home Draft", hlHeading), hlRef);
  pass("P1-11", `${hlRef} / ${btRef}`);
  await context.close();

  const mobile = await open({ width: 390, height: 844 });
  await mobile.page.goto(`${base}${BT}`, { waitUntil: "networkidle" });
  await expectProduct(mobile.page, "home-loan-balance-transfer");
  await shot(mobile.page, "after-mobile-bt");
  await footerHomeLoan(mobile.page);
  await mobile.page.evaluate(() => scrollTo(0, 0));
  await mobile.page.waitForTimeout(800);
  await shot(mobile.page, "after-mobile-bt-to-hl");
  await toBalanceTransfer(mobile.page);
  await launch(mobile.page, "home-loan-balance-transfer");
  await close(mobile.page);
  pass("P1-12", "1440 and 390");
  await mobile.context.close();

  let index = 0;
  for (const [code, product] of Object.entries(products)) {
    index += 1;
    const session = await open({ width: 1440, height: 900 });
    await session.page.goto(`${base}${product.path}`, { waitUntil: "networkidle" });
    await expectSaarthi(session.page, code);
    await openSaarthi(session.page, code);
    if (code === "home-loan-balance-transfer") {
      await session.page.waitForTimeout(3000);
      await shot(session.page, "after-saarthi-bt");
    }
    pass(`P2-0${index}`, code);
    await session.context.close();
  }
  pass("P2-06", "floating, in-page and header agree on all five products");

  const nav = await open({ width: 1440, height: 900 });
  await nav.page.goto(`${base}${BT}`, { waitUntil: "networkidle" });
  await footerHomeLoan(nav.page);
  await openSaarthi(nav.page, "home-loan");
  await nav.page.goBack();
  await expectProduct(nav.page, "home-loan");
  await nav.page.goBack();
  await expectProduct(nav.page, "home-loan-balance-transfer");
  await openSaarthi(nav.page, "home-loan-balance-transfer");
  pass("P2-07");
  await nav.context.close();

  const campaign = await open({ width: 1440, height: 900 });
  await campaign.page.goto(`${base}${BT}&utm_source=synthetic-partner&utm_campaign=synthetic-winter&mobile=9000000001&loanAmount=5000000`, { waitUntil: "networkidle" });
  await campaign.page.waitForFunction(() =>
    document.querySelector('[data-saarathi-entry="floating"]')?.getAttribute("href")?.includes("utm_campaign=synthetic-winter"),
  );
  const hrefs = await campaign.page.$$eval('a[href^="/quick-compare"]', (links) => links.map((link) => link.getAttribute("href")));
  for (const href of hrefs) {
    const params = new URL(href, base).searchParams;
    assert.equal(params.get("utm_source"), "synthetic-partner");
    assert.equal(params.get("utm_campaign"), "synthetic-winter");
    assert.deepEqual([...params.keys()].sort(), ["context", "utm_campaign", "utm_source"]);
  }
  const sent = await openSaarthi(campaign.page, "home-loan-balance-transfer");
  assert.equal(sent.attribution.utm_campaign, "synthetic-winter");
  await campaign.page.goto(`${base}/personal-loan`, { waitUntil: "networkidle" });
  const later = await openSaarthi(campaign.page, "personal-loan");
  assert.equal(later.attribution.utm_campaign, "synthetic-winter");
  pass("P2-08", "campaign carried in link and from first touch");
  pass("P2-09", hrefs[0]);
  await campaign.context.close();

  const a = await open({ width: 1440, height: 900 });
  const b = await open({ width: 1440, height: 900 });
  const token = async (page) => {
    await page.goto(`${base}/quick-compare?context=home-loan`, { waitUntil: "networkidle" });
    await page.waitForFunction(() => sessionStorage.getItem("compass.quick-compare.token"));
    return page.evaluate(() => sessionStorage.getItem("compass.quick-compare.token"));
  };
  const tokenA = await token(a.page);
  const tokenB = await token(b.page);
  assert.notEqual(tokenA, tokenB);
  const status = (page, value) =>
    page.evaluate(async (bearer) => (await fetch("/api/quick-compare/turn", { headers: bearer ? { Authorization: `Bearer ${bearer}` } : {} })).status, value);
  assert.equal(await status(a.page, tokenA), 200);
  assert.notEqual(await status(b.page, ""), 200);
  assert.notEqual(await status(b.page, `${tokenA}x`), 200);
  pass("P2-10", "separate sessions; missing or altered token refused");
  await a.context.close();
  await b.context.close();

  const back = await open({ width: 1440, height: 900 });
  await back.page.goto(`${base}${BT}`, { waitUntil: "networkidle" });
  const returnHeading = await startDraft(back.page, "home-loan-balance-transfer", "Synthetic Return Draft");
  await openSaarthi(back.page, "home-loan-balance-transfer");
  await back.page.goBack();
  await expectProduct(back.page, "home-loan-balance-transfer");
  const ref = await resumeDraft(back.page, "home-loan-balance-transfer", "Synthetic Return Draft", returnHeading);
  pass("P2-12", ref);
  await back.context.close();
  console.log("co-compass-product-context-browser: PASS");
} finally {
  if (out) writeFileSync(join(out, "product-context-browser.json"), JSON.stringify(results, null, 1));
  await browser.close();
}
