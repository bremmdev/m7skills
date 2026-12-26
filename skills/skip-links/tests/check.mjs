#!/usr/bin/env node
// Runs check-skip-links.mjs on small pages with one known problem each, and compares the findings.
//
//   node <skill>/tests/check.mjs
//
// Run it from a folder where Playwright or Puppeteer is installed. Exits 1 when a page gets other findings.

import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HIDE = "position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap";
const CSS = `.skip{position:absolute;top:8px;left:8px;background:#fff;z-index:9} .skip:not(:focus){${HIDE}} #content{scroll-margin-top:16px}`;
const LINK = `<a class="skip" href="#content">Skip to content</a>`;
const NAV = `<header><nav>${[1, 2, 3, 4, 5].map((n) => `<a href="/${n}">Menu ${n}</a> `).join("")}</nav></header>`;
const MAIN = `<main><h1 id="content" tabindex="-1">Title</h1><p><a href="/a">First link</a> <a href="/b">Second link</a></p><div style="height:3000px"></div></main>`;
const filters = (n) => `<form aria-label="Filters">${Array.from({ length: n }, (_, i) => `<label><input type="checkbox"> Filter ${i + 1}</label> `).join("")}</form>`;
const page = ({ css = CSS, link = LINK, nav = NAV, main = MAIN, extra = "" } = {}) => `<!doctype html><html lang="en"><meta charset="utf-8"><title>t</title><style>${css}</style><body>${link}${nav}${main}${extra}</body></html>`;

const CASES = {
  good: [page(), ""],
  "always-visible": [page({ css: "#content{scroll-margin-top:16px}" }), ""],
  "cookie-banner-first": [page({ link: `<div class="cookie-banner"><button>Accept</button><button>Reject</button></div>${LINK}` }), ""],
  "banner-closed-first": [page({ link: `<div id="b" role="dialog"><button onclick="document.getElementById('b').remove()">Close</button></div>${LINK}` }), "", [{ click: "#b button" }]],
  "banner-open": [page({ link: `<dialog id="b"><button>Accept</button><button>Reject</button></dialog>${LINK}`, extra: "<script>document.getElementById('b').showModal()</script>" }), "not-tested"],
  "slides-into-view": [page({ css: `.skip{position:absolute;top:8px;left:8px;background:#fff;z-index:9;transition:translate .2s} .skip:not(:focus){translate:0 -200%} #content{scroll-margin-top:16px}` }), ""],
  "few-stops-no-link": [page({ link: "", nav: `<header><a href="/">Home</a></header>` }), ""],
  "none": [page({ link: "" }), "no-skip-link"],
  "stays-hidden": [page({ css: `.skip{${HIDE}} #content{scroll-margin-top:16px}` }), "hidden-on-focus"],
  "off-screen": [page({ css: `.skip{position:absolute;left:-9999px} #content{scroll-margin-top:16px}` }), "hidden-on-focus"],
  "display-none": [page({ css: `.skip{display:none} .skip:focus{display:block}` }), "not-reachable"],
  "under-header": [page({ css: `body{padding-top:80px} .skip{position:absolute;top:8px;left:8px;z-index:1} .bar{position:fixed;inset:0 0 auto;height:60px;background:#eee;z-index:5} #content{scroll-margin-top:80px}`, extra: `<div class="bar">Bar</div>` }), "covered"],
  "header-over-target": [page({ css: `${CSS} .bar{position:fixed;inset:0 0 auto;height:60px;background:#eee;z-index:5}`, extra: `<div class="bar">Bar</div>` }), "target-covered"],
  "focus-visible": [page({ css: CSS.replace(":not(:focus)", ":not(:focus-visible)") }), "only-focus-visible"],
  "gone-target": [page({ main: MAIN.replace('id="content"', "") }), "target-missing"],
  "two-ids": [page({ extra: `<p id="content">Second</p>` }), "duplicate-id"],
  "only-scrolls": [page({ link: LINK.replace("<a ", `<a onclick="event.preventDefault();document.getElementById('content').scrollIntoView()" `) }), "focus-not-moved"],
  "no-tabindex": [page({ main: MAIN.replace(' tabindex="-1"', "") }), "target-without-focus"],
  "no-indicator": [page({ css: `${CSS} #content{outline:none}` }), "target-no-indicator"],
  "cut-off": [page({ css: CSS.replace("scroll-margin-top:16px", "outline-offset:2px") }), "indicator-cut-off"],
  "in-nav": [page({ link: `<nav aria-label="Skip">${LINK}</nav>` }), "in-nav"],
  "in-header": [page({ link: "", nav: NAV.replace("<header>", `<header>${LINK}`) }), ""],
  "after-logo": [page({ link: `<a href="/">Logo</a>${LINK}` }), "not-first"],
  "says-skip": [page({ link: LINK.replace("Skip to content", "Skip navigation") }), "vague-text"],
  "nothing-to-skip": [page({ nav: "" }), "skips-little"],
  "filters": [page({ main: `<main><h1 id="content" tabindex="-1">Search</h1>${filters(10)}<h2>Results</h2>${"<p><a href='/r'>Result</a></p>".repeat(6)}</main>` }), "indicator-cut-off? long-block"],
  "filters-with-link": [page({ main: `<main><h1 id="content" tabindex="-1">Search</h1><a href="#results">Go to results</a>${filters(10)}<h2 id="results" tabindex="-1" style="scroll-margin-top:16px">Results</h2>${"<p><a href='/r'>Result</a></p>".repeat(6)}<div style="height:2000px"></div></main>` }), ""],
  "three-links": [page({ link: `${LINK}<a class="skip" href="#nav">Skip to menu</a><a class="skip" href="#end">Skip to footer</a>`, nav: NAV.replace("<nav", '<nav id="nav" tabindex="-1" style="scroll-margin-top:16px"'), extra: `<footer id="end" tabindex="-1" style="scroll-margin-top:16px"><a href="/f">Contact</a></footer>` }), "many-skip-links skips-little"]
};

const server = http.createServer((q, r) => {
  const found = CASES[q.url.slice(1)];
  r.statusCode = found ? 200 : 404;
  r.setHeader("content-type", "text/html");
  r.end(found?.[0] ?? "");
}).listen(0);
const base = `http://localhost:${server.address().port}`;
const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "skip-links-"));
const script = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "scripts", "check-skip-links.mjs");
// Four browsers at the same time, each with a quarter of the pages
const shards = await Promise.all([0, 1, 2, 3].map(async (shard) => {
  const dir = path.join(tmp, String(shard)), plan = path.join(tmp, `${shard}.json`);
  const pages = Object.keys(CASES).filter((_, i) => i % 4 === shard).map((name) => ({ name, url: `${base}/${name}`, actions: CASES[name][2] }));
  await fs.writeFile(plan, JSON.stringify({ settle: 50, settleAfter: 100, viewports: [{ width: 1000, height: 600 }], pages }));
  const output = await new Promise((resolve) => execFile(process.execPath, [script, plan, "--out", dir], (error, out, err) => resolve(out + err)));
  try {
    return JSON.parse(await fs.readFile(path.join(dir, "result.json"), "utf8"));
  } catch {
    console.error(output);
    process.exit(1);
  }
}));
server.close();
const result = { browser: shards[0].browser, pages: shards.flatMap((s) => s.pages) };
if (result.pages.length !== Object.keys(CASES).length) throw new Error("Some pages were not tested");
let failed = 0;
for (const p of result.pages) {
  const wanted = CASES[p.name][1].split(" ").filter(Boolean);
  const got = [...new Set((p.findings ?? []).map((f) => f.check))];
  const ok = !p.error && wanted.every((w) => w.endsWith("?") || got.includes(w)) && got.every((g) => wanted.includes(g) || wanted.includes(`${g}?`));
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${p.name.padEnd(20)} ${got.join(" ") || "Clear"}${ok ? "" : `   expected: ${wanted.join(" ") || "Clear"}`}`);
  if (!ok) for (const f of p.findings ?? []) console.log(`       ${f.check}: ${f.detail}`);
  if (p.error) console.log(`       ${p.error}`);
}
await fs.rm(tmp, { recursive: true, force: true });
console.log(`\n${result.pages.length} pages, ${failed} not as expected. ${result.browser}`);
process.exit(failed ? 1 : 0);
