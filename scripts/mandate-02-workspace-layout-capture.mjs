/**
 * Isolated Saarathi workspace layout capture. Loopback only. No secrets.
 */
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";

const require = createRequire("C:\\c1-journey-foundation-2026-12-06\\package.json");
const { chromium } = require("./compass/node_modules/playwright");
const BASE = "http://127.0.0.1:3001";
if (!BASE.startsWith("http://127.0.0.1:")) throw new Error("Refusing non-loopback capture.");

const SHOT_DIR = "C:\\c1-journey-foundation-2026-12-06\\docs\\co-mandate-02\\screenshots";
mkdirSync(SHOT_DIR, { recursive: true });

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function waitForReady(page) {
  await page.waitForSelector('textarea[aria-label="Ask me anything about your loans"]', { timeout: 30000 });
  await page.waitForFunction(() => {
    const typing = /\bTyping\b/.test(document.body.innerText);
    const option = [...document.querySelectorAll("button")].some((el) =>
      /Obtain additional funding|Reduce monthly EMI|Check whether keeping my current loan is better/.test(el.textContent || ""),
    );
    return !typing && option;
  }, { timeout: 25000 });
  await page.waitForFunction(() => {
    const pane = document.querySelector(".saarathi-workspace-scroll");
    const last = [...document.querySelectorAll("button")].find((el) =>
      /Check whether keeping my current loan is better/.test(el.textContent || ""),
    );
    if (!pane || !last) return false;
    const paneBox = pane.getBoundingClientRect();
    const lastBox = last.getBoundingClientRect();
    return lastBox.bottom <= paneBox.bottom + 1 && lastBox.top >= paneBox.top - 1 && lastBox.height > 0;
  }, { timeout: 8000 });
}

async function inspect(page, shotMobile) {
  return page.evaluate((mobile) => {
    const pane = document.querySelector(".saarathi-workspace-scroll");
    const ask = document.querySelector('textarea[aria-label="Ask me anything about your loans"]');
    const askMe = [...document.querySelectorAll("button")].find((el) => (el.textContent || "").includes("Ask Me"));
    const actionLabels = mobile
      ? ["Banker", "Callback", "Message", "Resume"]
      : ["Talk to an investment banker", "Request a callback", "Leave a message", "Resume"];
    const actions = actionLabels.map((label) => {
      const el = [...document.querySelectorAll("button")].find((btn) => (btn.textContent || "").includes(label));
      if (!el) return { label, visible: false };
      const rect = el.getBoundingClientRect();
      return {
        label,
        visible: rect.width > 0 && rect.height > 0 && rect.top >= 0 && rect.bottom <= window.innerHeight + 1 && rect.left >= 0 && rect.right <= window.innerWidth + 1,
      };
    });
    const options = [...document.querySelectorAll("button")].filter((el) =>
      /Obtain additional funding|Reduce monthly EMI|Improve monthly cash flow|Consolidate existing obligations|Explore a balance transfer|Reduce existing interest rates|Check whether keeping my current loan is better/.test(el.textContent || ""),
    );
    const question = [...document.querySelectorAll(".saarathi-workspace-scroll p, .saarathi-workspace-scroll div")].find((el) =>
      /What would you like to improve first|Welcome to Loan Fitness Check/.test(el.textContent || ""),
    );
    const nested = pane
      ? [...pane.querySelectorAll("*")].filter((el) => {
          const style = getComputedStyle(el);
          return style.overflowY === "auto" || style.overflowY === "scroll";
        })
      : [];
    const verticalScrollers = [...document.querySelectorAll("html, body, body *")].filter((el) => {
      const style = getComputedStyle(el);
      const overflowY = style.overflowY;
      return (overflowY === "auto" || overflowY === "scroll") && el.scrollHeight > el.clientHeight + 1;
    });
    const box = (el) => {
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      return {
        top: Math.round(rect.top),
        bottom: Math.round(rect.bottom),
        visible: rect.bottom > 0 && rect.top < window.innerHeight && rect.height > 0,
        clipped: el.scrollHeight > el.clientHeight + 1 && getComputedStyle(el).overflowY !== "visible",
      };
    };
    return {
      pane: Boolean(pane),
      nestedCount: nested.length,
      verticalScrollers: verticalScrollers.map((el) => el.className || el.tagName),
      optionCount: options.length,
      optionsVisible: options.every((el) => {
        const rect = el.getBoundingClientRect();
        const paneBox = pane?.getBoundingClientRect();
        return Boolean(paneBox && rect.height > 0 && rect.bottom <= paneBox.bottom + 1 && rect.top >= paneBox.top - 1);
      }),
      optionsClipped: options.some((el) => el.scrollWidth > el.clientWidth + 1),
      questionVisible: Boolean(box(question)?.visible),
      askVisible: Boolean(box(ask)?.visible),
      askMeVisible: Boolean(box(askMe)?.visible),
      actions,
      pageScroll: document.documentElement.scrollHeight > document.documentElement.clientHeight + 2,
      paneOverflowY: pane ? getComputedStyle(pane).overflowY : "",
      scrollbarWidth: pane ? getComputedStyle(pane).scrollbarWidth : "",
    };
  }, shotMobile);
}

const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const shots = [
    { name: "workspace-desktop-1280", width: 1280, height: 800, mobile: false },
    { name: "workspace-mobile-390", width: 390, height: 844, mobile: true },
  ];
  for (const shot of shots) {
    const context = await browser.newContext({
      viewport: { width: shot.width, height: shot.height },
      isMobile: shot.mobile,
      hasTouch: shot.mobile,
    });
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    await page.goto(`${BASE}/quick-compare`, { waitUntil: "domcontentloaded" });
    await page.evaluate(() => sessionStorage.removeItem("compass.quick-compare.token"));
    await page.reload({ waitUntil: "domcontentloaded" });
    await waitForReady(page);
    await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
    const state = await inspect(page, shot.mobile);
    assert(state.pane, `${shot.name}: conversation pane missing`);
    assert(state.nestedCount === 0, `${shot.name}: nested scroll container still present`);
    assert(state.verticalScrollers.length <= 1, `${shot.name}: extra vertical scrollers ${state.verticalScrollers.join(",")}`);
    assert(state.optionCount >= 6, `${shot.name}: response options missing (${state.optionCount})`);
    assert(state.optionsVisible, `${shot.name}: response options not fully visible`);
    assert(!state.optionsClipped, `${shot.name}: response option text clipped`);
    assert(state.questionVisible, `${shot.name}: latest question not visible`);
    assert(state.askVisible && state.askMeVisible, `${shot.name}: Ask Me composer left the viewport`);
    assert(state.actions.every((action) => action.visible), `${shot.name}: customer actions clipped ${JSON.stringify(state.actions)}`);
    assert(!state.pageScroll, `${shot.name}: page itself scrolls`);
    await page.screenshot({ path: `${SHOT_DIR}\\${shot.name}.png`, fullPage: false });
    console.log(`PASS ${shot.name} options=${state.optionCount} scrollers=${state.verticalScrollers.length} nested=${state.nestedCount}`);
    await page.getByRole("button", { name: "Reduce monthly EMI" }).click();
    await page.getByRole("button", { name: "Salaried" }).waitFor({ timeout: 25000 });
    await page.waitForFunction(() => {
      const pane = document.querySelector(".saarathi-workspace-scroll");
      const salaried = [...document.querySelectorAll("button")].find((el) => (el.textContent || "").trim() === "Salaried");
      const self = [...document.querySelectorAll("button")].find((el) => /Self-employed/.test(el.textContent || ""));
      const ask = document.querySelector('textarea[aria-label="Ask me anything about your loans"]');
      if (!pane || !salaried || !self || !ask) return false;
      const paneBox = pane.getBoundingClientRect();
      const inPane = (el) => {
        const box = el.getBoundingClientRect();
        return box.bottom <= paneBox.bottom + 1 && box.top >= paneBox.top - 1 && box.height > 0;
      };
      return /Are you salaried or self-employed/.test(pane.textContent || "") && inPane(salaried) && inPane(self) && ask.getBoundingClientRect().bottom <= window.innerHeight + 1;
    }, { timeout: 8000 });
    const nextName = shot.mobile ? "workspace-mobile-390-next-question" : "workspace-desktop-1280-next-question";
    await page.screenshot({ path: `${SHOT_DIR}\\${nextName}.png`, fullPage: false });
    console.log(`PASS ${nextName}`);
    await context.close();
  }
} catch (error) {
  console.error(`FAIL ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
} finally {
  await browser.close();
}
