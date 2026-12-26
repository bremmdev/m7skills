#!/usr/bin/env node
// Tests skip links the way someone with only a keyboard uses them: opens each page in Chromium, presses Tab through
// the whole page, and presses Enter and Tab on every skip link. Prints the findings and writes result.json and
// screenshots.
//
//   node check-skip-links.mjs <url> [<url> ...] --out <dir>
//   node check-skip-links.mjs <plan.json> --out <dir>
//
// Run it from a folder where Playwright (`playwright`, `playwright-core`, `@playwright/test`) or Puppeteer
// (`puppeteer`, `puppeteer-core`) is installed: the project, or a temporary folder. Keep <dir> outside the repository.
// The plan format and the output are described in references/testing.md, the checks in references/checks.md.

import { createRequire } from "node:module";
import { pathToFileURL, fileURLToPath } from "node:url";
import fs from "node:fs/promises";
import path from "node:path";

const args = process.argv.slice(2);
const at = args.indexOf("--out");
const outDir = at > -1 ? args[at + 1] : null;
const inputs = args.filter((arg, i) => !arg.startsWith("--") && i !== at + 1 || (at === -1 && !arg.startsWith("--")));
if (!inputs.length || !outDir) {
  console.error("Usage: node check-skip-links.mjs <url> [<url> ...] --out <dir>\n       node check-skip-links.mjs <plan.json> --out <dir>");
  process.exit(1);
}
const plan = /^https?:/.test(inputs[0]) ? { pages: inputs.map((url) => ({ url })) } : JSON.parse(await fs.readFile(inputs[0], "utf8"));
const source = await fs.readFile(path.join(path.dirname(fileURLToPath(import.meta.url)), "skip-links.js"), "utf8");
// 320 by 256 is a window of 1280 by 1024 at 400% zoom
const viewports = plan.viewports ?? [{ width: 1280, height: 800 }, { width: 320, height: 256 }];
const maxTabs = plan.maxTabs ?? 300;

// --- The browser -----------------------------------------------------------------------------------------------

const req = createRequire(path.join(process.cwd(), "noop.js"));
async function importFirst(names) {
  for (const name of names) {
    try {
      return await import(pathToFileURL(req.resolve(name)).href);
    } catch {}
  }
  return null;
}
async function launch(start, options) {
  let lastError;
  for (const o of options) {
    try {
      return await start(o);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}
const chosen = plan.browser?.executablePath ? [{ executablePath: plan.browser.executablePath }] : plan.browser?.channel ? [{ channel: plan.browser.channel }] : null;
const browserArgs = ["--enable-blink-features=ComputedAccessibilityInfo", ...(plan.browser?.args ?? [])];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function openBrowser() {
  const pw = await importFirst(["playwright", "playwright-core", "@playwright/test"]);
  const chromium = pw && (pw.chromium ?? pw.default?.chromium);
  if (chromium && plan.driver !== "puppeteer") {
    const browser = await launch((o) => chromium.launch({ args: browserArgs, ...o }), chosen ?? [{}, { channel: "chrome" }, { channel: "msedge" }]);
    const context = await browser.newContext({ reducedMotion: "reduce" });
    const page = await context.newPage();
    return { name: `Chromium ${browser.version()}, Playwright`, browser, page, viewport: (v) => page.setViewportSize(v) };
  }
  const pp = await importFirst(["puppeteer", "puppeteer-core"]);
  const puppeteer = pp && (pp.default ?? pp);
  if (!puppeteer?.launch) throw new Error(`No Playwright or Puppeteer found from ${process.cwd()}`);
  const browser = await launch((o) => puppeteer.launch({ headless: true, args: browserArgs, ...o }), chosen ?? [{}, { channel: "chrome" }]);
  const page = await browser.newPage();
  await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
  return { name: `${await browser.version()}, Puppeteer`, browser, page, viewport: (v) => page.setViewport(v) };
}

const driver = await openBrowser();
const { page } = driver;
const call = (name, ...values) => page.evaluate(`SKIP_LINKS.${name}(${values.map((v) => JSON.stringify(v)).join(",")})`);

async function runActions(actions = []) {
  for (const a of actions) {
    if (a.click) await page.click(a.click);
    else if (a.press) for (let i = 0; i < (a.times ?? 1); i++) await page.keyboard.press(a.press);
    else if (a.fill) await page.evaluate(`{ const el = document.querySelector(${JSON.stringify(a.fill)}); el.value = ${JSON.stringify(a.text ?? "")}; el.dispatchEvent(new Event("input", { bubbles: true })); }`);
    else if (a.waitFor) await page.waitForSelector(a.waitFor);
    else if (a.wait) await sleep(a.wait);
    else if (a.eval) await page.evaluate(a.eval);
    else throw new Error(`Unknown action ${JSON.stringify(a)}`);
  }
}
async function open(url) {
  await page.goto("about:blank"); // so a hash from the previous page never turns this into a jump on the same page
  await page.goto(url, { waitUntil: "load" });
  await sleep(plan.settle ?? 500);
}

// --- The checks ------------------------------------------------------------------------------------------------

const FAILURE = "Failure", SHOULD = "Should fix", ADVICE = "Advice", LEAD = "Lead";

async function checkPage(spec, viewport) {
  const findings = [];
  const add = (check, severity, link, detail) => findings.push({ check, severity, link, detail });
  await driver.viewport(viewport);
  await open(spec.url ?? plan.url);
  await runActions(spec.actions);
  if (spec.actions?.length) await sleep(plan.settle ?? 500);
  await page.evaluate(source);
  await call("toTop");

  // Tab through the page. A skip link gets a moment to slide into view before we look at it.
  const stops = [];
  let end = "the end of the page";
  const file = (part) => path.join(outDir, `${spec.name}-${viewport.width}-${part}.png`);
  for (;;) {
    if (stops.length >= maxTabs) { end = `the limit of ${maxTabs} stops`; break; }
    await page.keyboard.press("Tab");
    let stop = await call("record");
    if (!stop) break;
    if (stop.repeated !== undefined) {
      if (stop.repeated > 0 || stops.every((s) => s.dialog)) end = `a loop back to stop ${stop.repeated + 1}, "${stops[stop.repeated].name}"`;
      break;
    }
    if (stop.skip) {
      await sleep(350);
      stop.look = await call("lookAt", stop.n);
      await page.screenshot({ path: file(`link-${stop.n + 1}`) });
    }
    stops.push(stop);
  }
  const survey = await call("survey");

  const links = [];
  for (const stop of stops.filter((s) => s.skip)) {
    const link = { stop: stop.n + 1, name: stop.name, href: stop.href, selector: stop.selector, landmark: stop.landmark?.role ?? null, look: stop.look };
    links.push(link);
    try {
      link.target = await call("prepare", stop.n);
      await page.keyboard.press("Enter");
      await sleep(plan.settleAfter ?? 300);
      link.enter = await call("afterEnter", stop.n);
      await page.screenshot({ path: file(`after-${stop.n + 1}`) });
      await page.keyboard.press("Tab");
      await sleep(100);
      link.next = await call("afterTab", stop.n);
    } catch (error) {
      link.error = error.message.split("\n")[0];
      add("not-tested", LEAD, link.name, `The page changed after Enter: ${link.error}`);
      break;
    }
  }
  if (!links.some((l) => l.error)) {
    for (const link of links) {
      const point = await call("mouseButton", link.stop - 1);
      await page.mouse.click(point.x, point.y);
      await sleep(350);
      link.byScript = await call("lookAt", link.stop - 1);
    }
  }

  for (const link of links) {
    const { name, target, enter, next } = link;
    if (link.look.seen === "none") add(link.look.by ? "covered" : "hidden-on-focus", FAILURE, name, `Tab reaches it and nobody sees it: ${link.look.why}`);
    if (link.look.seen === "part") add("partly-covered", ADVICE, name, link.look.why);
    if (link.look.seen === "all" && link.byScript?.seen === "none") add("only-focus-visible", ADVICE, name, "Visible with Tab, but not when a script or assistive technology moves the focus after a mouse click");
    if (["header", "banner", "nav", "navigation"].includes(link.landmark) && target?.main) add("in-landmark", ADVICE, name, `It's inside a ${link.landmark}`);
    if (new RegExp(await page.evaluate("SKIP_LINKS.VAGUE.source"), "i").test(name)) add("vague-text", ADVICE, name, "The text doesn't say where the link goes");
    if (!next) continue;
    if (link.href === null) { add("not-a-link", LEAD, name, "A button or script link: this check can't tell where it should go. Test it by hand"); continue; }
    if (!target.exists) { add("target-missing", SHOULD, name, target.id ? `Nothing on the page has the id "${target.id}"` : "The href has no id"); continue; }
    if (target.duplicates > 1) add("duplicate-id", SHOULD, name, `${target.duplicates} elements have the id "${target.id}"; the browser takes the first`);
    if (!next.ok) add("focus-not-moved", SHOULD, name, `After Enter and Tab the focus is on "${next.focus ?? "nothing"}", not on "${next.expected ?? "something after the target"}"`);
    else if (next.look?.seen === "none" && next.look.by) add("next-covered", FAILURE, name, `The first stop after the target, "${next.focus}", can't be seen: ${next.look.why}`);
    if (enter.coveredBy) add("target-covered", SHOULD, name, `${enter.coveredBy} is on top of the target after Enter`);
    if (enter.focus === "target" && enter.indicator === false) add("target-no-indicator", SHOULD, name, "The target gets the focus, but looks the same");
    if (enter.cutOff) add("indicator-cut-off", ADVICE, name, `The top of the outline is above the window (the target is at ${enter.top}px)`);
    if (next.ok && enter.focus !== "target") add("target-without-focus", ADVICE, name, `<${target.tag}> doesn't get the focus, so nothing shows where you are`);
    if (next.ok && next.saved !== null && next.saved < 2) add("skips-little", ADVICE, name, `It skips ${next.saved} stop${next.saved === 1 ? "" : "s"}`);
  }
  // An open dialog keeps Tab inside it: what's behind it isn't missing, it wasn't tested
  const blocked = stops.length > 0 && stops.every((s) => s.dialog);
  if (blocked) add("not-tested", LEAD, null, "An open dialog keeps the focus. Close it in the plan to test the page behind it");
  else for (const u of survey.unreached) add("not-reachable", SHOULD, u.name, `In the page, but Tab never gets there: ${u.why}`);

  const main = links.find((l) => l.target?.main);
  if (!blocked && !main && !survey.unreached.length && survey.before > 2) {
    const other = survey.main || survey.headings;
    add("no-skip-link", other ? SHOULD : FAILURE, null, `${survey.before} stops before the content (${survey.beforeNames.join(", ")}${survey.before > 6 ? ", …" : ""})${other ? "" : ", and no main landmark or heading either"}`);
  }
  if (main) {
    const earlier = stops.slice(0, main.stop - 1).filter((s) => !s.skip && !s.consent);
    if (earlier.length) add("not-first", SHOULD, main.name, `${earlier.length} stop${earlier.length === 1 ? "" : "s"} before it: ${earlier.slice(0, 4).map((s) => `"${s.name}"`).join(", ")}`);
  }
  if (links.length > 2) add("many-skip-links", ADVICE, null, `${links.length} skip links: ${links.map((l) => `"${l.name}"`).join(", ")}`);
  for (const b of survey.blocks) if (!links.some((l) => l.next?.ok && l.next.saved >= b.stops && !l.target.main)) add("long-block", LEAD, null, `<${b.tag}> ${b.name ? `"${b.name}" ` : ""}(${b.selector}) has ${b.stops} stops, with more content after it`);
  const warning = end.startsWith("a loop") ? `Tab ended in ${end}: a dialog or cookie banner may be open` : end.startsWith("the limit") ? `Tab ended at ${end}: raise maxTabs` : null;
  return { name: spec.name, url: spec.url ?? plan.url, viewport, warning, survey, links, findings, stops };
}

// --- Run -------------------------------------------------------------------------------------------------------

await fs.mkdir(outDir, { recursive: true });
const result = { browser: driver.name, date: new Date().toISOString().slice(0, 10), pages: [] };
let failed = 0;
try {
  if (plan.consent) {
    await driver.viewport(viewports[0]);
    await open(plan.url ?? plan.pages[0].url);
    await runActions(plan.consent);
    await sleep(500);
  }
  console.log(result.browser);
  for (const [i, spec] of plan.pages.entries()) {
    spec.name ??= new URL(spec.url ?? plan.url).pathname.replace(/^\/|\/$/g, "").replace(/[^\w-]+/g, "-") || `page-${i + 1}`;
    for (const viewport of spec.viewports ?? viewports) {
      const title = `\n## ${spec.name} at ${viewport.width}x${viewport.height}`;
      let r;
      try {
        r = await checkPage(spec, viewport);
      } catch (error) {
        failed++;
        result.pages.push({ name: spec.name, viewport, error: error.message });
        console.log(`${title}\nERROR ${error.message.split("\n")[0]}`);
        continue;
      }
      result.pages.push(r);
      console.log(`${title}: ${r.survey.stops} stops, ${r.survey.before} before the content`);
      if (r.warning) console.log(`WARNING ${r.warning}`);
      for (const l of r.links) console.log(`  stop ${l.stop} "${l.name}" -> ${l.href}: ${l.look.seen === "none" ? "not visible" : "visible"}; Enter: focus on ${l.enter?.focus ?? "nothing"}; Tab: "${l.next?.focus ?? "nothing"}"${l.next?.saved != null ? `; skips ${l.next.saved}` : ""}`);
      if (!r.links.length) console.log("  no skip link reached with Tab");
      for (const f of r.findings) console.log(`  ${f.severity.toUpperCase()} ${f.check}${f.link ? ` "${f.link}"` : ""}: ${f.detail}`);
    }
  }
} finally {
  await driver.browser.close();
}
await fs.writeFile(path.join(outDir, "result.json"), JSON.stringify(result, null, 2));
console.log(`\n${path.join(outDir, "result.json")}`);
process.exit(failed ? 1 : 0);
