#!/usr/bin/env node
// Lists what in a codebase decides the names of its links: the link components, vague link text in source and
// translation files, links named with aria-label or aria-labelledby, visually hidden text, links that open a file or
// a new window, links that act as buttons, and buttons and handlers that navigate.
//
//   node find-links.mjs [root] [--json]
//
// root defaults to the current folder. Files come from `git ls-files` (tracked and untracked, ignored files left out),
// or from a walk that skips dependency and build folders when root isn't a git repository. The word lists come from
// links.js next to this file. Every hit is a lead: read the code around it. The names that count are the ones the
// browser computes: scan-links.mjs gets those, and this inventory says where in the code each one comes from.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const json = args.includes("--json");
const root = path.resolve(args.find((arg) => !arg.startsWith("--")) ?? ".");

const context = vm.createContext({ URL });
vm.runInContext(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "links.js"), "utf8"), context);
const LT = context.LINK_TEXT;

const CODE = /\.(m?[jt]sx?|cjs|cts|vue|svelte|astro|html?|hbs|handlebars|ejs|erb|php|twig|liquid|njk|cshtml|razor|jinja2?|j2|py|rb|java|kt|cs|go|mdx?)$/i;
const STRINGS = /\.(json|ya?ml|po|pot|properties|resx|xlf|xliff|strings|arb|toml)$/i;
const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "build", "out", "coverage", ".next", ".nuxt", ".svelte-kit", ".output", ".turbo", ".cache", "vendor", "storybook-static", "target", "bin", "obj", "reports"]);
const SKIP_FILES = /(^|\/)(package(-lock)?\.json|pnpm-lock\.yaml|yarn\.lock|tsconfig[\w.-]*\.json|\.eslintrc[\w.]*|composer\.lock)$/;
const MAX_BYTES = 1_000_000;
const MAX_LINE = 2000; // longer lines are minified or generated
const isTest = (file) => /(\.|_)(spec|test|stories|story)\.|__tests__|(^|\/)(tests?|e2e|cypress|playwright)\//i.test(file);

// Where links come from: HTML anchors and the router link components of the common frameworks
const LINK_COMPONENTS = /<(a|Link|NavLink|RouterLink|router-link|NuxtLink|nuxt-link|A|Anchor|LinkButton|TextLink|ExternalLink|InternalLink|SmartLink|CardLink|NextLink|GatsbyLink|InertiaLink)\b/g;
const LINK_CONTEXT = /<(a|Link|NavLink|RouterLink|router-link|NuxtLink|nuxt-link|A|Anchor|\w*Link)\b|\bhref\s*[=:]|\bto\s*=\s*[{"']|routerLink|\[routerLink\]|\blink(Text|Label|Title)?\s*[=:]|\b(readMore|leesMeer|cta\w*)\b/i;
const OPENING_LINK = /<(a|Link|NavLink|RouterLink|router-link|NuxtLink|nuxt-link|A|Anchor|\w*Link)\b[^>]*/;

const CHECKS = [
  { id: "aria-label", title: "Links named with aria-label (the visible text must be in it, at the start: 2.5.3)", test: (l) => OPENING_LINK.test(l) && /\baria-?label\s*[=:]|ariaLabel\s*[=:]|\[attr\.aria-label\]/i.test(l) },
  { id: "aria-labelledby", title: "Links named with aria-labelledby (unique ids, the link's own id first)", test: (l) => OPENING_LINK.test(l) && /aria-?labelledby\s*[=:]|ariaLabelledby\s*[=:]|\[attr\.aria-labelledby\]/i.test(l) },
  { id: "visually-hidden", title: "Visually hidden text (a space between it and the visible text; still needed?)", test: (l) => /\b(sr-only|visually-?hidden|screen-reader-text|screenreader-only|a11y-hidden|u-hidden-visually|element-invisible|VisuallyHidden|ScreenReaderOnly|SrOnly)\b/.test(l) },
  { id: "new-window", title: "New windows and tabs (the name should say so)", test: (l) => /\btarget\s*[=:]\s*\{?\s*["'`]_blank|\bwindow\.open\s*\(|\bopenInNewTab|\bnewTab\s*[=:]\s*\{?\s*true|\bexternal\s*[=:]\s*\{?\s*true/.test(l) },
  { id: "file", title: "Files and downloads (the name should say the type, and the size helps)", test: (l) => /\bdownload\b(\s*[=:{>]|\s*\/?>|\s+[a-z-]+=)/.test(l) && OPENING_LINK.test(l) || new RegExp(`href\\s*[=:]\\s*\\{?\\s*["'\`][^"'\`]*\\.(${LT.WORDS.fileExtensions.join("|")})(\\?[^"'\`]*)?["'\`]`, "i").test(l) },
  { id: "link-as-button", title: "Links that act as buttons (see Button or link)", test: (l) => /<a\b[^>]*\bhref\s*=\s*\{?\s*["'`](#["'`]|javascript:)|<a\b[^>]*\brole\s*=\s*\{?\s*["'`]button|<a\b(?![^>]*\bhref)[^>]*\b(onClick|@click|v-on:click|\(click\)|on:click|onclick)\b/i.test(l) },
  { id: "navigates", title: "Click handlers that navigate: on a button or div, it should be a link (see Button or link)", test: (l) => /(onClick|@click|v-on:click|\(click\)|on:click|onclick|addEventListener\(\s*["']click)/.test(l) && /\b(router\.(push|replace|navigate(ByUrl)?)|navigate\s*\(|navigateTo\s*\(|history\.push|location\.(href\s*=|assign|replace)|window\.open\s*\(|goto\s*\(|Router\.push|redirect\s*\()/.test(l) },
  { id: "title", title: "title on links (never the only name; screen readers may read it twice)", test: (l) => OPENING_LINK.test(l) && /\btitle\s*[=:]/.test(l) }
];

// Vague text: text between tags, and string values. Single words ("meer", "open", "link") only on a line with link
// context, or in a translation file under a key that looks like a link label, since they're everywhere in code.
const CANDIDATES = [/>\s*([^<>{}]{2,60}?)\s*</g, /^\s*([^<>{}"'`=;()]{2,60}?)\s*</g, /["'`]([^"'`{}<>$]{2,60})["'`]/g];
// Attribute values that are never text a user sees
const NOT_TEXT = /\b(className|class|id|href|to|rel|target|type|role|name|key|variant|as|size|color|data-[\w-]+|icon|slot|ref|method|lang)\s*=\s*\{?\s*$/;
// Key-value pairs in translation files: "key": "value", key: value, key=value
const PAIRS = /["']?([\w.-]+)["']?\s*[:=]\s*["']?([^"'\n,{}]{2,60}?)["']?\s*(?:,|$|\})/g;
const LABEL_KEY = /(link|more|meer|cta|read|lees|button|label|action)/i;
// In Markdown, only real links count: prose quotes "Read more" all the time
const PROSE = /\.mdx?$/i;
const MD_CANDIDATES = [/\[([^\]]{2,60})\]\(/g, /<a\b[^>]*>\s*([^<]{2,60}?)\s*<\/a>/g];

function vagueIn(line, file) {
  const hits = [];
  const keep = (text, single, ok) => {
    if (!LT.vagueMatch(text)) return;
    if (single && !ok) return;
    hits.push(text.trim());
  };
  if (STRINGS.test(file)) {
    for (const m of line.matchAll(PAIRS)) keep(m[2], !LT.normalizeName(m[2]).includes(" "), LABEL_KEY.test(m[1]));
    return [...new Set(hits)];
  }
  for (const re of PROSE.test(file) ? MD_CANDIDATES : CANDIDATES) {
    for (const m of line.matchAll(re)) {
      if (NOT_TEXT.test(line.slice(0, m.index))) continue;
      const text = m[1].trim();
      keep(text, !LT.normalizeName(text).includes(" "), LINK_CONTEXT.test(line) || PROSE.test(file));
    }
  }
  return [...new Set(hits)];
}

function listFiles() {
  try {
    const out = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "-z"], { cwd: root, maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] });
    return out.toString("utf8").split("\0").filter(Boolean);
  } catch {
    const files = [];
    const walk = (dir) => {
      for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
        if (entry.isDirectory()) {
          if (!SKIP_DIRS.has(entry.name)) walk(path.posix.join(dir, entry.name));
        } else if (entry.isFile()) {
          files.push(path.posix.join(dir, entry.name));
        }
      }
    };
    walk("");
    return files;
  }
}

const files = listFiles().filter((f) => (CODE.test(f) || STRINGS.test(f)) && !SKIP_FILES.test(f) && !f.split("/").some((part) => SKIP_DIRS.has(part)));
const components = new Map();
const linkFiles = new Map();
const vague = [];
const hits = Object.fromEntries(CHECKS.map((c) => [c.id, []]));
let testHits = 0;

for (const file of files) {
  const full = path.join(root, file);
  let text;
  try {
    if (fs.statSync(full).size > MAX_BYTES) continue;
    text = fs.readFileSync(full, "utf8");
  } catch {
    continue;
  }
  const test = isTest(file);
  const lines = text.split(/\r?\n/);
  for (const [i, line] of lines.entries()) {
    if (line.length > MAX_LINE) continue;
    const at = { file, line: i + 1, text: line.trim().slice(0, 200) };
    if (CODE.test(file)) {
      for (const m of line.matchAll(LINK_COMPONENTS)) {
        if (test) continue;
        components.set(m[1], (components.get(m[1]) ?? 0) + 1);
        linkFiles.set(file, (linkFiles.get(file) ?? 0) + 1);
      }
      // A tag split over lines: look at the next two lines too
      let tag = line;
      if (OPENING_LINK.test(line)) {
        const joined = [line, lines[i + 1] ?? "", lines[i + 2] ?? ""].join(" ");
        const start = joined.search(OPENING_LINK);
        const end = joined.indexOf(">", start);
        tag = end > -1 ? joined.slice(0, end + 1) : joined;
      }
      // Markdown prose only counts on lines with HTML in them
      if (PROSE.test(file) && !/<[a-z]/i.test(line)) continue;
      for (const check of CHECKS) {
        if (!check.test(tag) && !(check.id !== "title" && check.test(line))) continue;
        if (test) testHits++;
        else hits[check.id].push(at);
      }
    }
    const found = vagueIn(line, file);
    if (found.length) {
      if (test) testHits++;
      else vague.push({ ...at, phrases: found });
    }
  }
}

const result = {
  root,
  files: files.length,
  components: Object.fromEntries([...components].sort((a, b) => b[1] - a[1])),
  linkFiles: Object.fromEntries([...linkFiles].sort((a, b) => b[1] - a[1]).slice(0, 30)),
  vague,
  hits,
  testHits
};

if (json) {
  console.log(JSON.stringify(result, null, 2));
} else {
  console.log(`# Link inventory: ${root}\n${files.length} source and translation files read.\n`);
  console.log("## Link elements and components");
  for (const [name, count] of Object.entries(result.components)) console.log(`  ${String(count).padStart(5)}  <${name}>`);
  console.log("\n  Files with the most links (shared components first: a fix there fixes every use):");
  for (const [file, count] of Object.entries(result.linkFiles).slice(0, 15)) console.log(`  ${String(count).padStart(5)}  ${file}`);
  const section = (title, list, show) => {
    console.log(`\n## ${title}: ${list.length}`);
    for (const h of list.slice(0, 80)) console.log(`  ${h.file}:${h.line}  ${show ? show(h) : h.text}`);
    if (list.length > 80) console.log(`  … ${list.length - 80} more (--json lists all)`);
  };
  section("Vague link text in source and translation files", vague, (h) => `${h.phrases.map((p) => `"${p}"`).join(", ")}  ${h.text}`);
  for (const check of CHECKS) section(check.title, hits[check.id]);
  if (testHits) console.log(`\n${testHits} hits in tests and stories, not listed. Tests that query a link by its name need updating when the name changes.`);
}
