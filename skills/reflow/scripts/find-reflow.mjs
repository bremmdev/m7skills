#!/usr/bin/env node
// Lists the CSS and Tailwind classes in a codebase that often break at 400% zoom: fixed widths, grid columns and flex
// items that can't shrink or never wrap, text that can't wrap, content that's hidden on narrow screens, blocked zoom.
//
//   node find-reflow.mjs [root] [--json]
//
// root defaults to the current folder. Files come from `git ls-files` (tracked and untracked, ignored files left out),
// or from a walk that skips dependency and build folders. Every hit is a lead: many are fine. Whether something breaks
// only shows in a browser: check-reflow.mjs tests that.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const root = path.resolve(args.find((arg) => !arg.startsWith("--")) ?? ".");
const CODE = /\.(m?[jt]sx?|cjs|cts|vue|svelte|astro|html?|hbs|handlebars|ejs|erb|php|twig|liquid|njk|cshtml|razor|jinja2?|j2|mdx)$/i;
const STYLE = /\.(css|scss|sass|less|styl|pcss)$/i;
const SKIP = /(^|\/)(node_modules|\.git|dist|build|out|coverage|\.next|\.nuxt|\.svelte-kit|\.astro|\.output|vendor|reports)\/|\.min\.(js|css)$/;
const TEST = /(\.|_)(spec|test|stories|story)\.|__tests__|(^|\/)(tests?|e2e|cypress|playwright)\//i;

const CHECKS = {
  "zoom-blocked": "Zoom is blocked or limited for people on a phone",
  "root-hides": "The page hides what sticks out: cut off instead of scrolling",
  "fixed-width": "A width or min-width of 18rem (288px) or more, also in a narrow window",
  minmax: "minmax() with a minimum of 16rem or more and no min(): a column can be wider than the window",
  "fr-column": "A column of 1fr never gets narrower than its content, such as a scroll box",
  "wrap-basis": "flex-wrap with flex: 1: the item asks for 0 pixels, so the row never wraps",
  nowrap: "Text that can't wrap",
  truncate: "Text that gets cut off",
  "full-vw": "100vw includes the scrollbar, so the page can get wider than the window",
  "hidden-narrow": "Hidden on a narrow screen: is it somewhere else there?",
  order: "Another order on screen than in the code: does Tab still follow it?",
  fieldset: "A fieldset without min-width: 0 never gets narrower than its content"
};

function listFiles() {
  try {
    return execFileSync("git", ["ls-files", "-co", "--exclude-standard", "-z"], { cwd: root, maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] }).toString("utf8").split("\0").filter(Boolean);
  } catch {
    const files = [];
    const walk = (dir) => {
      for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
        const name = dir ? `${dir}/${entry.name}` : entry.name;
        if (SKIP.test(entry.isDirectory() ? `${name}/` : name)) continue;
        if (entry.isDirectory()) walk(name);
        else files.push(name);
      }
    };
    walk("");
    return files;
  }
}

const px = (value) => {
  const m = /^(-?[\d.]+)(px|rem|em|ch)?$/.exec(value.trim());
  return m ? parseFloat(m[1]) * ({ px: 1, rem: 16, em: 16, ch: 8 }[m[2]] ?? 0) : 0;
};
const hits = [];
const lineOf = (text, index) => text.slice(0, index).split("\n").length;
const blank = (s) => s.replace(/[^\n]/g, " ");

// --- CSS -------------------------------------------------------------------------------------------------------
// Walks the blocks and keeps the selectors and at-rules around each declaration
function readCss(file, text, offset = 0) {
  const css = text.replace(/\/\*[\s\S]*?\*\//g, blank).replace(/(^|\s)\/\/[^\n]*/g, blank);
  const stack = [];
  const wraps = [], basis = [];
  const hit = (check, index, code) => hits.push({ check, file, line: lineOf(text, index) + offset, code: code.replace(/\s+/g, " ").trim().slice(0, 140) });
  for (const m of css.matchAll(/([^{};]*)([{};])/g)) {
    const part = m[1].trim(), index = m.index + m[1].length - m[1].trimStart().length;
    if (m[2] === "{") { stack.push(part); continue; }
    if (part.includes(":")) {
      const context = stack.join(" ");
      const wideOnly = /\((min-width|width\s*>=?)|[\d.]+(px|rem|em)\s*<=?\s*width/.test(context) && !/max-width|width\s*<(?!=?\s*width)/.test(context);
      const narrow = /max-width|\(\s*width\s*<|@media print/.test(context) && !/print/.test(context);
      const selector = stack.filter((s) => !s.startsWith("@")).at(-1) ?? "";
      const colon = part.indexOf(":"), property = part.slice(0, colon).trim().toLowerCase(), value = part.slice(colon + 1).replace(/!important/, "").trim();
      const code = `${selector} { ${property}: ${value} }`;
      if (!wideOnly && /^(width|min-width|inline-size|min-inline-size)$/.test(property) && px(value) >= 288) hit("fixed-width", index, code);
      if (/^(grid-template-columns|grid|grid-template|grid-auto-columns)$/.test(property)) {
        if (!wideOnly) for (const g of value.matchAll(/minmax\(\s*([\d.]+\w+)\s*,/g)) if (px(g[1]) >= 256) { hit("minmax", index, code); break; }
        if (/(^|[\s,(])[\d.]*fr\b/.test(value.replace(/minmax\([^()]*(\([^()]*\)[^()]*)*\)/g, ""))) hit("fr-column", index, code);
      }
      if ((property === "flex-wrap" || property === "flex-flow") && /\bwrap\b/.test(value) && !/nowrap/.test(value)) wraps.push(selector);
      if (property === "flex" && /^(1|1 1 0(px|%)?|1 1|auto 0)$/.test(value)) basis.push([index, code, selector]);
      if (property === "white-space" && /nowrap/.test(value) && !/clip|sr-only|visually|hidden|screen-reader/i.test(selector)) hit("nowrap", index, code);
      if (property === "text-overflow" || property === "-webkit-line-clamp") hit("truncate", index, code);
      if (/width|inline-size/.test(property) && !property.startsWith("max") && /\b100vw\b/.test(value)) hit("full-vw", index, code);
      if (/^overflow(-x|-inline)?$/.test(property) && /^(hidden|clip)/.test(value) && /(^|[\s,])(html|body|:root|#root|#app|#__next)\s*($|,)/.test(selector)) hit("root-hides", index, code);
      if (narrow && property === "display" && value === "none") hit("hidden-narrow", index, code);
      if ((property === "order" && value !== "0") || (property === "flex-direction" && /reverse/.test(value))) hit("order", index, code);
    }
    if (m[2] === "}") stack.pop();
  }
  // A flex: 1 inside a row that wraps: the selector of the row is part of the selector of the item
  for (const [index, code, selector] of basis) if (wraps.some((w) => w && selector !== w && selector.startsWith(w.split(",")[0].trim()))) hit("wrap-basis", index, code);
}

// --- Tailwind and markup ---------------------------------------------------------------------------------------
const WIDE = /^(sm|md|lg|xl|2xl|\dxl|min-\[.+\]|@(sm|md|lg|xl|\d?xl|xs|\d?xs|min-.+|\[.+\]))$/;
const NARROW = /^(max-.+|@max-.+)$/;
const size = (v) => (v.startsWith("[") ? px(v.slice(1, -1)) : /^\d+(\.\d+)?$/.test(v) ? v * 4 : ({ xs: 320, sm: 384, md: 448, lg: 512, xl: 576 }[v] ?? 0));

function readMarkup(file, text) {
  const hit = (check, index, code) => hits.push({ check, file, line: lineOf(text, index), code: code.replace(/\s+/g, " ").trim().slice(0, 140) });
  for (const m of text.matchAll(/<meta[^>]*viewport[^>]*>/gi)) if (/user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*[0-4](\.\d+)?\b/i.test(m[0])) hit("zoom-blocked", m.index, m[0]);
  const rows = [];
  for (const m of text.matchAll(/(["'`])((?:(?!\1)[^\\\n]|\n(?=[\s\w:[\]@/().,%#-]*\1)){2,600})\1/g)) {
    const classes = m[2].split(/\s+/).filter(Boolean);
    const plain = new Set(), wide = new Set();
    for (const c of classes) {
      const parts = c.match(/(?:\[[^\]]*\]|[^:[\]])+/g) ?? [];
      const name = (parts.at(-1) ?? "").replace(/^!|!$/g, ""), before = parts.slice(0, -1);
      const onlyWide = before.some((v) => WIDE.test(v)), onlyNarrow = before.some((v) => NARROW.test(v));
      (onlyWide ? wide : plain).add(name);
      const w = /^(?:min-)?w-(.+)$/.exec(name);
      if (w && !onlyWide && size(w[1]) >= 288) hit("fixed-width", m.index, c);
      if (/^(min-)?w-(screen|\[100vw\])$/.test(name)) hit("full-vw", m.index, c);
      const cols = /^(?:grid|auto)-cols-\[(.+)\]$/.exec(name)?.[1];
      if (cols) {
        if (!onlyWide) for (const g of cols.matchAll(/minmax\(([\d.]+\w+),/g)) if (px(g[1]) >= 256) { hit("minmax", m.index, c); break; }
        if (/(^|[_,(])[\d.]*fr\b/.test(cols.replace(/minmax\([^()]*(\([^()]*\)[^()]*)*\)/g, ""))) hit("fr-column", m.index, c);
      }
      if (name === "whitespace-nowrap") hit("nowrap", m.index, c);
      if (name === "truncate" || name === "text-ellipsis" || /^line-clamp-\d/.test(name)) hit("truncate", m.index, c);
      if (onlyNarrow && (name === "hidden" || name === "sr-only")) hit("hidden-narrow", m.index, c);
      if (/^-?order-/.test(name) || /^flex-(row|col)-reverse$/.test(name)) hit("order", m.index, c);
    }
    if (plain.has("hidden") && [...wide].some((c) => /^(block|flex|grid|inline|inline-flex|inline-block|table|table-cell)$/.test(c))) hit("hidden-narrow", m.index, m[2]);
    if (plain.has("flex-wrap")) rows.push(lineOf(text, m.index));
    if (plain.has("flex-1") && ![...plain].some((c) => /^(basis-|min-w-(?!0$))/.test(c)) && rows.some((line) => lineOf(text, m.index) - line >= 0 && lineOf(text, m.index) - line <= 40)) hit("wrap-basis", m.index, m[2]);
  }
  for (const m of text.matchAll(/<fieldset\b[^>]*>/g)) if (!/min-w-0/.test(m[0])) hit("fieldset", m.index, m[0]);
  for (const m of text.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)) readCss(file, m[1], lineOf(text, m.index + m[0].indexOf(">")) - 1);
}

let count = 0, fieldsetReset = false;
for (const name of listFiles()) {
  if (SKIP.test(name) || TEST.test(name) || !(CODE.test(name) || STYLE.test(name))) continue;
  let text;
  try {
    if (fs.statSync(path.join(root, name)).size > 1_000_000) continue;
    text = fs.readFileSync(path.join(root, name), "utf8");
  } catch {
    continue;
  }
  count++;
  if (STYLE.test(name)) {
    readCss(name, text);
    if (/fieldset[^{}]*\{[^}]*min-(width|inline-size)\s*:\s*0/.test(text)) fieldsetReset = true;
  } else readMarkup(name, text);
}
const kept = hits.filter((h) => !(fieldsetReset && h.check === "fieldset"));

if (args.includes("--json")) console.log(JSON.stringify({ root, files: count, hits: kept }, null, 2));
else {
  console.log(`${count} files in ${root}`);
  for (const [check, what] of Object.entries(CHECKS)) {
    const mine = kept.filter((h) => h.check === check);
    if (!mine.length) continue;
    console.log(`\n${check} (${mine.length}): ${what}`);
    for (const h of mine.slice(0, 40)) console.log(`  ${h.file}:${h.line}  ${h.code}`);
    if (mine.length > 40) console.log(`  … and ${mine.length - 40} more (--json shows all)`);
  }
  const none = Object.keys(CHECKS).filter((c) => !kept.some((h) => h.check === c));
  if (none.length) console.log(`\nNot found: ${none.join(", ")}`);
}
