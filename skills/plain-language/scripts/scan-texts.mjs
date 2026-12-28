#!/usr/bin/env node
// Scans the running text on rendered pages: runs texts.js in Chromium on the pages of a plan, or on as many pages as
// a crawl may open, puts the pages in the order in which to read them, and writes result.json and a draft report.
//
//   node scan-texts.mjs --discover <url> [--max <n>]
//   node scan-texts.mjs <plan.json> --out <dir> [--draft <file.md>] [--title <text>]
//   node scan-texts.mjs --find <term> --in <dir>/result.json
//
// Run it from a folder where Playwright (`playwright`, `playwright-core`, `@playwright/test`) or Puppeteer
// (`puppeteer`, `puppeteer-core`) is installed: the project, or a temporary folder. <dir> gets result.json; keep it
// outside the repository. --find lists where the scanned pages use a term, explanations first. A crawl follows
// robots.txt. The plan format is described in references/testing.md.

import { createRequire } from "node:module";
import { pathToFileURL, fileURLToPath } from "node:url";
import fs from "node:fs/promises";
import path from "node:path";
import vm from "node:vm";
import { allowed, parseRobots } from "./robots.mjs";

const args = process.argv.slice(2);
const option = (name) => (args.indexOf(name) > -1 ? args[args.indexOf(name) + 1] : null);
const here = path.dirname(fileURLToPath(import.meta.url));
const source = await fs.readFile(path.join(here, "texts.js"), "utf8");
const context = vm.createContext({ Intl });
vm.runInContext(source, context);
const PL = context.PLAIN_LANGUAGE;

// --- Find a term -----------------------------------------------------------------------------------------------

if (option("--find")) {
  const term = option("--find");
  const { pages } = JSON.parse(await fs.readFile(option("--in"), "utf8"));
  const seen = new Map();
  for (const page of pages) {
    for (const p of page.passages ?? []) {
      for (const block of p.text.split("\n")) {
        const list = PL.sentences(block);
        for (const [i, s] of list.entries()) {
          if (!s.toLowerCase().includes(term.toLowerCase())) continue;
          const key = PL.key(s);
          if (seen.has(key)) seen.get(key).pages.add(page.url);
          else seen.set(key, { s, next: list[i + 1] ?? "", heading: p.heading, explains: PL.defines(s, term, p.lang), pages: new Set([page.url]) });
        }
      }
    }
  }
  const hits = [...seen.values()].sort((a, b) => b.explains - a.explains || a.s.length - b.s.length);
  console.log(`"${term}": ${hits.length} different sentences on the scanned pages, ${hits.filter((h) => h.explains).length} that may explain it.\n`);
  for (const h of hits.slice(0, 15)) console.log(`${h.explains ? "explains? " : "          "}${h.s}${h.explains && h.next ? ` [next: ${h.next}]` : ""}\n            ${[...h.pages].slice(0, 2).join(" , ")}${h.pages.size > 2 ? ` and ${h.pages.size - 2} more` : ""}  (${h.heading ?? "no heading"})`);
  process.exit(0);
}

// --- Discover --------------------------------------------------------------------------------------------------

const FILE = /\.(pdf|docx?|xlsx?|pptx?|zip|jpe?g|png|gif|svg|webp|mp[34]|xml|csv|ics|odt)$/i;
const segmentOf = (url) => new URL(url).pathname.split("/").filter(Boolean)[0] ?? "/";

async function discover(start) {
  const origin = new URL(start).origin;
  const get = async (url) => {
    try {
      const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(15000) });
      return res.ok ? await res.text() : null;
    } catch {
      return null;
    }
  };
  const robotsText = await get(origin + "/robots.txt");
  const robots = parseRobots(robotsText && !/^\s*</.test(robotsText) ? robotsText : "");
  const found = new Set();
  let blocked = 0;
  const add = (url) => {
    try {
      const u = new URL(url, start);
      if (u.origin !== origin || FILE.test(u.pathname)) return;
      u.hash = "";
      if (found.has(u.href)) return;
      if (!allowed(robots, u.href)) blocked++;
      else found.add(u.href);
    } catch {}
  };
  add(start);
  const sitemaps = [...(robotsText ?? "").matchAll(/^\s*sitemap:\s*(\S+)/gim)].map((m) => m[1]);
  if (!sitemaps.length) sitemaps.push(origin + "/sitemap.xml");
  const seen = new Set();
  while (sitemaps.length && seen.size < 20) {
    const url = sitemaps.shift();
    if (seen.has(url)) continue;
    seen.add(url);
    const xml = await get(url);
    if (!xml) continue;
    const locs = [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\s\]]+)/g)].map((m) => m[1].replace(/&amp;/g, "&"));
    if (/<sitemapindex/i.test(xml)) sitemaps.push(...locs);
    else locs.forEach(add);
  }
  const html = await get(start);
  for (const m of (html ?? "").matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"'#][^"']*)["']/gi)) add(m[1].replace(/&amp;/g, "&"));
  const groups = new Map();
  for (const url of found) {
    const s = segmentOf(url);
    if (!groups.has(s)) groups.set(s, []);
    groups.get(s).push(url);
  }
  return { origin, robots, found: [...found], groups: [...groups].sort((a, b) => b[1].length - a[1].length), blocked, sitemaps: seen.size };
}

if (option("--discover")) {
  const max = Number(option("--max") ?? 5);
  const d = await discover(option("--discover"));
  console.log(`${d.found.length} pages on ${d.origin} (sitemaps read: ${d.sitemaps}; ${d.blocked} left out by robots.txt; crawl delay ${d.robots.delay} s)\n`);
  for (const [segment, list] of d.groups) {
    console.log(`/${segment === "/" ? "" : segment}  ${list.length} page${list.length === 1 ? "" : "s"}`);
    for (const url of list.slice(0, max)) console.log(`  ${url}`);
    if (list.length > max) console.log(`  … ${list.length - max} more`);
  }
  console.log("\nPropose which sections to scan, with crawl.include and crawl.exclude, and who each section is written for.");
  process.exit(0);
}

// --- The browser -----------------------------------------------------------------------------------------------

const planPath = args.find((arg, i) => !arg.startsWith("--") && !args[i - 1]?.startsWith("--"));
const outDir = option("--out");
if (!planPath || !outDir) {
  console.error("Usage: node scan-texts.mjs <plan.json> --out <dir> [--draft <file.md>] [--title <text>]\n       node scan-texts.mjs --discover <url> [--max <n>]\n       node scan-texts.mjs --find <term> --in <result.json>");
  process.exit(1);
}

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

// `browser.args`: such as --no-sandbox, which Puppeteer needs when it runs as root (in a container)
const browserArgs = (plan) => plan.browser?.args ?? [];

async function playwrightDriver(plan) {
  const mod = await importFirst(["playwright", "playwright-core", "@playwright/test"]);
  const chromium = mod && (mod.chromium ?? mod.default?.chromium);
  if (!chromium) return null;
  const browser = await tryLaunch(launchAttempts(plan.browser), (o) => chromium.launch({ headless: true, args: browserArgs(plan), ...o }));
  const context = await browser.newContext({ viewport: plan.viewport ?? { width: 1280, height: 800 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  const first = (s) => page.locator(s).first();
  return {
    name: `Playwright, Chromium ${browser.version()}`,
    close: () => browser.close(),
    viewport: (size) => page.setViewportSize(size),
    goto: async (url) => (await page.goto(url, { waitUntil: "load" }))?.status() ?? 0,
    waitFor: (s) => first(s).waitFor(),
    ready: (expression) => page.waitForFunction(expression),
    click: (s) => first(s).click(),
    hover: (s) => first(s).hover(),
    focus: (s) => first(s).focus(),
    fill: (s, text) => first(s).fill(text),
    press: (key) => page.keyboard.press(key),
    wait: (ms) => page.waitForTimeout(ms),
    evaluate: (fn, arg) => page.evaluate(fn, arg)
  };
}

async function puppeteerDriver(plan) {
  const mod = await importFirst(["puppeteer", "puppeteer-core"]);
  const puppeteer = mod && (mod.default ?? mod);
  if (!puppeteer?.launch) return null;
  const attempts = launchAttempts(plan.browser).filter((o) => o.channel !== "msedge");
  const browser = await tryLaunch(attempts, (o) => puppeteer.launch({ headless: true, args: browserArgs(plan), ...o }));
  const page = await browser.newPage();
  await page.setViewport(plan.viewport ?? { width: 1280, height: 800 });
  await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  return {
    name: `Puppeteer, ${await browser.version()}`,
    close: () => browser.close(),
    viewport: (size) => page.setViewport(size),
    goto: async (url) => (await page.goto(url, { waitUntil: "load" }))?.status() ?? 0,
    waitFor: (s) => page.waitForSelector(s),
    ready: (expression) => page.waitForFunction(expression),
    click: (s) => page.click(s),
    hover: (s) => page.hover(s),
    focus: (s) => page.focus(s),
    fill: (s, text) => page.$eval(s, (el, value) => {
      el.value = value;
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }, text),
    press: (key) => page.keyboard.press(key),
    wait: sleep,
    evaluate: (fn, arg) => page.evaluate(fn, arg)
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
    else if (a.fill) await page.fill(a.fill, a.text ?? "");
    else if (a.press) {
      for (let i = 0; i < (a.times ?? 1); i++) await page.press(a.press);
    } else if (a.waitFor) await page.waitFor(a.waitFor);
    else if (a.wait) await page.wait(a.wait);
    else if (a.eval) await page.evaluate(a.eval);
    else throw new Error(`Unknown action ${JSON.stringify(a)}`);
  }
}

// --- Run -------------------------------------------------------------------------------------------------------

const plan = JSON.parse(await fs.readFile(planPath, "utf8"));
await fs.mkdir(outDir, { recursive: true });
let pages = plan.pages ?? [];
let delay = 0;
const result = { browser: null, date: new Date().toISOString().slice(0, 10), audience: plan.audience ?? "general public", limits: { ...PL.LIMITS, ...plan.limits }, crawl: null, pages: [], repeated: [] };

if (plan.crawl) {
  const { max = 100, include, exclude, delay: extra = 0.3 } = plan.crawl;
  const d = await discover(plan.url);
  const wanted = (url) => (!include || new RegExp(include).test(url)) && (!exclude || !new RegExp(exclude).test(url));
  // Spread over the sections of the site: one page from each in turn, evenly through its list
  const queues = d.groups.map(([, list]) => list.filter(wanted)).filter((l) => l.length);
  const total = queues.reduce((n, l) => n + l.length, 0);
  const share = queues.map(() => 0);
  for (let left = Math.min(max, total); left > 0; ) {
    for (let i = 0; i < queues.length && left > 0; i++) if (share[i] < queues[i].length) (share[i]++, left--);
  }
  const chosen = queues.flatMap((l, i) => Array.from({ length: share[i] }, (_, n) => l[Math.floor((n * l.length) / share[i])]));
  pages = [...pages, ...chosen.filter((url) => !pages.some((p) => p.url === url)).map((url) => ({ name: new URL(url).pathname, url, light: true }))];
  delay = Math.max(d.robots.delay, extra) * 1000;
  result.crawl = { found: d.found.length, matching: total, chosen: chosen.length, blockedByRobots: d.blocked, delay: delay / 1000 };
  console.log(`${d.found.length} pages found, ${total} match, ${chosen.length} to scan, at least ${delay / 1000} s apart: about ${Math.ceil((chosen.length * (delay / 1000 + 1.2)) / 60)} min.`);
}
if (!pages.length) pages = [{ name: "page" }];
const driver = await loadDriver(plan);
result.browser = driver.name;
const options = { limits: plan.limits, allow: plan.allow };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let last = 0;
let done = 0;
try {
  for (const [index, spec] of pages.entries()) {
    const url = spec.url ?? plan.url;
    const entry = { name: spec.name ?? `page-${index + 1}`, url };
    try {
      await sleep(Math.max(0, last + delay - Date.now()));
      last = Date.now();
      if (spec.viewport) await driver.viewport(spec.viewport);
      const status = await driver.goto(url);
      if (status >= 400) throw new Error(`HTTP ${status}`);
      if (spec.waitFor ?? plan.waitFor) await driver.waitFor(spec.waitFor ?? plan.waitFor);
      if (spec.ready ?? plan.ready) await driver.ready(spec.ready ?? plan.ready);
      await driver.wait(spec.settle ?? plan.settle ?? 400);
      await runActions(driver, spec.actions);
      if (spec.actions?.length) await driver.wait(spec.settleAfter ?? plan.settleAfter ?? 300);
      const scanned = await driver.evaluate(([src, selector, o]) => (0, eval)(`${src}\n;plainLanguageScan(${JSON.stringify(selector)}, ${JSON.stringify(o)})`), [source, spec.root ?? plan.root ?? "body", options]);
      if (scanned.error) throw new Error(scanned.error);
      Object.assign(entry, scanned);
    } catch (error) {
      entry.error = String(error.message ?? error).split("\n")[0];
    }
    result.pages.push(entry);
    if (++done % 25 === 0) console.log(`  ${done} of ${pages.length}`);
    if (spec.viewport && plan.viewport) await driver.viewport(plan.viewport);
  }
} finally {
  await driver.close();
}

// Two addresses that end on the same page are one page
const urls = new Set();
result.pages = result.pages.filter((p) => p.error || (!urls.has(p.url) && urls.add(p.url)));
const good = result.pages.filter((p) => !p.error);

// A passage on several pages is read once
const groups = new Map();
for (const page of good) {
  for (const p of page.passages) {
    const key = PL.key(p.text);
    if (!groups.has(key)) groups.set(key, { p, pages: [] });
    if (!groups.get(key).pages.includes(page.url)) groups.get(key).pages.push(page.url);
  }
}
for (const page of good) {
  for (const p of page.passages) p.pages = groups.get(PL.key(p.text)).pages.length;
}
const byWeight = (a, b) => b.weight - a.weight;
result.repeated = [...groups.values()].filter((g) => g.pages.length > 1).map((g) => ({ ...g.p, pages: g.pages })).sort(byWeight);

// The order to read the pages in: their three heaviest passages, without the repeated ones
for (const page of good) {
  page.passages.sort(byWeight);
  page.words = page.passages.reduce((n, p) => n + p.facts.words, 0);
  page.weight = page.passages.filter((p) => p.pages === 1).slice(0, 3).reduce((n, p) => n + p.weight, 0);
}
good.sort(byWeight);
result.pages = [...good, ...result.pages.filter((p) => p.error)];
const enough = good.filter((p) => p.words >= 100);
const easy = enough.slice(Math.ceil(enough.length * 0.75));
result.proposed = enough.length <= 10 ? enough.map((p) => p.url) : [...enough.slice(0, 8), easy[0], easy.at(-1)].map((p) => p.url);

// Only the order leaves this script: a number would read as a score
const strip = ({ weight, ...rest }) => rest;
result.repeated = result.repeated.map(strip);
result.pages = result.pages.map((p) => (p.error ? p : { ...strip(p), passages: p.passages.map(strip) }));
await fs.writeFile(path.join(outDir, "result.json"), JSON.stringify(result, null, 2));

// --- Output ----------------------------------------------------------------------------------------------------

const factLine = (p) => `${p.facts.words} words in ${p.facts.sentences} sentence${p.facts.sentences === 1 ? "" : "s"}; longest sentence ${p.facts.longestSentence} words; ${p.facts.sentencesOverLimit} over ${p.facts.limit} words${p.facts.lists ? `; long lists of names, not counted: ${p.facts.lists}` : ""}`;
const signalLines = (p) => {
  const by = new Map();
  for (const s of p.signals) by.set(s.id, [...(by.get(s.id) ?? []), s.detail]);
  return [...by].map(([id, details]) => `${id}: ${[...new Set(details)].slice(0, 8).join("; ")}`);
};
console.log(`\n${good.length} pages scanned${result.pages.length > good.length ? `, ${result.pages.length - good.length} failed` : ""}. ${result.repeated.length} passages appear on several pages.`);
for (const p of result.pages.filter((p) => p.error)) console.log(`  FAILED ${p.url}: ${p.error}`);
const files = [...new Set(good.flatMap((p) => p.files))];
const unchecked = {};
for (const p of good) for (const [lang, n] of Object.entries(p.unchecked)) unchecked[lang] = (unchecked[lang] ?? 0) + n;
console.log(`Not checked: ${files.length} files (PDF, Word)${Object.entries(unchecked).map(([l, n]) => `; ${n} words in language "${l}"`).join("")}`);
const hidden = good.filter((p) => p.hiddenWords > 150);
if (hidden.length) console.log(`WARNING ${hidden.length} pages have more than 150 words of hidden text that no control seems to open, for example ${hidden[0].url} (${hidden[0].hiddenWords} words). Open it with an action when users can reach it.`);
console.log(`\nProposed to read (the first ones look hardest${enough.length > 10 ? ", the last two look easy and check what the script misses" : ""}):`);
for (const url of result.proposed) {
  const page = result.pages.find((p) => p.url === url);
  const top = page.passages.find((p) => p.pages === 1) ?? page.passages[0];
  console.log(`  ${url}\n    "${top.heading ?? "no heading"}": ${factLine(top)}`);
}

if (option("--draft")) {
  const quote = (text) => text.split("\n").map((l) => `> ${l}`).join("\n>\n");
  const block = (p) => [`**${p.heading ?? "No heading"}**${p.collapsed ? " (collapsed until opened)" : ""}`, "", quote(p.text), "", `Facts: ${factLine(p)}`, "", ...signalLines(p).map((l) => `- ${l}`), ...(p.languageMismatch ? [`- language: ${p.languageMismatch}`] : []), "", "Verdict: <Probably too hard | Worth a look | No problems found>", "", "Why: <reasons>", ""].join("\n");
  const lines = [`# Plain language: ${option("--title") ?? new URL(plan.url ?? pages[0].url).host}`, "", `Date: ${result.date}. Browser: ${result.browser}. Audience: ${result.audience}. Pages scanned: ${good.length}. Pages to read: ${result.proposed.length}.`, "", "A draft with leads. Read every passage, decide, and replace this text.", ""];
  for (const url of result.proposed) {
    const page = result.pages.find((p) => p.url === url);
    const shown = page.passages.filter((p) => p.pages === 1).slice(0, 5);
    lines.push(`## ${page.title}`, "", url, "");
    const alt = Object.entries(page.alternatives).filter(([, v]) => v.length).map(([k, v]) => `${k}: ${[...new Set(v)].slice(0, 5).join("; ")}`);
    lines.push(`Alternatives to check: ${alt.length ? alt.join(". ") : "none found"}`, "");
    if (page.abbreviations.length) lines.push(`Abbreviations not written out: ${page.abbreviations.map((a) => a.abbreviation).join(", ")}`, "");
    for (const p of shown) lines.push(block(p));
    if (page.passages.length > shown.length) lines.push(`${page.passages.length - shown.length} more passages in result.json.`, "");
  }
  const repeated = result.repeated.filter((p) => p.signals.length).slice(0, 8);
  if (repeated.length) lines.push("## On several pages", "", ...repeated.map((p) => `${block(p)}\nOn ${p.pages.length} pages, such as ${p.pages.slice(0, 3).join(", ")}\n`));
  lines.push("## Not checked", "", `- Files: ${files.length ? files.join(", ") : "none"}`, `- Other languages: ${Object.keys(unchecked).join(", ") || "none"}`, `- Pages scanned but not read: ${good.length - result.proposed.length}`, "");
  await fs.writeFile(option("--draft"), lines.join("\n"));
}
