#!/usr/bin/env node
// Capture every shot of a plan in normal and forced colors modes, and record what changed.
//
//   node capture.mjs <plan.json> <out-dir> [label]
//
// Run it from a folder where Playwright (`playwright`, `playwright-core`, `@playwright/test`)
// or Puppeteer (`puppeteer`, `puppeteer-core`) is installed: the project, or a temporary folder.
// label defaults to "before"; use "after" once fixes are in. Output:
// <out-dir>/<label>/<mode>/<shot>.png and <out-dir>/<label>/manifest.json; compare.mjs turns them into a report.
// The plan format is described in references/capture.md.

import { createRequire } from "node:module";
import { pathToFileURL, fileURLToPath } from "node:url";
import fs from "node:fs/promises";
import path from "node:path";

const [planPath, outRoot, label = "before"] = process.argv.slice(2);
if (!planPath || !outRoot) {
  console.error("Usage: node capture.mjs <plan.json> <out-dir> [label]");
  process.exit(1);
}

const DEFAULT_MODES = [
  { name: "normal", forcedColors: "none", colorScheme: "light" },
  { name: "forced-dark", forcedColors: "active", colorScheme: "dark" },
  { name: "forced-light", forcedColors: "active", colorScheme: "light" },
];

const req = createRequire(path.join(process.cwd(), "noop.js"));
async function importFirst(names) {
  for (const name of names) {
    try {
      return await import(pathToFileURL(req.resolve(name)).href);
    } catch {}
  }
  return null;
}

async function tryLaunch(attempts, launch) {
  let lastError;
  for (const options of attempts) {
    try {
      return await launch(options);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

function launchAttempts(browser = {}) {
  if (browser.executablePath) return [{ executablePath: browser.executablePath }];
  if (browser.channel) return [{ channel: browser.channel }];
  return [{}, { channel: "chrome" }, { channel: "msedge" }];
}

const viewportOf = (plan) => plan.viewport ?? { width: 1024, height: 768 };

// Both drivers expose the same small surface: newPage(mode) returns a page with the actions below.
// A screenshot's clip is in viewport coordinates and must lie inside the viewport: capturing beyond it
// (Playwright's fullPage, Puppeteer's captureBeyondViewport) makes Chromium drop the forced colors emulation.
async function playwrightDriver(plan) {
  const mod = await importFirst(["playwright", "playwright-core", "@playwright/test"]);
  const chromium = mod && (mod.chromium ?? mod.default?.chromium);
  if (!chromium) return null;
  const browser = await tryLaunch(launchAttempts(plan.browser), (o) => chromium.launch({ headless: true, ...o }));
  return {
    name: `Playwright, ${browser.version()}`,
    close: () => browser.close(),
    async newPage(mode) {
      const context = await browser.newContext({
        viewport: viewportOf(plan),
        deviceScaleFactor: plan.deviceScaleFactor ?? 2,
        forcedColors: mode.forcedColors ?? "none",
        colorScheme: mode.colorScheme ?? "light",
        reducedMotion: "reduce",
        bypassCSP: true,
      });
      if (mode.initScript) await context.addInitScript(mode.initScript);
      const page = await context.newPage();
      const first = (s) => page.locator(s).first();
      return {
        goto: (url) => page.goto(url, { waitUntil: "load" }),
        waitFor: (s) => first(s).waitFor(),
        click: (s) => first(s).click(),
        hover: (s) => first(s).hover(),
        focus: (s) => first(s).focus(),
        check: (s) => first(s).check(),
        press: (key) => page.keyboard.press(key),
        wait: (ms) => page.waitForTimeout(ms),
        evaluate: (fn, arg) => page.evaluate(fn, arg),
        resize: (size) => page.setViewportSize(size),
        screenshot: (options) => page.screenshot({ ...options, animations: "disabled", caret: "hide" }),
        close: () => context.close(),
      };
    },
  };
}

async function puppeteerDriver(plan) {
  const mod = await importFirst(["puppeteer", "puppeteer-core"]);
  const puppeteer = mod && (mod.default ?? mod);
  if (!puppeteer?.launch) return null;
  // Puppeteer has no msedge channel; pass Edge as browser.executablePath instead.
  const attempts = launchAttempts(plan.browser).filter((o) => o.channel !== "msedge");
  const browser = await tryLaunch(attempts, (o) => puppeteer.launch({ headless: true, ...o }));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  return {
    name: `Puppeteer, ${await browser.version()}`,
    close: () => browser.close(),
    async newPage(mode) {
      const context = await browser.createBrowserContext();
      const page = await context.newPage();
      const resize = (size) => page.setViewport({ ...size, deviceScaleFactor: plan.deviceScaleFactor ?? 2 });
      await resize(viewportOf(plan));
      await page.setBypassCSP(true);
      // page.emulateMediaFeatures rejects forced-colors, so emulate through CDP.
      const cdp = await page.createCDPSession();
      await cdp.send("Emulation.setEmulatedMedia", {
        features: [
          { name: "forced-colors", value: mode.forcedColors ?? "none" },
          { name: "prefers-color-scheme", value: mode.colorScheme ?? "light" },
          { name: "prefers-reduced-motion", value: "reduce" },
        ],
      });
      if (mode.initScript) await page.evaluateOnNewDocument(mode.initScript);
      return {
        goto: (url) => page.goto(url, { waitUntil: "load" }),
        waitFor: (s) => page.waitForSelector(s),
        click: (s) => page.click(s),
        hover: (s) => page.hover(s),
        focus: (s) => page.focus(s),
        check: (s) => page.$eval(s, (el) => el.checked || el.click()),
        press: (key) => page.keyboard.press(key),
        wait: sleep,
        evaluate: (fn, arg) => page.evaluate(fn, arg),
        resize,
        async screenshot({ path: file, clip }) {
          // Puppeteer has no animations option: stop transitions and hide the caret.
          await page.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation:none!important;caret-color:transparent!important}" });
          // Without captureBeyondViewport, Puppeteer still counts the clip from the top of the document.
          const scroll = clip && (await page.evaluate(() => ({ x: window.scrollX, y: window.scrollY })));
          const inDocument = clip && { ...clip, x: clip.x + scroll.x, y: clip.y + scroll.y };
          const buffer = await page.screenshot({ path: file, captureBeyondViewport: false, ...(clip ? { clip: inDocument } : {}) });
          return Buffer.from(buffer);
        },
        close: () => context.close(),
      };
    },
  };
}

async function loadDriver(plan) {
  const order = plan.driver === "puppeteer" ? [puppeteerDriver, playwrightDriver] : [playwrightDriver, puppeteerDriver];
  for (const make of order) {
    const driver = await make(plan);
    if (driver) return driver;
  }
  throw new Error(`No Playwright or Puppeteer found from ${process.cwd()}`);
}

async function runActions(page, actions = []) {
  for (const a of actions) {
    if (a.click) await page.click(a.click);
    else if (a.hover) await page.hover(a.hover);
    else if (a.focus) await page.focus(a.focus);
    else if (a.check) await page.check(a.check);
    else if (a.press) await page.press(a.press);
    else if (a.waitFor) await page.waitFor(a.waitFor);
    else if (a.wait) await page.wait(a.wait);
    else if (a.eval) await page.evaluate(a.eval);
    else throw new Error(`Unknown action ${JSON.stringify(a)}`);
  }
}

// The element's box plus padding (so outlines and focus rings are included), in viewport coordinates.
async function boxOf(page, selector, padding) {
  const box = await page.evaluate((s) => {
    const r = document.querySelector(s).getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: window.innerWidth, height: window.innerHeight };
  }, selector);
  if (box.right <= box.left || box.bottom <= box.top) throw new Error(`${selector} has no size`);
  return {
    left: Math.floor(box.left - padding),
    top: Math.floor(box.top - padding),
    right: Math.ceil(box.right + padding),
    bottom: Math.ceil(box.bottom + padding),
    viewport: { width: box.width, height: box.height },
  };
}

// Bring the element inside the viewport and return the clip for it. An element that already fits is left
// where it is. Otherwise the page scrolls, and the viewport grows first when the element is too tall for it.
async function clipFor(page, selector, padding, viewport, lastAction) {
  await page.waitFor(selector);
  let box = await boxOf(page, selector, padding);
  const outside = (b) => b.top < 0 || b.left < 0 || b.bottom > b.viewport.height || b.right > b.viewport.width;
  if (outside(box)) {
    const height = box.bottom - box.top;
    if (height > viewport.height) await page.resize({ ...viewport, height });
    await page.evaluate((s) => document.querySelector(s).scrollIntoView({ block: "center", inline: "center", behavior: "instant" }), selector);
    // The mouse stays put while the page moves under it, so point at the element again.
    if (lastAction?.hover) await page.hover(lastAction.hover);
    await page.wait(200);
    box = await boxOf(page, selector, padding);
  }
  const x = Math.max(0, box.left);
  const y = Math.max(0, box.top);
  const clip = { x, y, width: Math.min(box.viewport.width, box.right) - x, height: Math.min(box.viewport.height, box.bottom) - y };
  // Padding may fall off the edge of the page; the element itself may not.
  const cut = box.left + padding < -1 || box.top + padding < -1 || box.right - padding > box.viewport.width + 1 || box.bottom - padding > box.viewport.height + 1;
  if (clip.width <= 0 || clip.height <= 0 || cut) throw new Error(`${selector} doesn't fit in the viewport; set a larger "viewport" in the plan`);
  return clip;
}

// Runs in the page. The media query keeps matching after Chromium drops the emulation, so test a real color.
function colorsAreForced() {
  const probe = document.createElement("i");
  probe.style.cssText = "position:fixed;color:rgb(1,2,3)!important;transition:none!important";
  document.documentElement.append(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();
  return color !== "rgb(1, 2, 3)";
}

const plan = JSON.parse(await fs.readFile(planPath, "utf8"));
const modes = plan.modes ?? DEFAULT_MODES;
const scanSource = await fs.readFile(path.join(path.dirname(fileURLToPath(import.meta.url)), "scan.js"), "utf8");
const outDir = path.join(outRoot, label);

const driver = await loadDriver(plan);
const manifest = {
  label,
  createdAt: new Date().toISOString(),
  browser: driver.name,
  deviceScaleFactor: plan.deviceScaleFactor ?? 2,
  modes,
  shots: [],
};

try {
  for (const mode of modes) {
    await fs.mkdir(path.join(outDir, mode.name), { recursive: true });
    const page = await driver.newPage(mode);

    for (const shot of plan.shots) {
      const entry = { name: shot.name, group: shot.group ?? null, mode: mode.name };
      try {
        await page.resize(viewportOf(plan));
        await page.goto(shot.url ?? plan.url);
        if (plan.waitFor) await page.waitFor(plan.waitFor);
        const actions = [...(mode.actions ?? []), ...(shot.actions ?? [])];
        await runActions(page, actions);
        await page.wait(shot.settle ?? plan.settle ?? 300);
        const file = path.join(outDir, mode.name, `${shot.name}.png`);
        const options = { path: file };
        if (shot.selector) options.clip = await clipFor(page, shot.selector, shot.padding ?? 16, viewportOf(plan), actions.at(-1));
        await page.screenshot(options);
        if (mode.forcedColors === "active" && !(await page.evaluate(colorsAreForced))) {
          throw new Error("The browser dropped the forced colors emulation, so this screenshot shows normal colors");
        }
        entry.file = path.relative(outRoot, file).split(path.sep).join("/");
        if (mode.forcedColors === "active" && shot.scan !== false) {
          entry.scan = await page.evaluate(
            ([src, selector]) => (0, eval)(`${src}\n;forcedColorsScan`)(selector),
            [scanSource, shot.scanRoot ?? shot.selector ?? null]
          );
        }
      } catch (error) {
        entry.error = String(error.message ?? error).split("\n")[0];
      }
      manifest.shots.push(entry);
      console.log(`${label} ${mode.name} ${shot.name}${entry.error ? ` ERROR ${entry.error}` : ""}`);
    }
    await page.close();
  }
} finally {
  await driver.close();
}

await fs.writeFile(path.join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2));
console.log(`Wrote ${path.join(outDir, "manifest.json")} (${driver.name})`);
