#!/usr/bin/env node
// Scans the links on rendered pages: runs links.js in Chromium on every page of a plan, checks where the links go
// (same origin, at most 50 destinations), groups links that repeat across pages, and writes result.json and a draft
// of the report.
//
//   node scan-links.mjs <plan.json> --out <dir> [--draft <file.md>] [--title <text>]
//   node scan-links.mjs --discover <url> [--max <n>]
//
// Run it from a folder where Playwright (`playwright`, `playwright-core`, `@playwright/test`) or Puppeteer
// (`puppeteer`, `puppeteer-core`) is installed: the project, or a temporary folder. <dir> gets result.json; keep it
// outside the repository. --discover lists the pages a site has (sitemap and links on the start page), to propose
// which to scan. The plan format is described in references/testing.md.

import { createRequire } from "node:module";
import { pathToFileURL, fileURLToPath } from "node:url";
import fs from "node:fs/promises";
import path from "node:path";
import vm from "node:vm";

const args = process.argv.slice(2);
const option = (name) => (args.indexOf(name) > -1 ? args[args.indexOf(name) + 1] : null);
const here = path.dirname(fileURLToPath(import.meta.url));
const source = await fs.readFile(path.join(here, "links.js"), "utf8");
const context = vm.createContext({ URL });
vm.runInContext(source, context);
const LT = context.LINK_TEXT;

// --- Discover --------------------------------------------------------------------------------------------------

async function discover(start, max) {
  const origin = new URL(start).origin;
  const found = new Map();
  const add = (url, from) => {
    try {
      const u = new URL(url, start);
      if (u.origin !== origin || !/^https?:$/.test(u.protocol)) return;
      u.hash = "";
      if (LT.fileExtension(u.href)) return;
      if (!found.has(u.href)) found.set(u.href, from);
    } catch {}
  };
  const get = async (url) => {
    try {
      const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(15000) });
      return res.ok ? await res.text() : null;
    } catch {
      return null;
    }
  };
  const sitemaps = [];
  const robots = await get(origin + "/robots.txt");
  for (const m of (robots ?? "").matchAll(/^\s*sitemap:\s*(\S+)/gim)) sitemaps.push(m[1]);
  if (!sitemaps.length) sitemaps.push(origin + "/sitemap.xml");
  const seen = new Set();
  while (sitemaps.length && seen.size < 10) {
    const url = sitemaps.shift();
    if (seen.has(url)) continue;
    seen.add(url);
    const xml = await get(url);
    if (!xml) continue;
    const locs = [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, "&"));
    if (/<sitemapindex/i.test(xml)) sitemaps.push(...locs);
    else for (const loc of locs) add(loc, "sitemap");
  }
  const html = await get(start);
  for (const m of (html ?? "").matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"'#][^"']*)["']/gi)) add(m[1].replace(/&amp;/g, "&"), "start page");

  const groups = new Map();
  for (const [url, from] of found) {
    const segment = new URL(url).pathname.split("/").filter(Boolean)[0] ?? "/";
    if (!groups.has(segment)) groups.set(segment, []);
    groups.get(segment).push({ url, from });
  }
  console.log(`${found.size} pages on ${origin} (sitemaps read: ${seen.size}; ${html ? "start page read" : "start page not readable without a browser"})\n`);
  for (const [segment, list] of [...groups].sort((a, b) => b[1].length - a[1].length)) {
    console.log(`/${segment === "/" ? "" : segment}  ${list.length} page${list.length === 1 ? "" : "s"}`);
    for (const { url, from } of list.slice(0, max)) console.log(`  ${url}  (${from})`);
    if (list.length > max) console.log(`  … ${list.length - max} more`);
  }
  console.log("\nPropose one page per template (home, an overview, a detail page, a search result, a form), plus the states where links appear.");
}

if (option("--discover")) {
  await discover(option("--discover"), Number(option("--max") ?? 5));
  process.exit(0);
}

// --- The browser -----------------------------------------------------------------------------------------------

const planPath = args.find((arg, i) => !arg.startsWith("--") && !args[i - 1]?.startsWith("--"));
const outDir = option("--out");
if (!planPath || !outDir) {
  console.error("Usage: node scan-links.mjs <plan.json> --out <dir> [--draft <file.md>] [--title <text>]\n       node scan-links.mjs --discover <url> [--max <n>]");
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

// element.computedName gives Chromium's own accessible name. `browser.args` adds more, such as --no-sandbox, which
// Puppeteer needs when it runs as root (in a container)
const browserArgs = (plan) => ["--enable-blink-features=ComputedAccessibilityInfo", ...(plan.browser?.args ?? [])];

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
    goto: (url) => page.goto(url, { waitUntil: "load" }),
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
    goto: (url) => page.goto(url, { waitUntil: "load" }),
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

// --- Destinations ----------------------------------------------------------------------------------------------

// Runs in a page on the destination's origin, so cookies and a login apply. Reads the headers; reads the title and
// first h1 of HTML, and drops the body of anything else.
async function fetchDestination(url) {
  try {
    const res = await fetch(url, { redirect: "follow", credentials: "include", signal: AbortSignal.timeout(15000) });
    const type = (res.headers.get("content-type") || "").split(";")[0].trim() || null;
    const disposition = res.headers.get("content-disposition");
    let title = null;
    let h1 = null;
    if (type && /html/i.test(type) && !/attachment/i.test(disposition || "")) {
      const doc = new DOMParser().parseFromString(await res.text(), "text/html");
      title = (doc.title || "").replace(/\s+/g, " ").trim() || null;
      const h = doc.querySelector("h1");
      h1 = h ? h.textContent.replace(/\s+/g, " ").trim().slice(0, 150) || null : null;
    } else {
      try {
        await res.body?.cancel();
      } catch {}
    }
    return { status: res.status, finalUrl: res.url, contentType: type, disposition, title, h1 };
  } catch (error) {
    return { error: String(error.message ?? error) };
  }
}

// Other origins, only when the plan asks: from Node, without the page's cookies
async function fetchExternal(url) {
  try {
    const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(15000), headers: { "user-agent": "link-text-check" } });
    const type = (res.headers.get("content-type") || "").split(";")[0].trim() || null;
    let title = null;
    let h1 = null;
    if (type && /html/i.test(type)) {
      const html = await res.text();
      title = /<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1].replace(/\s+/g, " ").trim() || null;
      h1 = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 150) || null;
    } else {
      await res.body?.cancel();
    }
    return { status: res.status, finalUrl: res.url, contentType: type, disposition: res.headers.get("content-disposition"), title, h1 };
  } catch (error) {
    return { error: String(error.message ?? error) };
  }
}

const LOGIN = /\/(log-?in|inloggen|sign-?in|signin|auth|sso|account\/login)(\/|$|\?)/i;
// A link to a place on the page itself (a skip link): not a destination to check
const inPage = (link, page) => /#./.test(link.url ?? "") && link.url.replace(/#.*$/, "") === page.url.replace(/#.*$/, "");
// Host and path, lowercase: a redirect that only reorders the query or changes its case isn't worth a note
const place = (url) => {
  const u = new URL(url);
  return (u.host + u.pathname.replace(/\/+$/, "")).toLowerCase();
};
const isHtml = (d) => d.contentType && /html/i.test(d.contentType) && !/attachment/i.test(d.disposition || "");

// --- Run -------------------------------------------------------------------------------------------------------

const plan = JSON.parse(await fs.readFile(planPath, "utf8"));
await fs.mkdir(outDir, { recursive: true });
const driver = await loadDriver(plan);
const result = { browser: driver.name, date: new Date().toISOString().slice(0, 10), pages: [], destinations: {} };
const pages = plan.pages ?? [{ name: "page" }];

async function open(spec) {
  if (spec.viewport) await driver.viewport(spec.viewport);
  await driver.goto(spec.url ?? plan.url);
  if (spec.waitFor ?? plan.waitFor) await driver.waitFor(spec.waitFor ?? plan.waitFor);
  if (spec.ready ?? plan.ready) await driver.ready(spec.ready ?? plan.ready);
  await driver.wait(spec.settle ?? plan.settle ?? 500);
  await runActions(driver, spec.actions);
  if (spec.actions?.length) await driver.wait(spec.settleAfter ?? plan.settleAfter ?? 300);
}

const scan = (root) => driver.evaluate(([src, selector]) => (0, eval)(`${src}\n;linkTextScan(${JSON.stringify(selector)})`), [source, root]);

try {
  for (const [index, spec] of pages.entries()) {
    const name = spec.name ?? `page-${index + 1}`;
    const root = spec.root ?? plan.root ?? "body";
    const entry = { name, url: spec.url ?? plan.url, root };
    try {
      await open(spec);
      const scanned = await scan(root);
      if (scanned.error) throw new Error(scanned.error);
      Object.assign(entry, scanned, { name });
    } catch (error) {
      entry.error = String(error.message ?? error).split("\n")[0];
    }
    result.pages.push(entry);
    if (spec.viewport && plan.viewport) await driver.viewport(plan.viewport);
  }

  // Destinations: same origin as the page that links there; others only with destinations.external
  const settings = { max: 50, external: false, render: true, ...(plan.destinations ?? {}) };
  if (settings.max > 0) {
    const wanted = new Map();
    for (const page of result.pages.filter((p) => !p.error)) {
      const origin = new URL(page.url).origin;
      for (const link of page.links) {
        if (link.kind !== "link" || !link.url || !/^https?:/i.test(link.url) || inPage(link, page)) continue;
        const key = LT.destinationKey(link.url.replace(/#.*$/, ""));
        const same = new URL(link.url).origin === origin;
        if (!same && !settings.external) continue;
        const w = wanted.get(key) ?? { url: link.url.replace(/#.*$/, ""), origin, same, score: 0 };
        w.score += 1 + link.findings.length * 10;
        wanted.set(key, w);
      }
    }
    const chosen = [...wanted.entries()].sort((a, b) => b[1].score - a[1].score).slice(0, settings.max);
    result.destinationsSkipped = Math.max(0, wanted.size - chosen.length);
    let current = null;
    for (const [key, w] of chosen) {
      let d;
      if (w.same) {
        if (current !== w.origin) {
          await driver.goto(w.origin + "/");
          current = w.origin;
        }
        d = await driver.evaluate(fetchDestination, w.url);
        // A page that renders its h1 with script: open it
        if (!d.error && settings.render && isHtml(d) && !d.h1) {
          try {
            await driver.goto(w.url);
            await driver.wait(plan.settle ?? 500);
            const rendered = await driver.evaluate(() => ({ title: document.title.trim() || null, h1: document.querySelector("h1")?.textContent.replace(/\s+/g, " ").trim().slice(0, 150) || null }));
            Object.assign(d, rendered, { rendered: true });
          } catch {}
          current = null;
        }
      } else {
        d = await fetchExternal(w.url);
      }
      d.url = w.url;
      if (!d.error) {
        d.key = LT.destinationKey(d.finalUrl ?? w.url);
        const notes = [];
        if (d.status >= 400) notes.push(`HTTP ${d.status}: the link is broken`);
        const moved = d.finalUrl && place(d.finalUrl) !== place(w.url);
        if (moved && LOGIN.test(new URL(d.finalUrl).pathname)) notes.push("redirects to a login page");
        else if (moved) notes.push(`redirects to ${d.finalUrl}`);
        if (!isHtml(d) && d.contentType) notes.push(`serves ${d.contentType}${/attachment/i.test(d.disposition || "") ? " as a download" : ""}`);
        d.notes = notes;
      }
      result.destinations[key] = d;
    }

    // Files found from the headers, and the comparisons again with the final destinations
    for (const page of result.pages.filter((p) => !p.error)) {
      for (const link of page.links) {
        if (!link.url || inPage(link, page)) continue;
        const d = result.destinations[LT.destinationKey(link.url.replace(/#.*$/, ""))];
        if (!d || d.error) continue;
        link.destination = d.key;
        const file = !isHtml(d) && d.contentType && !/^(text\/plain|application\/(json|xml))$/.test(d.contentType);
        if (file && link.kind === "link" && !link.findings.some((f) => f.check === "file-not-said") && !LT.saysFile(link.name)) {
          LT.addFinding(link, "file-not-said", `It serves ${d.contentType}${/attachment/i.test(d.disposition || "") ? " as a download" : ""}, but the name doesn't say so: add the file type to the name`);
        }
      }
      const finalKey = (link) => {
        if (!link.url) return "";
        const d = result.destinations[LT.destinationKey(link.url.replace(/#.*$/, ""))];
        const hash = /#.*$/.exec(link.url)?.[0] ?? "";
        return d && !d.error ? d.key + hash : LT.destinationKey(link.url);
      };
      LT.groupChecks(page.links, finalKey);
    }
  }
} finally {
  await driver.close();
}

// --- Group links that repeat across pages ------------------------------------------------------------------------

const groups = new Map();
for (const page of result.pages.filter((p) => !p.error)) {
  for (const link of page.links) {
    const key = [LT.normalizeName(link.name), link.destination ?? LT.destinationKey(link.url ?? ""), link.landmark ?? "", link.kind].join("|");
    if (!groups.has(key)) groups.set(key, { key, link, pages: [] });
    if (!groups.get(key).pages.includes(page.name)) groups.get(key).pages.push(page.name);
    link.group = key;
  }
}
result.repeated = [...groups.values()].filter((g) => g.pages.length > 1).map((g) => ({ key: g.key, pages: g.pages, name: g.link.name }));
const repeatedKeys = new Set(result.repeated.map((r) => r.key));

await fs.writeFile(path.join(outDir, "result.json"), JSON.stringify(result, null, 2));

// --- Console ---------------------------------------------------------------------------------------------------

const counts = {};
for (const page of result.pages.filter((p) => !p.error)) {
  const seen = new Set();
  for (const link of page.links) {
    if (repeatedKeys.has(link.group) && page !== result.pages.find((p) => p.links?.some((l) => l.group === link.group))) continue;
    for (const f of link.findings) {
      if (seen.has(link.group + f.check)) continue;
      seen.add(link.group + f.check);
      counts[f.check] = (counts[f.check] ?? 0) + 1;
    }
  }
}
for (const page of result.pages) {
  console.log(`\n## ${page.name}: ${page.error ? `ERROR ${page.error}` : `${page.links.length} links, ${page.links.filter((l) => l.findings.length).length} with findings  ${page.url}`}`);
  for (const w of page.warnings ?? []) console.log(`  WARNING ${w}`);
  for (const link of page.links ?? []) {
    if (!link.findings.length && !link.flags.length) continue;
    console.log(`  #${String(link.id).padEnd(3)} ${JSON.stringify(link.name)}  → ${link.url ?? link.href ?? "(no href)"}`);
    for (const f of link.findings) console.log(`       ${f.severity.padEnd(10)} ${f.check}: ${f.detail}`);
    for (const flag of link.flags) console.log(`       flag       ${flag}`);
  }
}
console.log(`\nFindings (unique links, repeated links counted once):`);
for (const check of Object.keys(LT.CHECKS)) if (counts[check]) console.log(`  ${String(counts[check]).padStart(4)}  ${LT.CHECKS[check].severity.padEnd(10)} ${check}`);
const dests = Object.values(result.destinations);
console.log(`Destinations: ${dests.length} checked${result.destinationsSkipped ? `, ${result.destinationsSkipped} over the cap` : ""}, ${dests.filter((d) => d.notes?.length).length} with notes, ${dests.filter((d) => d.error).length} failed`);

// --- The draft report ----------------------------------------------------------------------------------------------

const draftPath = option("--draft");
if (draftPath) {
  const md = (s) => String(s ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");
  const where = (link) => [link.landmark, link.heading ? `under "${link.heading.text}"` : null, `\`${link.selector}\``].filter(Boolean).join(", ");
  const dest = (link) => {
    if (!link.url) return link.href === null ? "(no href)" : `\`${link.href}\``;
    try {
      const u = new URL(link.url);
      return u.protocol === "file:" ? u.pathname : u.href.replace(/^https?:\/\//, "");
    } catch {
      return link.url;
    }
  };
  const findingCell = (link) => link.findings.map((f) => `${f.severity}: ${f.check}`).join("<br>") || "Clear";
  const lines = [];
  lines.push(`# ${option("--title") ?? "Link text"}: draft`, "");
  lines.push(`Scanned ${result.date} with ${result.browser}. Names from ${result.pages.find((p) => p.nameSource)?.nameSource ?? "?"}.`, "");
  lines.push("<!-- Draft from scan-links.mjs. The agent adds: the mode and why, its own judgment of every name, the source location of each finding (codebase mode), and the proposed names. -->", "");
  if (result.repeated.length) {
    lines.push("## Repeated on several pages", "", "Reported once here, left out of the pages below.", "");
    lines.push("| # | Name | Destination | Where | Pages | Findings |", "| --- | --- | --- | --- | --- | --- |");
    for (const [i, r] of result.repeated.entries()) {
      const page = result.pages.find((p) => p.links?.some((l) => l.group === r.key));
      const link = page.links.find((l) => l.group === r.key);
      lines.push(`| R${i + 1} | "${md(link.name)}" | ${md(dest(link))} | ${md(where(link))} | ${r.pages.length} | ${findingCell(link)} |`);
    }
    lines.push("");
  }
  for (const page of result.pages) {
    lines.push(`## ${page.name}`, "");
    if (page.error) {
      lines.push(`Failed: ${page.error}`, "");
      continue;
    }
    const own = page.links.filter((l) => !repeatedKeys.has(l.group));
    lines.push(`${page.url}. The links list as a screen reader shows it: ${page.links.length} links, ${page.links.length - own.length} of them repeated on other pages.`, "");
    for (const w of page.warnings ?? []) lines.push(`> **Warning:** ${w}`, "");
    lines.push("| # | Name | Destination | Where | Findings |", "| --- | --- | --- | --- | --- |");
    for (const link of own) lines.push(`| ${link.id} | "${md(link.name)}" | ${md(dest(link))} | ${md(where(link))} | ${findingCell(link)} |`);
    lines.push("");
  }
  lines.push("## Findings by check", "");
  for (const [check, info] of Object.entries(LT.CHECKS)) {
    const hits = [];
    const seen = new Set();
    for (const page of result.pages.filter((p) => !p.error)) {
      for (const link of page.links) {
        const f = link.findings.find((x) => x.check === check);
        if (!f || seen.has(link.group)) continue;
        seen.add(link.group);
        hits.push(`- ${repeatedKeys.has(link.group) ? "repeated" : page.name} #${link.id} "${md(link.name)}" → ${md(dest(link))}: ${md(f.detail)}`);
      }
    }
    if (!hits.length) continue;
    lines.push(`### ${info.title} (${info.severity}; ${info.criterion})`, "", ...hits, "");
  }
  if (dests.length) {
    lines.push("## Destinations", "", "For judging whether each name fits where it goes.", "");
    lines.push("| Destination | Status | Title | h1 | Linked as | Notes |", "| --- | --- | --- | --- | --- | --- |");
    for (const d of dests) {
      const names = new Set();
      for (const page of result.pages.filter((p) => !p.error)) for (const link of page.links) if (link.destination === d.key) names.add(`"${link.name}"`);
      lines.push(`| ${md(d.url.replace(/^https?:\/\//, ""))} | ${d.error ? "failed" : d.status} | ${md(d.title)} | ${md(d.h1)} | ${md([...names].slice(0, 6).join(", "))} | ${md(d.error ?? d.notes?.join("; "))} |`);
    }
    lines.push("");
  }
  await fs.mkdir(path.dirname(path.resolve(draftPath)), { recursive: true });
  await fs.writeFile(draftPath, lines.join("\n"));
  console.log(`Draft: ${path.resolve(draftPath)}`);
}
console.log(`Result: ${path.resolve(outDir, "result.json")} (${driver.name})`);
