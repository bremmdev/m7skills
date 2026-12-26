#!/usr/bin/env node
// Lists what in a codebase makes its skip links: the links and their texts, the templates that write <body>, the
// targets, the CSS that hides and shows them, and scripts that take over the click.
//
//   node find-skip-links.mjs [root] [--json]
//
// root defaults to the current folder. Files come from `git ls-files` (tracked and untracked, ignored files left out),
// or from a walk that skips dependency and build folders. Every hit is a lead: read the code around it. Whether a
// skip link works only shows in a browser: check-skip-links.mjs tests that.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const args = process.argv.slice(2);
const root = path.resolve(args.find((arg) => !arg.startsWith("--")) ?? ".");
const context = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "skip-links.js"), "utf8"), context);
const { TEXT, CLASS } = context.SKIP_LINKS;

const CODE = /\.(m?[jt]sx?|cjs|cts|vue|svelte|astro|html?|hbs|handlebars|ejs|erb|php|twig|liquid|njk|cshtml|razor|jinja2?|j2|py|rb)$/i;
const STYLE = /\.(css|scss|sass|less|styl|pcss)$/i;
const STRINGS = /\.(json|ya?ml|po|properties|resx|xlf|xliff|arb)$/i;
const SKIP = /(^|\/)(node_modules|\.git|dist|build|out|coverage|\.next|\.nuxt|\.svelte-kit|\.astro|\.output|vendor|reports)\/|(^|\/)(package(-lock)?\.json|pnpm-lock\.yaml|composer\.lock)$/;
const TEST = /(\.|_)(spec|test|stories|story)\.|__tests__|(^|\/)(tests?|e2e|cypress|playwright)\//i;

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

const files = [];
let tests = 0;
for (const name of listFiles()) {
  if (SKIP.test(name) || !(CODE.test(name) || STYLE.test(name) || STRINGS.test(name))) continue;
  let text;
  try {
    if (fs.statSync(path.join(root, name)).size > 1_000_000) continue;
    text = fs.readFileSync(path.join(root, name), "utf8");
  } catch {
    continue;
  }
  if (TEST.test(name)) { if (/skip-?(link|nav|to)/i.test(text)) tests++; continue; }
  files.push({ name, text });
}
const lineOf = (text, index) => text.slice(0, index).split("\n").length;
const short = (s) => s.replace(/\s+/g, " ").trim().slice(0, 150);

const out = { links: [], documents: [], targets: [], styles: [], scripts: [], strings: [] };
const ids = new Set(), classes = new Set(["skip-link", "skiplink", "skip-nav", "skipnav", "skip-to-content", "skip-to-main"]);

// An opening tag, with attribute values in {} or quotes, and the text after it
const ANCHOR = /<(a|Link|SkipLink|SkipNav\w*|SkipToContent|SkipTo\w*)\b((?:"[^"]*"|'[^']*'|\{[^{}]*\}|=>|[^>"'{])*)>([^<]{0,200})/g;
for (const { name, text } of files.filter((f) => CODE.test(f.name))) {
  let has = false;
  for (const m of text.matchAll(ANCHOR)) {
    const href = m[2].match(/\b(?:href|to)\s*=\s*\{?\s*["'`]([^"'`]*)["'`]/)?.[1];
    const cls = m[2].match(/\bclass(?:Name)?\s*=\s*\{?\s*["'`]([^"'`]*)["'`]/)?.[1] ?? "";
    const component = m[1].startsWith("Skip");
    if (!component && !(href?.includes("#") && (CLASS.test(cls) || TEXT.test(m[3]) || /skip/i.test(m[3])))) continue;
    has = true;
    out.links.push({ at: `${name}:${lineOf(text, m.index)}`, code: short(m[0]) });
    if (href?.split("#")[1]) ids.add(href.split("#")[1]);
    for (const c of cls.split(/\s+/)) if (CLASS.test(c)) classes.add(c);
  }
  const body = text.search(/<body\b/i);
  if (body > -1 && !name.endsWith(".js") && !name.endsWith(".mjs")) out.documents.push({ at: `${name}:${lineOf(text, body)}`, skip: has });
  if (/skip-?(link|nav|to)/i.test(text)) for (const m of text.matchAll(/preventDefault\(|scrollIntoView\(|scrollTo\(/g)) out.scripts.push({ at: `${name}:${lineOf(text, m.index)}`, code: short(text.split("\n")[lineOf(text, m.index) - 1]) });
}
for (const { name, text } of files) {
  const lines = text.split("\n");
  if (CODE.test(name)) for (const id of ids) lines.forEach((l, i) => {
    if (new RegExp(`\\bid\\s*=\\s*\\{?\\s*["'\`]${id.replace(/[^\w-]/g, "\\$&")}["'\`]`).test(l)) out.targets.push({ id, at: `${name}:${i + 1}`, code: short(l) });
  });
  if (STYLE.test(name) || /<style\b/.test(text)) lines.forEach((l, i) => {
    if (![...classes].some((c) => new RegExp(`\\.${c}(?![\\w-])`).test(l)) || !/[{,]\s*$|\{/.test(l)) return;
    const rule = lines.slice(i, i + 25).join("\n").split("}")[0];
    const notes = [/:focus-visible/.test(l) && ":focus-visible, not :focus", /display\s*:\s*none|visibility\s*:\s*hidden/.test(rule) && "display: none or visibility: hidden"].filter(Boolean);
    out.styles.push({ at: `${name}:${i + 1}`, code: short(l), notes });
  });
  if (/skip/i.test(text)) lines.forEach((l, i) => {
    const m = l.match(/["']?([\w.-]*skip[\w.-]*)["']?\s*[:=]\s*["'`]?([^"'`\n]{3,80})/i);
    if (m && (STRINGS.test(name) || /strings|i18n|locale|lang|messages|translations/i.test(name)) && /link|nav|content|main/i.test(m[1])) out.strings.push({ at: `${name}:${i + 1}`, code: short(l) });
  });
}
for (const id of ids) if (!out.targets.some((t) => t.id === id)) out.targets.push({ id, at: null, code: "not found as a literal id: it may be generated, or gone" });

if (args.includes("--json")) console.log(JSON.stringify(out, null, 2));
else {
  const show = (title, items, line) => {
    console.log(`\n${title}: ${items.length || "none"}`);
    for (const item of items.slice(0, 40)) console.log(`  ${line(item)}`);
    if (items.length > 40) console.log(`  … and ${items.length - 40} more (--json shows all)`);
  };
  const plain = (i) => `${i.at}  ${i.code}`;
  console.log(`${files.length} files in ${root}`);
  show("Skip links", out.links, plain);
  show("Templates that write <body> (without a skip link: is it in a component, or missing?)", out.documents, (d) => `${d.at}  ${d.skip ? "has a skip link" : "NO skip link in this file"}`);
  show("Targets", out.targets, (t) => `#${t.id}  ${t.at ?? ""}  ${t.code}`);
  show("CSS", out.styles, (s) => `${s.at}  ${s.code}${s.notes.length ? `   <- ${s.notes.join("; ")}` : ""}`);
  show("Scripts in the same file that may take over the click", out.scripts, plain);
  show("Texts in translation files", out.strings, plain);
  console.log(`\nTests and stories that mention skip links: ${tests}`);
}
