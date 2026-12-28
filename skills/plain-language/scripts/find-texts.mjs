#!/usr/bin/env node
// Finds where in a codebase the running text comes from.
//
//   node find-texts.mjs [root] --in <result.json> [--all]   where the proposed pages' passages are written
//   node find-texts.mjs [root]                              the files with the most running text
//
// Files come from `git ls-files`, or from a walk that skips dependency and build folders. Every hit is a lead: text
// that is put together from parts or comes from a CMS isn't found, and the output says so.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const inFile = args.includes("--in") ? args[args.indexOf("--in") + 1] : null;
const root = path.resolve(args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--in") ?? ".");
const context = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "texts.js"), "utf8"), context);
const PL = context.PLAIN_LANGUAGE;

const TEXT = /\.(m?[jt]sx?|cjs|cts|vue|svelte|astro|html?|hbs|handlebars|ejs|erb|php|twig|liquid|njk|cshtml|razor|jinja2?|j2|mdx?|json|ya?ml|po|pot|properties|resx|xlf|xliff|strings|arb|toml|txt)$/i;
const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "build", "out", "coverage", ".next", ".nuxt", ".svelte-kit", ".output", ".turbo", ".cache", "vendor", "storybook-static", "target", "bin", "obj", "reports"]);
const SKIP_FILES = /(^|\/)(package(-lock)?\.json|pnpm-lock\.yaml|yarn\.lock|tsconfig[\w.-]*\.json|composer\.lock)$/;
const isTest = (file) => /(\.|_)(spec|test|stories|story)\.|__tests__|(^|\/)(tests?|e2e|cypress|playwright)\//i.test(file);

function listFiles() {
  let files;
  try {
    files = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "-z"], { cwd: root, maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] }).toString("utf8").split("\0").filter(Boolean);
  } catch {
    files = [];
    const walk = (dir) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (e.isDirectory()) !SKIP_DIRS.has(e.name) && walk(path.join(dir, e.name));
        else if (e.isFile()) files.push(path.relative(root, path.join(dir, e.name)).split(path.sep).join("/"));
      }
    };
    walk(root);
  }
  return files.filter((f) => TEXT.test(f) && !SKIP_FILES.test(f) && !isTest(f) && !f.split("/").some((d) => SKIP_DIRS.has(d)));
}

const ENTITIES = { amp: "&", nbsp: " ", quot: '"', apos: "'", rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', eacute: "é", euml: "ë", iuml: "ï", ouml: "ö", euro: "€" };
const plain = (s) => s.replace(/<[^>]*>|\*\*|__|`/g, " ").replace(/&(\w+);/g, (m, e) => ENTITIES[e] ?? m).replace(/\\n/g, " ").replace(/\\(["'])/g, "$1");
// Lowercase words only, with the line each word is on
function index(text) {
  const words = [];
  const lines = [];
  text.replace(/<[^>]*>/g, (tag) => " " + "\n".repeat((tag.match(/\n/g) ?? []).length)).split(/\r?\n/).forEach((line, i) => {
    for (const w of plain(line).toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []) {
      words.push(w);
      lines.push(i + 1);
    }
  });
  let offset = 0;
  const offsets = words.map((w) => (offset += w.length + 1) - w.length - 1);
  return { joined: ` ${words.join(" ")} `, lines, offsets };
}

const files = [];
for (const file of listFiles()) {
  try {
    const full = path.join(root, file);
    if (fs.statSync(full).size > 2_000_000) continue;
    files.push({ file, text: fs.readFileSync(full, "utf8") });
  } catch {}
}

if (inFile) {
  const result = JSON.parse(fs.readFileSync(inFile, "utf8"));
  const pages = result.pages.filter((p) => !p.error && (args.includes("--all") || result.proposed.includes(p.url)));
  const passages = pages.flatMap((page) => page.passages.filter((p) => p.signals.length).map((p) => ({ ...p, url: page.url })));
  for (const f of files) f.index = index(f.text);
  let missing = 0;
  const seen = new Set();
  for (const p of passages) {
    const key = PL.key(p.text);
    if (seen.has(key)) continue;
    seen.add(key);
    const sentence = p.facts.longest ?? p.text;
    const words = sentence.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
    let hits = [];
    // A sentence with a variable in it still has whole stretches of text
    for (const [from, size] of [[0, words.length], [0, 6], [Math.max(0, words.length - 6), 6], [Math.floor(words.length / 2), 5]]) {
      const part = words.slice(from, from + size);
      if (part.length < Math.min(4, words.length)) continue;
      const needle = ` ${part.join(" ")} `;
      for (const f of files) {
        const at = f.index.joined.indexOf(needle);
        if (at > -1) hits.push(`${f.file}:${f.index.lines[f.index.offsets.indexOf(at)]}`);
      }
      if (hits.length) break;
    }
    hits = [...new Set(hits)];
    if (!hits.length) missing++;
    console.log(`"${p.heading ?? "no heading"}"  ${p.url}\n  ${hits.length ? hits.slice(0, 5).join("\n  ") : "not in the code: probably CMS content, or put together from parts"}`);
  }
  console.log(`\n${seen.size} passages, ${missing} not found in the code.`);
} else {
  const rows = [];
  for (const { file, text } of files) {
    let count = 0;
    const isData = /\.(json|ya?ml|po|pot|properties|resx|xlf|xliff|strings|arb|toml)$/i.test(file);
    const parts = /\.(mdx?|txt)$/i.test(file) ? text.replace(/```[\s\S]*?```/g, "").split(/\n\s*\n/) : isData ? text.split("\n") : [...text.replace(/<(script|style)[\s\S]*?<\/\1>/gi, "").matchAll(/>([^<>{}]{40,})<|["'`]([^"'`<>{}\n]{40,})["'`]/g)].map((m) => m[1] ?? m[2]);
    for (const part of parts) {
      const w = PL.words(plain(part));
      if (w.length >= 8 && PL.guessLanguage(w.join(" "))) count += w.length;
    }
    if (count >= 30) rows.push({ file, count });
  }
  rows.sort((a, b) => b.count - a.count);
  console.log(`${rows.length} files with running text (Dutch or English), of ${files.length} read:\n`);
  for (const r of rows.slice(0, 40)) console.log(`  ${String(r.count).padStart(6)} words  ${r.file}`);
  if (rows.length > 40) console.log(`  … ${rows.length - 40} more`);
}
