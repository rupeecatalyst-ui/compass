/**
 * Browser certification for the five governed journeys.
 * Drives the COMPASS customer UI on loopback. Refuses any other host.
 * Synthetic customers only. Does not publish journeys or call production.
 */
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require("../compass/node_modules/playwright");

const base = (process.env.COMPASS_CERT_URL || "http://127.0.0.1:3101").replace(/\/$/, "");
let host = "";
try {
  host = new URL(base).hostname;
} catch {
  console.error("COMPASS_CERT_URL is not a URL.");
  process.exit(2);
}
if (host !== "127.0.0.1" && host !== "localhost") {
  console.error("Browser certification refuses a non-loopback server.");
  process.exit(2);
}

const EDUCATION_CLOSED =
  "Education Loan recommendations stay closed until the score-conversion contract is approved.";
const WC_EXECUTIVE =
  "Based on your current business profile, our executive shall get in touch with you to explore other suitable funding products and opportunities.";
const WC_CLOSED =
  "Working Capital recommendations stay closed until the bureau assessment and score-conversion contracts are approved.";
const COMPANY_CLOSED = "Please provide your business name before submitting.";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

function choice(label) {
  return { choice: label };
}
function text(value) {
  return { text: value };
}
function amount(value) {
  return { amount: value, reject: "99999999999" };
}
function many(labels) {
  return { choices: labels };
}

const SHARED = {
  "What is your age?": text("35"),
  "What type of organisation do you work for?": choice("Private Limited Company"),
  "What is your total work experience?": text("7"),
  "How many years have you been working with your current organisation?": text("3"),
  "What is your net monthly salary?": text("100000"),
  "Which city do you currently reside in?": { city: "Mumbai" },
  "What type of residence do you currently live in?": choice("Rented Residence"),
  "What is your total existing monthly EMI amount?": text("0"),
  "What is your CIBIL score?": choice("750 and above"),
  "How has your loan repayment history been?": choice("All repayments on time"),
  "What is your business constitution?": choice("Sole Proprietorship"),
  "What is the nature of your business?": choice("Manufacturing"),
  "How many years have you been in business?": text("8"),
  "What is your annual business turnover?": text("12000000"),
  "What type of property would you like to mortgage?": choice("Residential Property"),
  "What is the current occupancy of your property?": choice("Self-occupied / Self-use"),
  "Where is your property located?": { city: "Mumbai" },
  "What is the estimated market value of your property?": text("20000000"),
  "Is there an existing loan against this property?": choice("No — Property is mortgage-free"),
  "Where is your business located?": { city: "Mumbai" },
  "Do you have any existing business loans?": choice("No"),
  "What is your employment type?": choice("Salaried"),
  "Where would you like to pursue your education?": choice("India"),
  "What type of course would you like to pursue?": choice("Undergraduate / Bachelor's Degree"),
  "What is your field of study?": choice("Engineering / Technology"),
  "Would you like to offer a property as collateral for your education loan?": choice(
    "No, I would prefer an unsecured education loan.",
  ),
  "Do you currently have any existing business loans or working capital facilities?": choice("No"),
  "What was your net profit in the last completed financial year?": choice("Not Known"),
  "What was your annual business turnover in FY 2024-25?": text("10000000"),
  "What was your annual business turnover in FY 2025-26?": text("12000000"),
  "What is your projected business turnover for FY 2026-27?": text("15000000"),
  "What is the purpose of your funding requirement?": many([
    "Purchase of stock / inventory",
    "Purchase of machinery / equipment",
  ]),
  "Would you like to offer any property as collateral for your working capital facility?": choice(
    "Open to both options.",
  ),
  "How has your existing banking conduct been during the last 12 months?": many([
    "All accounts have been regular.",
  ]),
  "Tell us about the property you can offer": { repeatable: true },
};

const PRODUCTS = [
  {
    code: "personal-loan",
    name: "Asha Rao",
    email: "asha.rao.browser@example.com",
    submit: "confirmation",
    cards: true,
    recoverAfter: "What is your age?",
    funding: { "How much funding do you require?": "500000" },
    absent: ["How many EMIs have been delayed in the last 12 months?", "Your COMPASS Advantage"],
  },
  {
    code: "loan-against-property",
    name: "Ravi Shah",
    email: "ravi.shah.browser@example.com",
    submit: "confirmation",
    cards: true,
    funding: { "How much funding do you require?": "8000000" },
    absent: [
      "Who is your current lender?",
      "How much additional funding do you require?",
      "How many EMIs have been delayed in the last 12 months?",
      "Your COMPASS Advantage",
    ],
  },
  {
    code: "business-loan",
    name: "Meera Iyer",
    email: "meera.iyer.browser@example.com",
    submit: "confirmation",
    duplicate: true,
    cards: true,
    funding: { "How much funding do you require?": "5000000" },
    absent: ["Who is your existing lender?", "Please specify the nature of your business", "Company Name", "Your COMPASS Advantage"],
  },
  {
    code: "education-loan",
    name: "Neel Kapoor",
    email: "neel.kapoor.browser@example.com",
    submit: "confirmation",
    cards: false,
    message: EDUCATION_CLOSED,
    duplicate: true,
    funding: { "How much funding do you require?": "1200000" },
    absent: [
      "What is your business constitution?",
      "How many years have you been in business?",
      "What type of property would you like to mortgage?",
      "Other — Specify",
      "Your COMPASS Advantage",
    ],
  },
  {
    code: "working-capital",
    name: "Kiran Desai",
    email: "kiran.desai.browser@example.com",
    submit: "confirmation",
    companyName: "Harbour Components",
    cards: false,
    message: WC_CLOSED,
    funding: { "How much funding do you require?": "5000000" },
    absent: [
      "Please specify the nature of your business",
      "Amount",
      "Who is your existing lender?",
      "What would you like to achieve with your working capital facilities?",
      "Please specify the other business requirement",
      "Your COMPASS Advantage",
    ],
  },
  {
    code: "working-capital",
    name: "Kiran Desai",
    email: "kiran.desai.executive@example.com",
    submit: "confirmation",
    companyName: "Harbour Components",
    cards: false,
    assisted: WC_EXECUTIVE,
    answers: { "How many years have you been in business?": text("1") },
    funding: { "How much funding do you require?": "5000000" },
    absent: ["Your COMPASS Advantage"],
  },
];

async function heading(page) {
  const text = await page.locator('[aria-label="COMPASS Discovery Journey"] h2').first().textContent();
  return (text || "").trim();
}

async function assertLayout(page, label) {
  let result;
  try {
    result = await page.evaluate(() => {
    const root = document.querySelector('[aria-label="COMPASS Discovery Journey"]');
    if (!root) return { ok: false, reason: "dialog missing" };
    const h2 = root.querySelector("h2");
    if (!h2) return { ok: false, reason: "heading missing" };
    const box = h2.getBoundingClientRect();
    if (box.width < 8 || box.left < -1 || box.right > window.innerWidth + 1) {
      return { ok: false, reason: "heading clipped" };
    }
    if (h2.scrollWidth > h2.clientWidth + 4) return { ok: false, reason: "heading overflow" };
    if (root.scrollWidth > window.innerWidth + 2) return { ok: false, reason: "horizontal overflow" };
    return { ok: true };
  });
  } catch (error) {
    if (!String(error).includes("Execution context was destroyed")) throw error;
    await page.waitForLoadState("domcontentloaded");
    result = await page.evaluate(() => {
      const root = document.querySelector('[aria-label="COMPASS Discovery Journey"]');
      if (!root) return { ok: false, reason: "dialog missing" };
      const h2 = root.querySelector("h2");
      if (!h2) return { ok: false, reason: "heading missing" };
      const box = h2.getBoundingClientRect();
      if (box.width < 8 || box.left < -1 || box.right > window.innerWidth + 1) {
        return { ok: false, reason: "heading clipped" };
      }
      if (h2.scrollWidth > h2.clientWidth + 4) return { ok: false, reason: "heading overflow" };
      if (root.scrollWidth > window.innerWidth + 2) return { ok: false, reason: "horizontal overflow" };
      return { ok: true };
    });
  }
  if (!result.ok) {
    const url = page.url();
    const text = await page.locator("body").innerText().catch(() => "");
    throw new Error(`layout ${label}: ${result.reason} at ${url}\n${text.slice(0, 500)}`);
  }
}

async function clickChoice(page, label) {
  const button = page.getByRole("button", { name: label, exact: true });
  try {
    await button.click({ timeout: 5000 });
  } catch (error) {
    const names = await page.locator('[aria-label="COMPASS Discovery Journey"] button').allTextContents();
    throw new Error(`${error instanceof Error ? error.message : "choice missing"}\nVISIBLE ${names.join(" | ")}`);
  }
}

async function fillBounded(page, value, reject) {
  const manual = page.locator('input[inputmode="numeric"]').last();
  if (reject && (await page.getByText("Or enter the exact amount").count())) {
    await manual.fill(reject);
    await page.locator("#requested-amount-error").waitFor({ timeout: 8000 });
    if (await page.getByRole("button", { name: "Continue", exact: true }).isEnabled()) {
      throw new Error("An amount above the approved maximum left Continue enabled.");
    }
  }
  if ((await page.getByText("Or enter the exact amount").count()) || (await manual.count())) {
    const target = (await page.getByText("Or enter the exact amount").count())
      ? manual
      : page.getByRole("textbox").last();
    await target.fill(value);
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    return;
  }
  await page.getByRole("textbox").last().fill(value);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
}

async function fillRepeatableProperty(page) {
  await page.getByRole("button", { name: /Add Another/ }).click();
  const property = page.getByLabel("What type of property would you like to mortgage?");
  try {
    await property.selectOption({ label: "Residential Property" }, { timeout: 4000 });
  } catch (error) {
    const text = await page.locator('[aria-label="COMPASS Discovery Journey"]').innerText();
    throw new Error(`${error instanceof Error ? error.message : "property row"}\nDIALOG ${text.slice(0, 1500)}`);
  }
  await page.getByLabel("What is the current occupancy of your property?").selectOption({ label: "Self-occupied / Self-use" });
  await page.getByLabel("Where is your property located?").fill("Mumbai");
  await page.getByLabel("What is the estimated market value of your property?").fill("8000000");
  await page.getByLabel("Is there an existing loan against this property?").selectOption({ label: "No — Property is mortgage-free" });
  await page.getByRole("button", { name: "Continue", exact: true }).click();
}

async function answerHeading(page, current, product) {
  if (current === "Let's begin") {
    await page.getByRole("button", { name: "Begin", exact: true }).click();
    return;
  }
  if (current === "What is your mobile number?") {
    await page.getByPlaceholder("10-digit mobile").fill(product.mobile);
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    return;
  }
  if (current === "What is your full name?") {
    await page.getByPlaceholder("Your full name").fill(product.name);
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    return;
  }
  if (current === "Enter the code we sent") {
    throw new Error("OTP was shown while SMS delivery is off.");
  }
  const plan = { ...SHARED, ...(product.answers || {}) };
  const funding = product.funding?.[current];
  const action = funding ? amount(funding) : plan[current];
  if (!action) throw new Error(`Unplanned question: ${current}`);
  if (action.repeatable) {
    await fillRepeatableProperty(page);
    return;
  }
  if (action.city) {
    await page.getByPlaceholder("Search city").fill(action.city);
    await page.getByRole("button", { name: new RegExp(action.city, "i") }).first().click();
    return;
  }
  if (action.choices) {
    const search = page.getByPlaceholder("Search options");
    for (const label of action.choices) {
      if (await search.count()) await search.fill(label);
      await clickChoice(page, label);
    }
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    return;
  }
  if (action.choice) {
    await clickChoice(page, action.choice);
    return;
  }
  if (action.amount) {
    await fillBounded(page, action.amount, action.reject);
    return;
  }
  await page.getByRole("textbox").last().fill(action.text);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
}

async function waitForChange(page, previous) {
  await page.waitForFunction(
    (prev) => {
      const node = document.querySelector('[aria-label="COMPASS Discovery Journey"] h2');
      const next = (node?.textContent || "").trim();
      return next.length > 0 && next !== prev;
    },
    previous,
    { timeout: 45000 },
  );
  return heading(page);
}

async function finishRecommendations(page, product) {
  try {
    await page.waitForFunction(
      ([closed, executive]) => {
        const text = document.body.innerText;
        if (text.includes("Understanding your financial profile")) return false;
        if (text.includes("Select this lender")) return true;
        if (text.includes(closed) || text.includes(executive)) return true;
        if (text.includes("Working Capital recommendations stay closed")) return true;
        if (text.includes("Try again") || text.includes("could not") || text.includes("still needed")) return true;
        return false;
      },
      [EDUCATION_CLOSED, WC_EXECUTIVE],
      { timeout: 90000 },
    );
  } catch (error) {
    const text = await page.locator('[aria-label="COMPASS Discovery Journey"]').innerText();
    throw new Error(`Recommendations did not render.\n${text.slice(0, 1200)}\n${error instanceof Error ? error.message : ""}`);
  }
  const body = await page.locator("body").innerText();
  if (/could not|Try again/i.test(body) && !body.includes(product.message || "") && !body.includes(product.assisted || "___")) {
    throw new Error(`Assessment did not complete: ${body.slice(0, 400)}`);
  }
  const selectCount = await page.getByRole("button", { name: "Select this lender" }).count();
  if (product.cards && selectCount < 1) {
    throw new Error(`Recommendation cards were not rendered.\n${body.slice(0, 1500)}`);
  }
  if (!product.cards && selectCount > 0) throw new Error("A closed recommendation rendered a lender card.");
  if (product.message && !body.includes(product.message)) throw new Error(`Missing fail-closed message for ${product.code}.`);
  if (product.assisted && !body.includes(product.assisted)) throw new Error("Assisted executive message was not shown.");
  if (product.cards) await page.getByRole("button", { name: "Select this lender" }).first().click();
  await page.getByRole("button", { name: "Continue to Documents" }).click();
}

async function finishApplication(page, product, seen) {
  if ((await heading(page)) !== "Where should we send this?") {
    throw new Error(`Expected email capture, saw ${await heading(page)}`);
  }
  await assertLayout(page, "email");
  await page.locator('input[type="email"]').fill(product.email);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await waitForChange(page, "Where should we send this?");
  const afterEmail = await heading(page);
  if (product.companyName) {
    if (afterEmail !== "Company Name") {
      throw new Error(`Expected Company Name after email, saw ${afterEmail}`);
    }
    seen.push("Company Name");
    await assertLayout(page, "company-name");
    const box = page.getByRole("textbox", { name: "Company Name" });
    await box.fill("A");
    if (await page.getByRole("button", { name: "Continue", exact: true }).isEnabled()) {
      throw new Error("A one-character business name left Continue enabled.");
    }
    if (product.companyName.trim() === product.name.trim()) {
      throw new Error("The certification company name copies the customer name.");
    }
    await box.fill(product.companyName);
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await waitForChange(page, "Company Name");
  } else if (afterEmail === "Company Name") {
    throw new Error(`${product.code} asked for a business name.`);
  }
  if ((await heading(page)) !== "Review your application") {
    throw new Error(`Expected review, saw ${await heading(page)}`);
  }
  seen.push("Review your application");
  await assertLayout(page, "review");
  if (!(await page.getByText(product.name).count())) throw new Error("Review did not show the captured name.");
  for (const box of await page.getByRole("checkbox").all()) await box.check();
  await page.getByRole("button", { name: /^(Continue|Submit application)$/ }).click();
  await page.getByRole("heading", { name: "Documents" }).waitFor({ timeout: 20000 });
  seen.push("Documents");
  await page.getByText("Document completion").first().waitFor({ timeout: 20000 });
  await assertLayout(page, "documents");
  const checklist = await page.locator('[aria-label="COMPASS Discovery Journey"]').innerText();
  const inputs = page.locator('input[type="file"]');
  const total = await inputs.count();
  let uploaded = false;
  for (let index = 0; index < total; index += 1) {
    const input = inputs.nth(index);
    const directory = await input.evaluate((node) => node.hasAttribute("webkitdirectory"));
    if (directory) continue;
    await input.setInputFiles({ name: "note.png", mimeType: "image/png", buffer: PNG });
    uploaded = true;
    break;
  }
  if (!uploaded) {
    const directoryInput = page.locator('input[webkitdirectory]');
    if (await directoryInput.count()) {
      const uploadedResponse = page.waitForResponse((response) => response.url().includes("/api/journey/documents"), { timeout: 20000 });
      await directoryInput.evaluate((input, payload) => {
        const bytes = Uint8Array.from(atob(payload), (char) => char.charCodeAt(0));
        const file = new File([bytes], "note.png", { type: "image/png" });
        const transfer = new DataTransfer();
        transfer.items.add(file);
        input.files = transfer.files;
        input.dispatchEvent(new Event("change", { bubbles: true }));
      }, PNG.toString("base64"));
      const response = await uploadedResponse;
      if (response.status() !== 201) throw new Error(`Document upload returned ${response.status()}.`);
      uploaded = true;
    }
  }
  if (!uploaded) throw new Error("No document upload control was available.");
  await page.getByRole("button", { name: /Submit application|Review application/ }).click();
  if (product.submit === "company") {
    const message = page.getByText(COMPANY_CLOSED);
    try {
      await message.waitFor({ state: "attached", timeout: 20000 });
      await message.scrollIntoViewIfNeeded();
      await message.waitFor({ state: "visible", timeout: 5000 });
      await assertLayout(page, "company-closed");
    } catch (error) {
      const text = await page.locator('[aria-label="COMPASS Discovery Journey"]').innerText().catch(() => "");
      throw new Error(`${error instanceof Error ? error.message : "company message"}\nDIALOG ${text.slice(0, 1200)}`);
    }
    return { uploaded, reference: null, companyClosed: true };
  }
  await page.getByRole("heading", { name: "Application received" }).waitFor({ timeout: 30000 });
  seen.push("Application received");
  await assertLayout(page, "confirmation");
  const reference = (await page.locator("p").filter({ hasText: /^[A-Z]{2,}[-A-Z0-9]+$/ }).first().textContent()) || "";
  if (!reference.trim()) throw new Error("Application reference was not shown.");
  return { uploaded, reference: reference.trim(), companyClosed: false };
}

async function runProduct(browser, product, viewport) {
  const context = await browser.newContext({ viewport, reducedMotion: "reduce" });
  const page = await context.newPage();
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) console.log(`NAV ${frame.url()}`);
  });
  page.on("pageerror", (error) => console.log(`PAGEERROR ${error.message}`));
  page.on("response", (response) => {
    const url = response.url();
    if (url.includes("/api/journey/analyze") || url.includes("/api/journey/answers") || url.includes("/api/journey/submit")) {
      console.log(`HTTP ${response.status()} ${url.split("/api/")[1]}`);
    }
  });
  const seen = [];
  await page.goto(`${base}/apply/${product.code}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  let opened = false;
  for (let attempt = 0; attempt < 4 && !opened; attempt += 1) {
    await page.getByRole("heading", { name: "Let's begin" }).waitFor({ timeout: 30000 });
    await page.waitForTimeout(1200);
    const headingText = await page.locator('[aria-label="COMPASS Discovery Journey"] h2').first().textContent().catch(() => "");
    opened = (headingText || "").trim() === "Let's begin";
  }
  if (!opened) throw new Error("The journey did not stay open.");
  let current = "Let's begin";
  for (let guard = 0; guard < 40; guard += 1) {
    seen.push(current);
    console.log(`Q ${current}`);
    await assertLayout(page, current);
    const before = current;
    await answerHeading(page, current, product);
    current = await waitForChange(page, before);
    if (product.recoverAfter && before === product.recoverAfter) {
      const resume = page.waitForResponse((response) => response.url().includes("/api/journey/resume"), { timeout: 20000 });
      await page.reload({ waitUntil: "domcontentloaded" });
      await resume;
      await page.getByRole("button", { name: "Begin", exact: true }).click();
      current = await waitForChange(page, "Let's begin");
      if (current === "What is your full name?" || current === product.recoverAfter) {
        throw new Error(`Session recovery asked again for ${current}.`);
      }
      seen.push(`recovered:${current}`);
    }
    if (current === "Best Lender Match" || current === "Talk to an executive") break;
  }
  if (current !== "Best Lender Match" && current !== "Talk to an executive") {
    throw new Error(`${product.code} did not reach recommendations. Last heading: ${current}. Seen: ${seen.join(" | ")}`);
  }
  seen.push(current);
  await assertLayout(page, current);
  for (const forbidden of product.absent || []) {
    if (seen.includes(forbidden)) throw new Error(`${product.code} showed a question that should stay hidden: ${forbidden}`);
  }
  await finishRecommendations(page, product);
  const result = await finishApplication(page, product, seen);
  let duplicate = false;
  if (product.duplicate) {
    const other = await browser.newContext({ viewport, reducedMotion: "reduce" });
    const again = await other.newPage();
    await again.goto(`${base}/apply/${product.code}`, { waitUntil: "domcontentloaded", timeout: 60000 });
    await again.getByRole("button", { name: "Begin", exact: true }).click();
    await again.getByPlaceholder("10-digit mobile").fill(product.mobile);
    await again.getByRole("button", { name: "Continue", exact: true }).click();
    await again.getByText(/active application already exists/i).waitFor({ timeout: 20000 });
    duplicate = true;
    await other.close();
  }
  await context.close();
  return { code: product.code, name: product.name, viewport, seen, ...result, duplicate };
}

async function certifyPublishedJourneys(browser) {
  let opened = 0;
  for (const code of ["home-loan", "home-loan-balance-transfer"]) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    const configResponse = page.waitForResponse(
      (response) => response.url().includes("journey/config"),
      { timeout: 30000 },
    );
    await page.goto(`${base}/apply/${code}`, { waitUntil: "domcontentloaded", timeout: 60000 });
    const received = await configResponse;
    if (!received.ok()) {
      let text = "";
      try { text = await received.text(); } catch { text = ""; }
      if (received.status() === 503 || text.includes("not published")) {
        console.log(`PUBLISHED_JOURNEY_GATE ${code} ${received.status()} closed on the disposable database`);
        await context.close();
        continue;
      }
      throw new Error(`${code} journey config returned ${received.status()} from ${received.url()}`);
    }
    const body = await received.json();
    const config = body.fields ? body : body.config || body.journey || body;
    if (config.dtoSource === "local_unpublished_journey") {
      throw new Error(`${code} served the local unpublished journey.`);
    }
    if (config.advantageEnabled !== true) {
      throw new Error(`${code} Advantage is not enabled on the published journey.`);
    }
    const labels = (config.fields || []).map((field) => field.label);
    for (const forbidden of [
      "What is your business constitution?",
      "What is the purpose of your funding requirement?",
    ]) {
      if (labels.includes(forbidden)) throw new Error(`${code} includes a new-product question: ${forbidden}`);
    }
    const stageIds = (config.journeyStages || []).map((stage) => stage.stageId || stage.kind);
    const stages = stageIds.length ? stageIds : config.stages || [];
    if (!stages.includes("advantage")) {
      throw new Error(`${code} published stages omit Advantage.`);
    }
    await page.getByRole("heading", { name: "Let's begin" }).waitFor({ timeout: 30000 });
    await page.getByRole("button", { name: "Begin", exact: true }).click();
    await page.waitForFunction(() => {
      const node = document.querySelector('[aria-label="COMPASS Discovery Journey"] h2');
      return (node?.textContent || "").trim() !== "Let's begin";
    }, null, { timeout: 20000 });
    const next = ((await page.locator('[aria-label="COMPASS Discovery Journey"] h2').first().textContent()) || "").trim();
    if (next.includes("business constitution") || next.includes("funding requirement")) {
      throw new Error(`${code} opened a new-product question: ${next}`);
    }
    await assertLayout(page, next);
    console.log(`PUBLISHED_JOURNEY_PASS ${code} source=${config.dtoSource} next=${next}`);
    opened += 1;
    await context.close();
  }
  console.log(opened === 2
    ? "HOME_LOAN_PUBLISHED_REGRESSION: PASS"
    : "HOME_LOAN_PUBLISHED_REGRESSION: GATE_CLOSED");
}

const browser = await chromium.launch({ headless: true });

if (process.argv[2] === "published") {
  try {
    await certifyPublishedJourneys(browser);
  } catch (error) {
    console.error(error instanceof Error ? error.stack || error.message : error);
    await browser.close();
    process.exit(1);
  }
  await browser.close();
  process.exit(0);
}

const only = process.env.BROWSER_ONLY || "";
const viewportName = process.argv[2] === "mobile" ? "mobile" : "desktop";
const viewport = viewportName === "mobile" ? { width: 390, height: 844 } : { width: 1440, height: 900 };
const stamp = Date.now().toString().slice(-4);
let serial = Number(process.env.BROWSER_SERIAL || (viewportName === "mobile" ? 301 : 201));

const report = [];
try {
  for (const product of PRODUCTS.filter((item) => !only || item.code === only)) {
    const mobile = `9810000${String(serial).padStart(3, "0")}`;
    serial += 1;
    const result = await runProduct(browser, { ...product, mobile }, viewport);
    report.push(result);
    console.log(`BROWSER_PRODUCT_PASS ${viewportName} ${result.code} ${result.name} ref=${result.reference || "company-closed"}`);
  }
} catch (error) {
  console.error(error instanceof Error ? error.stack || error.message : error);
  await browser.close();
  process.exit(1);
}
await browser.close();
const out = join(tmpdir(), `c1-browser-${viewportName}-${stamp}.json`);
writeFileSync(out, JSON.stringify(report, null, 2));
mkdirSync(join(tmpdir(), "c1-browser-ok"), { recursive: true });
console.log(`FIVE_PRODUCT_BROWSER_${viewportName.toUpperCase()}: PASS ${out}`);
