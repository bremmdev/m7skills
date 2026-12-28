#!/usr/bin/env node
// Runs scripts/texts.js on the test pages in Chromium and compares every passage's signals with its data-expect.
//
//   node <skill>/tests/check.mjs
//
// Run it from a folder where Playwright (`playwright`, `playwright-core`, `@playwright/test`) is installed. Exits 1
// when a passage gets other signals than expected, or an easy text ranks above the hard one.

import { createRequire } from "node:module";
import { pathToFileURL, fileURLToPath } from "node:url";
import fs from "node:fs/promises";
import path from "node:path";
import { allowed, parseRobots } from "../scripts/robots.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const req = createRequire(path.join(process.cwd(), "noop.js"));
let chromium;
for (const name of ["playwright", "playwright-core", "@playwright/test"]) {
  try {
    const mod = await import(pathToFileURL(req.resolve(name)).href);
    chromium = mod.chromium ?? mod.default?.chromium;
    if (chromium) break;
  } catch {}
}
if (!chromium) {
  console.error(`No Playwright found from ${process.cwd()}`);
  process.exit(1);
}
let failed = 0;
const check = (ok, text) => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${text}`);
};
const source = await fs.readFile(path.join(here, "..", "scripts", "texts.js"), "utf8");
let browser;
let launchError;
for (const options of [{}, { channel: "chrome" }, { channel: "msedge" }]) {
  try {
    browser = await chromium.launch(options);
    break;
  } catch (error) {
    launchError = error;
  }
}
if (!browser) throw launchError;
const page = await browser.newPage();
const scans = {};
for (const file of ["nl.html", "en.html"]) {
  await page.goto(pathToFileURL(path.join(here, file)).href);
  const result = await page.evaluate((src) => (0, eval)(`${src}\n;plainLanguageScan()`), source);
  scans[file] = result;
  const wanted = await page.evaluate(() => document.querySelectorAll("section[data-expect]").length);
  check(result.passages.filter((p) => p.expect !== undefined).length === wanted, `${file}: all ${wanted} passages found`);
  for (const p of result.passages.filter((p) => p.expect !== undefined)) {
    const expected = p.expect.split(/\s+/).filter(Boolean).sort().join(" ");
    const actual = [...new Set(p.signals.map((s) => s.id))].sort().join(" ");
    check(expected === actual, `${file}: ${p.heading}${expected === actual ? "" : `\n       expected: ${expected || "none"}\n       actual:   ${actual || "none"} ${JSON.stringify(p.signals.map((s) => s.detail))}`}`);
  }
  const hard = result.passages.find((p) => /^(Moeilijk|Hard):/.test(p.heading));
  check(result.passages.every((p) => p === hard || p.weight < hard.weight), `${file}: the hard text ranks first`);
}
await browser.close();
const nl = scans["nl.html"];
check(nl.passages[0] && nl.passages.find((p) => /^Moeilijk/.test(p.heading)).facts.longestSentence === 56, "nl.html: the longest sentence has 56 words");
check(!JSON.stringify(nl.passages).includes("navigatietekst"), "nl.html: navigation is left out");
check(nl.unchecked.fr > 0, "nl.html: French is reported as not checked");
check(nl.passages.find((p) => p.heading === "Link als blok").text.includes("aan de eisen voor deze zorg . Ook") || nl.passages.find((p) => p.heading === "Link als blok").text.includes("aan de eisen voor deze zorg. Ook"), "nl.html: a link shown as a block stays in its sentence");
const termText = nl.passages.find((p) => p.heading === "Begrip met uitleg").text;
check(termText.split("\n").includes("Dan betaal je eerst het eigen risico van dit jaar. De rest betalen wij voor je.") && nl.alternatives.explainedTerms[0] === "eigen risico", `nl.html: a term button stays in its sentence, and its explanation is separate${process.env.DEBUG ? termText : ""}`);
check(nl.unchecked.unknown > 0, "nl.html: placeholder text is reported as not checked");
check(nl.files.length === 1, "nl.html: the PDF is listed");
check(nl.hiddenWords > 0, "nl.html: hidden text is counted, not checked");
check(scans["en.html"].alternatives.summary.length === 1, "en.html: the summary is found");
check(scans["en.html"].passages.some((p) => p.lang === "nl"), "en.html: the Dutch passage is checked as Dutch");

const robots = parseRobots("User-agent: *\nDisallow: /rb_\nDisallow: *?pv=\nDisallow: /exact$\nAllow: /rb_ok\nCrawl-delay: 1\n\nUser-agent: other\nDisallow: /");
check(robots.delay === 1, "robots: the crawl delay is read");
for (const [url, ok] of [["/a", true], ["/rb_x", false], ["/rb_ok", true], ["/a?pv=1", false], ["/exact", false], ["/exactly", true]]) check(allowed(robots, `https://example.org${url}`) === ok, `robots: ${url} is ${ok ? "allowed" : "blocked"}`);

console.log(`\n${failed} not as expected.`);
process.exit(failed ? 1 : 0);
