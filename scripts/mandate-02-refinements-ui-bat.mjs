import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";

const require = createRequire("C:\\c1-journey-foundation-2026-12-06\\package.json");
const { chromium } = require("./compass/node_modules/playwright");
const BASE = "http://127.0.0.1:3001";
const WIDTHS = [320, 360, 390, 430];
const SHOT_DIR = "C:\\c1-journey-foundation-2026-12-06\\docs\\co-mandate-02\\screenshots";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function measure(page) {
  return page.evaluate(() => {
    const ask = document.querySelector('textarea[aria-label="Ask me anything about your loans"]');
    const send = document.querySelector('button[aria-label="Send question"]');
    const askMe = [...document.querySelectorAll("button")].find((el) => el.textContent?.includes("Ask Me"));
    const option = [...document.querySelectorAll("button")].find((el) =>
      /Salaried|Reduce monthly EMI|Yes, I have existing loans|Obtain additional funding|Self-employed/.test(el.textContent || ""),
    );
    const header = document.querySelector("header");
    const box = (el) => {
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      return {
        top: Math.round(rect.top),
        bottom: Math.round(rect.bottom),
        height: Math.round(rect.height),
        visible: rect.bottom > 0 && rect.top < window.innerHeight && rect.height > 0,
      };
    };
    const askStyle = ask ? getComputedStyle(ask) : null;
    return {
      innerHeight: window.innerHeight,
      innerWidth: window.innerWidth,
      pageScrollHeight: document.documentElement.scrollHeight,
      pageClientHeight: document.documentElement.clientHeight,
      ask: box(ask),
      send: box(send),
      askMe: box(askMe),
      option: box(option),
      header: box(header),
      askHeight: ask ? Math.round(ask.getBoundingClientRect().height) : 0,
      askBorder: askStyle?.borderTopColor || "",
      conversationLabel: Boolean(document.querySelector(".saarathi-workspace-scroll")),
      nestedOptionScroll: [...document.querySelectorAll(".saarathi-workspace-scroll *")].some((el) => {
        const style = getComputedStyle(el);
        return (style.overflowY === "auto" || style.overflowY === "scroll") && el.scrollHeight > el.clientHeight + 1;
      }),
      verticalScrollers: [...document.querySelectorAll("body *")].filter((el) => {
        const style = getComputedStyle(el);
        return (style.overflowY === "auto" || style.overflowY === "scroll") && el.scrollHeight > el.clientHeight + 1;
      }).length,
      optionBorder: option ? getComputedStyle(option).borderTopColor : "",
    };
  });
}

async function waitForReady(page) {
  await page.waitForSelector('textarea[aria-label="Ask me anything about your loans"]', { timeout: 30000 });
  const ready = () => {
    const typing = /\bTyping\b/.test(document.body.innerText);
    const option = [...document.querySelectorAll("button")].some((el) =>
      /Reduce monthly EMI|Salaried|Obtain additional funding|Yes, I have existing loans|Self-employed|No existing loans|Yes, property|I agree that Rupee Catalyst|Do not contact me|Skip/.test(
        el.textContent || "",
      ),
    );
    const field = document.querySelector("textarea:not([aria-label='Ask me anything about your loans'])");
    const report = document.body.innerText.includes("Loan Fitness Check report");
    return !typing && (option || field || report);
  };
  await page.waitForFunction(ready, { timeout: 25000 });
  await page.waitForTimeout(500);
  await page.waitForFunction(ready, { timeout: 25000 });
}

async function assertTyping(page, width) {
  await page.waitForFunction(() => /\bTyping\b/.test(document.body.innerText), { timeout: 4000 }).catch(() => undefined);
  const typing = await page.evaluate(() => {
    const dots = [...document.querySelectorAll(".saarathi-typing-dot")];
    const sizes = dots.map((el) => Math.round(el.getBoundingClientRect().width));
    return {
      label: /\bTyping\b/.test(document.body.innerText),
      oldLabel: document.body.innerText.includes("Saarathi is typing"),
      dots: dots.length,
      minSize: sizes.length ? Math.min(...sizes) : 0,
    };
  });
  assert(typing.label, `${width}: Typing indicator did not appear`);
  assert(!typing.oldLabel, `${width}: old typing copy still present`);
  assert(typing.dots >= 3, `${width}: typing indicator missing three dots`);
  assert(typing.minSize >= 10, `${width}: typing dots are not larger (${typing.minSize})`);
  return typing;
}

async function completeUiPath(page, plan) {
  if (plan.openingText) {
    await page.fill('textarea[aria-label="Ask me anything about your loans"]', plan.openingText);
    await page.click('button[aria-label="Send question"]');
    await waitForReady(page);
  }
  for (let i = 0; i < 28; i += 1) {
    if (await page.getByText("Loan Fitness Check report").count()) break;
    const clickIf = async (name) => {
      const button = page.getByRole("button", { name });
      if (await button.count()) {
        await button.first().click();
        await assertTyping(page, plan.id);
        await waitForReady(page);
        return true;
      }
      return false;
    };
    if (plan.objectiveLabel && (await clickIf(plan.objectiveLabel))) continue;
    if (plan.employmentLabel && (await clickIf(plan.employmentLabel))) continue;
    if (await clickIf(plan.hasExistingLoans ? "Yes, I have existing loans" : "No existing loans")) continue;
    if (await clickIf(plan.hasProperty ? "Yes, property is available" : "No property to offer")) continue;
    const skip = page.getByRole("button", { name: "Skip" });
    if (await skip.count()) {
      await skip.click();
      await waitForReady(page);
      continue;
    }
    const structured = page.locator('.saarathi-workspace-scroll textarea:not([aria-label="Ask me anything about your loans"])');
    if (await structured.count()) {
      const placeholder = (await structured.getAttribute("placeholder")) || "";
      const value = /name/i.test(placeholder)
        ? "Asha Mehta"
        : /mobile/i.test(placeholder)
          ? plan.mobile
          : /email/i.test(placeholder)
            ? "asha.mehta@example.test"
            : /income/i.test(placeholder)
              ? "120000"
              : /funding|amount/i.test(placeholder)
                ? "500000"
                : /lender/i.test(placeholder)
                  ? "Cert Synthetic Bank"
                  : /emi/i.test(placeholder)
                    ? "42000"
                    : /interest|rate/i.test(placeholder)
                      ? "9.4"
                      : /outstanding/i.test(placeholder)
                        ? "4000000"
                        : /tenure/i.test(placeholder)
                          ? "180"
                          : /card/i.test(placeholder)
                            ? "none"
                            : "skip";
      await structured.fill(value);
      await page.getByRole("button", { name: "Send answer" }).click();
      await waitForReady(page);
      continue;
    }
    const consent = page.getByRole("button", { name: "I agree that Rupee Catalyst may contact me about this enquiry." });
    if (await consent.count()) {
      await consent.click();
      await waitForReady(page);
      continue;
    }
    throw new Error(`${plan.id} stuck before report: ${(await page.locator("body").innerText()).slice(0, 240)}`);
  }

  await page.getByText("Loan Fitness Check report").waitFor({ timeout: 20000 });
  const detailsToggle = page.getByRole("button", { name: /^Details/ });
  assert(await detailsToggle.count(), `${plan.id}: Details expander missing`);
  const detailsHidden = await page.evaluate(() => {
    const buttons = [...document.querySelectorAll("button")];
    const details = buttons.find((el) => /^Details/.test(el.textContent || ""));
    return details?.getAttribute("aria-expanded") === "false";
  });
  assert(detailsHidden, `${plan.id}: Details started expanded`);
  const compact = await measure(page);
  assert(compact.pageScrollHeight <= compact.pageClientHeight + 2, `${plan.id}: report forced overall page scroll`);
  assert(compact.ask?.visible && compact.send?.visible && compact.askMe?.visible, `${plan.id}: Ask Me left the viewport on report`);
  assert(compact.askHeight >= 56, `${plan.id}: Ask Me field below 56px on report`);
  const bankerOnReport = await page.getByRole("button", { name: "Banker" }).boundingBox();
  const reportViewport = page.viewportSize();
  assert(
    bankerOnReport && reportViewport && bankerOnReport.y + bankerOnReport.height <= reportViewport.height + 2,
    `${plan.id}: banker action left the viewport on report`,
  );
  await detailsToggle.click();
  assert(await page.getByRole("button", { name: /^Details/ }).getAttribute("aria-expanded") === "true", `${plan.id}: Details did not expand`);
  const body = await page.locator("body").innerText();
  assert(body.includes(plan.handoffLabel), `${plan.id}: handoff ${plan.handoffLabel} missing`);
  assert(!/you are approved|guaranteed approval/i.test(body), `${plan.id}: fabricated approval on report`);
  assert(
    /Continue to /.test(body) || /Published lender/.test(body) || /banker can assist/i.test(body) || body.includes("Recommendations"),
    `${plan.id}: governed recommendation surface missing`,
  );
}

mkdirSync(SHOT_DIR, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true });

try {
  for (const width of WIDTHS) {
    const context = await browser.newContext({
      viewport: { width, height: 740 },
      isMobile: true,
      hasTouch: true,
    });
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    await page.goto(`${BASE}/quick-compare`, { waitUntil: "domcontentloaded" });
    await page.evaluate(() => sessionStorage.removeItem("compass.quick-compare.token"));
    await page.reload({ waitUntil: "domcontentloaded" });
    await waitForReady(page);

    const initial = await measure(page);
    assert(initial.pageScrollHeight <= initial.pageClientHeight + 2, `${width}: page requires overall scroll (${initial.pageScrollHeight}>${initial.pageClientHeight})`);
    assert(initial.ask?.visible, `${width}: Ask Me field is not visible`);
    assert(initial.send?.visible, `${width}: send button is not visible`);
    assert(initial.askMe?.visible, `${width}: Ask Me control is not visible`);
    assert(initial.option?.visible, `${width}: qualification option is not visible ${JSON.stringify(initial.option)}`);
    const banker = await page.getByRole("button", { name: "Banker" }).boundingBox();
    assert(banker && banker.y + banker.height <= 740 + 2, `${width}: banker action is not visible`);
    assert(initial.askHeight >= 56, `${width}: message field is below 56px (${initial.askHeight})`);
    assert(initial.askHeight >= 72, `${width}: message field is not generously sized (${initial.askHeight})`);
    assert(initial.conversationLabel, `${width}: unified conversation workspace missing`);
    assert(!initial.nestedOptionScroll, `${width}: nested option scroller still present`);
    assert(initial.verticalScrollers <= 1, `${width}: more than one vertical scroller (${initial.verticalScrollers})`);
    assert(initial.header?.visible, `${width}: compact header missing`);
    assert(/45,\s*212,\s*191|rgb\(45, 212, 191\)|#2dd4bf/i.test(initial.optionBorder) || initial.optionBorder.includes("45, 212, 191"), `${width}: answer button is not turquoise (${initial.optionBorder})`);

    await page.locator('textarea[aria-label="Ask me anything about your loans"]').focus();
    const afterFocus = await measure(page);
    assert(afterFocus.ask?.visible && afterFocus.send?.visible, `${width}: composer left the viewport when focused`);

    const option = page.getByRole("button", { name: /Obtain additional funding|Reduce monthly EMI|Salaried/ }).first();
    await option.click();
    const typingVisible = await assertTyping(page, width);
    await waitForReady(page);

    for (let i = 0; i < 6; i += 1) {
      await page.fill('textarea[aria-label="Ask me anything about your loans"]', `Please continue with my loan fitness check ${i + 1}. I am reviewing Home Loan options.`);
      await page.click('button[aria-label="Send question"]');
      await waitForReady(page);
    }
    const afterLong = await measure(page);
    assert(afterLong.pageScrollHeight <= afterLong.pageClientHeight + 2, `${width}: long conversation forced page scroll`);
    assert(afterLong.ask?.visible && afterLong.send?.visible, `${width}: composer left the viewport after a long conversation`);
    const bankerAfterLong = await page.getByRole("button", { name: "Banker" }).boundingBox();
    const viewport = page.viewportSize();
    assert(
      bankerAfterLong && viewport && bankerAfterLong.y + bankerAfterLong.height <= viewport.height + 2,
      `${width}: banker action left the viewport after a long conversation`,
    );

    await page.fill('textarea[aria-label="Ask me anything about your loans"]', "Who won the cricket match?");
    await page.click('button[aria-label="Send question"]');
    await waitForReady(page);
    const refusal = await page.evaluate(() => document.body.innerText);
    assert(
      refusal.includes("I specialise in loans and financing solutions. This query falls outside my area of expertise."),
      `${width}: refusal sentence missing`,
    );
    const afterRefusal = await measure(page);
    assert(afterRefusal.ask?.visible && afterRefusal.send?.visible, `${width}: composer hidden after refusal`);
    const refusalCard = await page.evaluate(() => {
      const card = [...document.querySelectorAll(".saarathi-workspace-scroll p, .saarathi-workspace-scroll div")].find((el) =>
        (el.textContent || "").includes("This query falls outside my area of expertise."),
      );
      if (!card) return null;
      return {
        text: card.textContent || "",
        clipped: card.scrollHeight > card.clientHeight + 1,
      };
    });
    assert(refusalCard && !refusalCard.clipped, `${width}: refusal text was clipped in the active question`);

    await page.screenshot({ path: `${SHOT_DIR}\\m02-${width}.png`, fullPage: false });
    console.log(`PASS mobile-${width} askHeight=${initial.askHeight} typingDots=${typingVisible.dots} pageScroll=${initial.pageScrollHeight}/${initial.pageClientHeight}`);
    await context.close();
  }

  const memoryContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const memoryPage = await memoryContext.newPage();
  await memoryPage.goto(`${BASE}/quick-compare`, { waitUntil: "domcontentloaded" });
  await memoryPage.evaluate(() => sessionStorage.removeItem("compass.quick-compare.token"));
  await memoryPage.reload({ waitUntil: "domcontentloaded" });
  await waitForReady(memoryPage);
  await memoryPage.getByRole("button", { name: "Obtain additional funding" }).click();
  await waitForReady(memoryPage);
  await memoryPage.fill('textarea[aria-label="Ask me anything about your loans"]', "I am salaried");
  await memoryPage.click('button[aria-label="Send question"]');
  await waitForReady(memoryPage);
  const memoryState = await memoryPage.evaluate(() => {
    const pane = document.querySelector(".saarathi-workspace-scroll");
    const buttons = [...document.querySelectorAll(".saarathi-workspace-scroll button")].map((el) => (el.textContent || "").trim());
    return {
      text: pane?.innerText || "",
      employmentActive: buttons.includes("Salaried") || buttons.includes("Self-employed"),
    };
  });
  assert(/May I know your name/i.test(memoryState.text), `memory skip did not ask for name: ${memoryState.text.slice(0, 200)}`);
  assert(!memoryState.employmentActive, "employment question was repeated after salaried answer");
  console.log("PASS memory-skip-ui name question after salaried answer");
  await memoryContext.close();

  const plans = [
    { id: "personal-loan", objectiveLabel: "Obtain additional funding", employmentLabel: "Salaried", hasExistingLoans: false, hasProperty: false, mobile: "9876501401", handoffLabel: "Continue to Personal Loan" },
    { id: "home-loan-bt", objectiveLabel: "Reduce monthly EMI", employmentLabel: "Salaried", hasExistingLoans: true, hasProperty: true, mobile: "9876501402", handoffLabel: "Continue to Home Loan Balance Transfer" },
    { id: "lap", objectiveLabel: "Obtain additional funding", employmentLabel: "Salaried", hasExistingLoans: false, hasProperty: true, mobile: "9876501403", handoffLabel: "Continue to Loan Against Property" },
    { id: "business-loan", objectiveLabel: "Obtain additional funding", employmentLabel: "Self-employed", hasExistingLoans: false, hasProperty: false, mobile: "9876501404", handoffLabel: "Continue to Unsecured Business Loan" },
    { id: "home-loan", openingText: "I need a home loan", objectiveLabel: "Obtain additional funding", employmentLabel: "Salaried", hasExistingLoans: false, hasProperty: false, mobile: "9876501405", handoffLabel: "Continue to Home Loan" },
  ];

  for (const plan of plans) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    await page.goto(`${BASE}/quick-compare`, { waitUntil: "domcontentloaded" });
    await page.evaluate(() => sessionStorage.removeItem("compass.quick-compare.token"));
    await page.reload({ waitUntil: "domcontentloaded" });
    await waitForReady(page);
    await completeUiPath(page, plan);
    await page.screenshot({ path: `${SHOT_DIR}\\m02-390-${plan.id}-report.png`, fullPage: false });
    console.log(`PASS five-product-ui ${plan.id}`);
    await context.close();
  }

  const personal = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await personal.newPage();
  await page.goto(`${BASE}/quick-compare`, { waitUntil: "domcontentloaded" });
  await page.evaluate(() => sessionStorage.removeItem("compass.quick-compare.token"));
  await page.reload({ waitUntil: "domcontentloaded" });
  await waitForReady(page);
  await completeUiPath(page, plans[0]);
  await page.getByRole("link", { name: /Continue to Personal Loan/ }).click();
  await page.waitForURL(/apply\/personal-loan/, { timeout: 20000 });
  await page.waitForFunction(() => !document.querySelector(".animate-pulse") && document.body.innerText.length > 40, { timeout: 20000 });
  await page.screenshot({ path: `${SHOT_DIR}\\m02-390-handoff.png` });
  console.log("PASS report-cards-and-handoff personal-loan");
  await personal.close();

  const desktop = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const desktopPage = await desktop.newPage();
  desktopPage.setDefaultTimeout(40000);
  await desktopPage.goto(`${BASE}/quick-compare`, { waitUntil: "domcontentloaded" });
  await desktopPage.evaluate(() => sessionStorage.removeItem("compass.quick-compare.token"));
  await desktopPage.reload({ waitUntil: "domcontentloaded" });
  await waitForReady(desktopPage);
  const desktopState = await desktopPage.evaluate(() => ({
    brand: document.body.innerText.includes("LOAN FITNESS CHECK"),
    title: document.body.innerText.includes("Your Loan Specialist"),
    ask: Boolean(document.querySelector('textarea[aria-label="Ask me anything about your loans"]')),
  }));
  assert(desktopState.brand && desktopState.title && desktopState.ask, "desktop branding or composer missing");
  console.log("PASS desktop-1280 branding and composer preserved");
  await desktop.close();
} catch (error) {
  console.error(`FAIL ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
} finally {
  await browser.close();
}
