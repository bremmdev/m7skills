#!/usr/bin/env node
// Runs check-reflow.mjs on small pages with one known problem each, and find-reflow.mjs on a few files, and compares
// the findings.
//
//   node <skill>/tests/check.mjs
//
// Run it from a folder where Playwright or Puppeteer is installed. Exits 1 when something gets other findings.

import { execFile, execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const P = "<p>A paragraph of ordinary text that is long enough to take more than one line in a narrow window.</p>";
const page = (css, body) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>t</title><style>*{box-sizing:border-box}body{margin:16px;font:16px/1.5 Arial}${css}</style><body>${body}</body></html>`;
const ROW = `<form><label for="e">Email</label><div class="row"><input id="e" type="email"><button>Subscribe</button></div></form>`;
const TABLE = `<table><tr>${"<th>Heading</th>".repeat(9)}</tr><tr>${"<td>Value</td>".repeat(9)}</tr></table>`;
const MENU = `<ul><li><a href="/a">Products</a></li><li><a href="/b">Prices</a></li></ul>`;
const FORM = `<button id="r" aria-expanded="false" onclick="this.setAttribute('aria-expanded',this.getAttribute('aria-expanded')!=='true');document.querySelector('nav').classList.toggle('open')">Report</button><nav><div class="r"><span>Do you know what the right information is? Then add it here.</span></div></nav>${P}`;
const OPEN = `onclick="const o=this.getAttribute('aria-expanded')==='true';this.setAttribute('aria-expanded',!o);document.querySelector('nav').classList.toggle('open',!o)"`;

// name: [page, expected checks ("?" = allowed), severity of the first, plan options, and `detail`: text in a finding]
const CASES = {
  good: [page("", `<h1>Title</h1>${P}${P}`), ""],
  "fixed-width": [page(".a{width:600px}", `<div class="a">${P}</div>`), "page-scrolls", "Failure"],
  "hidden-by-window": [page("body{overflow-x:hidden}.a{width:600px}", `<div class="a">${P}</div>`), "cut-off-by-window", "Failure"],
  "clipped-by-window": [page("html{overflow-x:clip}.a{width:600px}", `<div class="a">${P}</div>`), "cut-off-by-window", "Failure"],
  "cut-by-box": [page(".b{overflow:hidden}.a{width:600px}", `<div class="b"><div class="a">${P}</div></div>`), "cut-off", "Failure"],
  "cut-in-height": [page(".b{overflow:hidden;height:40px}", `<div class="b">${P}</div>`), "cut-off", "Failure"],
  ellipsis: [page(".b{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}", `<div class="b">This sentence fits in a wide window but not in a narrow one</div>`), "truncated", "Should fix"],
  "cut-at-100-too": [page(".b{overflow:hidden;white-space:nowrap;width:100px}", `<div class="b">This sentence never fits</div>`), "cut-off", "Lead"],
  nowrap: [page("p{white-space:nowrap}", P), "page-scrolls", "Failure"],
  "long-word": [page("", "<h1>Arbeidsongeschiktheidsverzekeringsmaatschappij</h1>"), "page-scrolls", "Failure"],
  "broken-word": [page("h1{overflow-wrap:break-word}", "<h1>Arbeidsongeschiktheidsverzekeringsmaatschappij</h1>"), "broken-words", "Should fix"],
  "broken-in-column": [page(".g{display:grid;grid-template-columns:200px minmax(0,1fr)}a{overflow-wrap:break-word}", `<div class="g"><span>1</span><a href="/a">Announcements, authentication</a></div>`), "broken-words", "Should fix", { detail: "Announce" }],
  "broken-url": [page("p{overflow-wrap:break-word}", "<p>https://www.example.com/a/very/long/address/that/does/not/fit/in/the/window and averylongfilename_without_spaces.html</p>"), ""],
  "soft-hyphen": [page("h1{overflow-wrap:break-word}", "<h1>Arbeids&shy;ongeschiktheids&shy;verzekerings&shy;maatschappij</h1>"), ""],
  "only-between": [page("@media(min-width:500px) and (max-width:700px){.a{width:800px}}", `<div class="a">${P}</div>`), "page-scrolls", "Should fix"],
  "button-pushed-out": [page(".row{display:flex;gap:12px}input{flex:1}button{flex:none;width:180px}", ROW), "page-scrolls narrow-field?", "Failure"],
  "field-shrinks": [page(".row{display:flex;gap:12px}input{flex:1;min-width:0;width:0}button{width:180px}", ROW), "narrow-field", "Should fix"],
  "field-with-padding": [page("input{padding:0 40px;width:600px}@media(max-width:700px){input{width:262px}}", `<label>Email <input type="email"></label>${P}`), ""],
  "field-short-value": [page(".row{display:flex;gap:12px}input{flex:1;min-width:0;width:0}button{flex:none;width:190px}", ROW.replace('type="email"', 'type="text" value="hi"')), "narrow-field", "Lead"],
  "field-wraps": [page(".row{display:flex;flex-wrap:wrap;gap:12px}input{flex:1 1 14rem;min-width:0}", ROW), ""],
  "table-loose": [page("table{min-width:700px}", `${P}${TABLE}`), "page-scrolls-two-way", "Should fix"],
  "table-in-box": [page(".b{overflow-x:auto}table{min-width:700px}", `${P}<div class="b">${TABLE}</div>`), ""],
  "box-in-1fr": [page("body{display:grid;grid-template-columns:1fr}.b{overflow-x:auto}table{min-width:700px}", `<main>${P}<div class="b">${TABLE}</div></main>`), "page-scrolls", "Failure"],
  "box-in-minmax": [page("body{display:grid;grid-template-columns:minmax(0,1fr)}.b{overflow-x:auto}table{min-width:700px}", `<main>${P}<div class="b">${TABLE}</div></main>`), ""],
  "text-in-box": [page(".b{overflow-x:auto}.a{width:600px}", `<div class="b"><div class="a">${P}</div></div>`), "text-scrolls", "Failure"],
  "caption-in-box": [page(".b{overflow-x:auto}table{min-width:700px}caption{text-align:left}", `<div class="b">${TABLE.replace("<table>", "<table><caption>All the values for this year, by month and city</caption>")}</div>`), "caption-scrolls", "Should fix"],
  code: [page("pre{overflow-x:auto}", `${P}<pre>const answer = await fetch("https://example.com/a/long/address/that/goes/on");</pre>`), ""],
  carousel: [page(".b{overflow-x:auto;display:flex}.b>div{flex:0 0 260px}", `<div class="b">${`<div>${P}</div>`.repeat(4)}</div>`), "scroll-box?", ""],
  "box-no-keyboard": [page(".b{overflow-x:auto}table{min-width:700px}", `<div class="b" onkeydown="event.preventDefault()">${TABLE}</div>`), "scroll-box-keyboard", "Failure"],
  "wide-image": [page("img{width:600px;height:50px}", `${P}<img alt="A view" src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==">`), "page-scrolls-two-way", "Should fix"],
  sticky: [page("header{position:sticky;top:0;height:120px;background:#eee}", `<header>Site</header>${P.repeat(20)}`), "sticky-height", "Should fix"],
  disappears: [page("@media(max-width:600px){aside{display:none}}", `${P}<aside>Opening hours on Monday</aside>`), "missing", "Lead"],
  "behind-button": [page("button{display:none}@media(max-width:600px){button{display:block}nav:not(.open){display:none}}", `<button aria-expanded="false" ${OPEN}>Menu</button><nav>${MENU}</nav>${P}`), ""],
  "narrow-menu": [page("button{display:none}nav a{display:block;width:500px}nav:not(.open){display:none}@media(max-width:600px){button{display:block}}", `<button aria-expanded="false" ${OPEN}>Menu</button><nav>${MENU}</nav>${P}`), "page-scrolls", "Failure", { narrowActions: [{ click: "button" }] }],
  "narrow-menu-from": [page("button{display:none}nav a{display:block;width:500px}nav:not(.open){display:none}@media(max-width:700px){button{display:block}}@media(max-width:400px){nav a{width:auto}}", `<button ${OPEN}>Menu</button><nav>${MENU}</nav>${P}`).replace("</nav>", "</nav><p>At 200% it needs 700px</p>").replace("width:500px", "width:700px"), "page-scrolls", "Should fix", { narrowActions: [{ click: "button" }], narrowFrom: 200 }],
  "cut-after-press": [page("body{overflow-x:hidden}nav:not(.open){display:none}.r{display:flex}.r span{flex:0 0 auto}", FORM), "cut-off-by-window", "Failure", { detail: "flex-shrink: 1" }],
  "cut-in-card-after-press": [page("nav{overflow:hidden}nav:not(.open){display:none}.r{display:flex}.r span{flex:0 0 auto}", FORM), "cut-off", "Failure", { detail: 'After pressing "Report"' }],
  "skipped-button": [page("body{overflow-x:hidden}nav:not(.open){display:none}.r{display:flex}.r span{flex:0 0 auto}", FORM), "", "", { skip: ["#r"] }],
  "button-leaves": [page("", `<button aria-expanded="false" onclick="location.href='/good'">Go</button>${P}`), "not-tested", "Lead"],
  "behind-tab": [page("#b{display:none}@media(min-width:601px){#b{display:block}}", `<div role="tablist"><button role="tab" aria-selected="true">One</button><button role="tab" aria-selected="false" onclick="document.getElementById('b').style.display='block'">Two</button></div><p id="b">The second panel</p>`), ""],
  "closes-on-zoom": [page("nav:not(.open){display:none}", `<button aria-expanded="false" ${OPEN}>Menu</button><nav>${MENU}</nav><script>addEventListener('resize',()=>{document.querySelector('button').setAttribute('aria-expanded',false);document.querySelector('nav').classList.remove('open')})</script>`), "state-gone", "Lead", { actions: [{ click: "button" }] }],
  "not-in-tab-order": [page("button{display:none}@media(max-width:600px){button{display:block}}", `${P}<button tabindex="-1" aria-hidden="true">Show on map</button>`), "not-in-tab-order", "Lead"],
  "closed-drawer": [page("body{overflow-x:hidden}aside{position:fixed;top:0;left:100%;width:100%;height:100%;background:#eee}", `${P.repeat(20)}<aside>Filters</aside>`), ""],
  "panel-low": [page("[role=dialog]{position:fixed;inset:0;display:flex;flex-direction:column;background:#fff}[role=dialog] div{overflow:auto;flex:1}h2,footer{flex:none;height:70px;margin:0}", `<div role="dialog" aria-label="Filters"><h2>Filters</h2><div tabindex="0">${P.repeat(20)}</div><footer><button>Apply</button></footer></div>`), "sticky-height", "Should fix", { detail: "in the open panel" }],
  "panel-fine": [page("[role=dialog]{position:fixed;inset:0;display:flex;flex-direction:column;background:#fff}[role=dialog] div{overflow:auto;flex:1}footer{flex:none;height:60px}", `<div role="dialog" aria-label="Filters"><div tabindex="0">${P.repeat(20)}</div><footer><button>Apply</button></footer></div>`), ""],
  "field-grows": [page("input{width:60px;padding:0 40px}input:focus{width:280px}@media(min-width:900px){input{width:400px}}", `<label>Search <input type="search"></label>${P}`), ""],
  "field-collapsed": [page("input{width:60px;padding:0 40px}@media(min-width:900px) and (max-width:1100px){input{width:50px}}", `<label>Search <input type="search"></label>${P}`), ""],
  bullet: [page("span{margin-right:8px}", "<p><span>•</span>Fall prevention</p>"), ""],
  "label-hidden": [page("@media(max-width:600px){label{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}}", ROW), "missing", "Lead"],
  "off-canvas": [page("nav{position:absolute;left:100%;top:0;width:200px}body{overflow-x:hidden}", `<nav>${MENU}</nav>${P}`), ""],
  "screen-reader-only": [page(".s{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}", `${P}<span class="s">A long text that only a screen reader reads out loud to people</span>`), ""],
  "margin-as-space": [page("span{margin-left:8px}", "<p>Email<span>required</span></p>"), "no-space", "Should fix"],
  "margin-after-label": [page("span{margin-right:8px}", "<p><span>+ dat.</span>to harm</p>"), "no-space", "Should fix"],
  "footnote": [page("", "<p>A claim<sup>1</sup>and more, <b>bold</b>face, and/<i>or</i></p>"), ""],
  "real-space": [page("span{margin-left:8px}", "<p>Email <span>required</span></p>"), ""]
};

const server = http.createServer((q, r) => {
  const found = CASES[q.url.slice(1)];
  r.statusCode = found ? 200 : 404;
  r.setHeader("content-type", "text/html");
  r.end(found?.[0] ?? "");
}).listen(0);
const base = `http://localhost:${server.address().port}`;
const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "reflow-"));
const script = path.join(here, "..", "scripts", "check-reflow.mjs");
// Four browsers at the same time, each with a quarter of the pages
const shards = await Promise.all([0, 1, 2, 3].map(async (shard) => {
  const dir = path.join(tmp, String(shard)), plan = path.join(tmp, `${shard}.json`);
  const pages = Object.keys(CASES).filter((_, i) => i % 4 === shard).map((name) => ({ name, url: `${base}/${name}`, ...CASES[name][3] }));
  await fs.writeFile(plan, JSON.stringify({ settle: 50, settleAfter: 60, zooms: [200, 400], pages }));
  const output = await new Promise((resolve) => execFile(process.execPath, [script, plan, "--out", dir], (error, out, err) => resolve(out + err)));
  try {
    return JSON.parse(await fs.readFile(path.join(dir, "result.json"), "utf8"));
  } catch {
    console.error(output);
    process.exit(1);
  }
}));
server.close();

let failed = 0;
function compare(name, got, expected, details, severity, first) {
  const wanted = expected.split(" ").filter(Boolean);
  const ok = wanted.every((w) => w.endsWith("?") || got.includes(w)) && got.every((g) => wanted.includes(g) || wanted.includes(`${g}?`)) && (!severity || severity === first);
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name.padEnd(22)} ${got.join(" ") || "Clear"}${ok ? "" : `   expected: ${expected || "Clear"} ${severity ?? ""}`}`);
  if (!ok) for (const d of details) console.log(`       ${d}`);
}
const pages = shards.flatMap((s) => s.pages);
if (pages.length !== Object.keys(CASES).length) throw new Error("Some pages were not tested");
for (const p of pages) {
  const [, expected, severity] = CASES[p.name];
  const f = p.findings ?? [];
  const wanted = CASES[p.name][3]?.detail;
  if (wanted && !f.some((x) => x.detail.includes(wanted))) f.push({ check: `no-detail(${wanted})`, severity: "", detail: f.map((x) => x.detail).join(" / ") });
  compare(p.name, p.error ? ["ERROR"] : [...new Set(f.map((x) => x.check))], expected, p.error ? [p.error] : f.map((x) => `${x.severity} ${x.check}: ${x.detail}`), severity, f[0]?.severity);
}

// --- The inventory --------------------------------------------------------------------------------------------
const FILES = {
  "fixed.css": [".a { width: 600px; }", "fixed-width"],
  "fixed-wide-only.css": ["@media (min-width: 60rem) {\n  .a { width: 600px; }\n}", ""],
  "max.css": [".a { max-width: 600px; width: 100%; }", ""],
  "minmax.css": [".a { display: grid; grid-template-columns: repeat(auto-fill, minmax(20rem, 1fr)); }", "minmax"],
  "minmax-min.css": [".a { grid-template-columns: repeat(auto-fill, minmax(min(100%, 20rem), 1fr)); }", ""],
  "fr.css": [".a { grid-template-columns: 16rem 1fr; }", "fr-column"],
  "fr-zero.css": [".a { grid-template-columns: minmax(0, 1fr); }", ""],
  "wrap.css": [".a { display: flex; flex-wrap: wrap; }\n.a input { flex: 1; }", "wrap-basis"],
  "nowrap.css": [".a { white-space: nowrap; }", "nowrap"],
  "vw.css": [".a { width: 100vw; }", "full-vw"],
  "root.css": ["body { overflow-x: hidden; }", "root-hides"],
  "comment.css": ["/* .a { width: 600px; } */", ""],
  "tw.tsx": [`<div className="w-[600px] sm:flex" />`, "fixed-width"],
  "tw-wide.tsx": [`<div className="md:w-96 max-w-96" />`, ""],
  "tw-wrap.tsx": [`<form className="flex flex-wrap gap-2">\n  <input className="min-w-0 flex-1" />\n</form>`, "wrap-basis"],
  "tw-wrap-min.tsx": [`<form className="flex flex-wrap gap-2">\n  <input className="min-w-48 flex-1" />\n</form>`, ""],
  "tw-hide.tsx": [`<p className="max-sm:hidden">a</p><p className="hidden md:block">b</p>`, "hidden-narrow"],
  "tw-fr.tsx": [`<div className="grid grid-cols-[16rem_1fr]" />`, "fr-column"],
  "tw-cols.tsx": [`<div className="grid grid-cols-2 whitespace-nowrap" />`, "nowrap"],
  "zoom.html": [`<meta name="viewport" content="width=device-width, user-scalable=no">`, "zoom-blocked"]
};
const repo = path.join(tmp, "repo");
await fs.mkdir(repo);
for (const [name, [text]] of Object.entries(FILES)) await fs.writeFile(path.join(repo, name), text);
const hits = JSON.parse(execFileSync(process.execPath, [path.join(here, "..", "scripts", "find-reflow.mjs"), repo, "--json"]).toString()).hits;
for (const [name, [, expected]] of Object.entries(FILES)) {
  const mine = hits.filter((h) => h.file === name);
  compare(name, [...new Set(mine.map((h) => h.check))], expected, mine.map((h) => `${h.check} line ${h.line}: ${h.code}`));
}

await fs.rm(tmp, { recursive: true, force: true });
console.log(`\n${pages.length} pages and ${Object.keys(FILES).length} files, ${failed} not as expected. ${shards[0].browser}`);
process.exit(failed ? 1 : 0);
