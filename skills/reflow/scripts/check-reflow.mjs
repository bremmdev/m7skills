#!/usr/bin/env node
// Checks what happens to a page when people zoom in: opens it in Chromium in a window of 1280 pixels, makes the window
// as narrow as at each zoom level up to 400%, and looks for what sticks out, gets cut off, becomes too narrow or
// disappears. Prints the findings and writes result.json and screenshots.
//
//   node check-reflow.mjs <url> [<url> ...] --out <dir>
//   node check-reflow.mjs <plan.json> --out <dir>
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
const inputs = args.filter((arg, i) => !arg.startsWith("--") && (at === -1 || i !== at + 1));
if (!inputs.length || !outDir) {
  console.error("Usage: node check-reflow.mjs <url> [<url> ...] --out <dir>\n       node check-reflow.mjs <plan.json> --out <dir>");
  process.exit(1);
}
const plan = /^https?:/.test(inputs[0]) ? { pages: inputs.map((url) => ({ url })) } : JSON.parse(await fs.readFile(inputs[0], "utf8"));
const source = await fs.readFile(path.join(path.dirname(fileURLToPath(import.meta.url)), "reflow.js"), "utf8");
// A window of 1280 by 1024 at each zoom level. 320 by 256 is 400%, what WCAG 1.4.10 asks for.
const zooms = plan.zooms ?? [125, 150, 175, 200, 250, 300, 400];
const sizeAt = (zoom) => ({ width: Math.round(128000 / zoom), height: Math.round(102400 / zoom) });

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
const browserArgs = plan.browser?.args ?? [];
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
const call = (name, ...values) => page.evaluate(`REFLOW.${name}(${values.map((v) => JSON.stringify(v)).join(",")})`);

async function runActions(actions = []) {
  for (const a of actions) {
    if (a.click) await page.click(a.click);
    else if (a.press) for (let i = 0; i < (a.times ?? 1); i++) await page.keyboard.press(a.press);
    else if (a.fill) { await page.focus(a.fill); await page.keyboard.type(a.text ?? ""); }
    else if (a.waitFor) await page.waitForSelector(a.waitFor);
    else if (a.wait) await sleep(a.wait);
    else if (a.eval) await page.evaluate(a.eval);
    else throw new Error(`Unknown action ${JSON.stringify(a)}`);
  }
}
async function open(url) {
  await page.goto(url, { waitUntil: "load" });
  await sleep(plan.settle ?? 800);
}

// --- The checks ------------------------------------------------------------------------------------------------

const FAILURE = "Failure", SHOULD = "Should fix", LEAD = "Lead";
const ORDER = [FAILURE, SHOULD, LEAD];
const quote = (list, n = 4) => list.slice(0, n).map((t) => `"${t.length > 60 ? `${t.slice(0, 59)}…` : t}"`).join(", ") + (list.length > n ? ` and ${list.length - n} more` : "");
const unique = (list) => [...new Set(list)];
const flat = (s) => s.toLowerCase().replace(/\s+/g, " ").trim();

async function checkPage(spec) {
  const found = new Map();
  // The same problem at several zoom levels is one finding. The detail comes from the highest one.
  const add = (zoom, check, severity, key, detail) => {
    const id = `${check}|${key}`;
    const before = found.get(id);
    const worst = ORDER[Math.min(ORDER.indexOf(severity), ORDER.indexOf(before?.severity ?? severity))];
    found.set(id, { check, severity: worst, detail, zooms: unique([...(before?.zooms ?? []), zoom]) });
  };
  const url = spec.url ?? plan.url;
  const last = zooms.at(-1), narrowFrom = spec.narrowFrom ?? last;
  const skip = [...(plan.skip ?? []), ...(spec.skip ?? [])];
  const file = (part) => path.join(outDir, `${spec.name}-${part}.png`);
  await driver.viewport({ width: 1280, height: 1024 });
  await open(url);
  await page.evaluate(source);
  const openBefore = await call("listOpen");
  await runActions(spec.actions);
  if (spec.actions?.length) await sleep(500);
  await page.evaluate(source);
  await call("watch", spec.actions?.length ? openBefore : await call("listOpen"));
  await sleep(300);
  const base = await call("look");
  const baseContent = await call("content");
  const baseUnreachable = new Set((await call("unreachable")).map((u) => u.selector));
  const others = new Set(await call("otherButtons"));
  await page.screenshot({ path: file(100), fullPage: true });
  const baseCut = new Set(base.cut.map((c) => c.text));
  const baseBroken = new Set(base.broken.map((w) => w.text));
  const baseField = new Map(base.fields.map((f) => [f.selector, f]));
  // The same component repeats in a list: one finding per tag and class
  const joins = new Map();
  for (const j of base.joins) {
    const key = j.selector.split(" > ").at(-1).replace(/:nth-of-type\(\d+\)/, "");
    joins.set(key, [...(joins.get(key) ?? []), j]);
  }
  for (const [key, list] of joins) add(100, "no-space", SHOULD, key, `${quote(list.map((j) => j.text), 2)} (${list[0].selector}): a gap on screen at the |, but no space in the code, so the line can't break there`);

  // Turns one look at the page into findings. `opener`: the button that was pressed just before, and `seen`: what was
  // already there without it.
  const itemKey = (i) => `${i.selector}|${i.text}`;
  async function judge(zoom, r, opener = null, seen = null) {
    const after = opener ? `After pressing "${opener}": ` : "";
    const fresh = (list) => (seen ? list.filter((i) => !seen.has(itemKey(i))) : list);
    const out = fresh(r.out);
    const text = out.filter((i) => !i.twoWay || (i.type === "text" && i.width > r.width));
    const cause = r.culprits.map((c) => `${c.outer}${c.inner !== c.outer ? ` (because of ${c.inner})` : ""} ends at ${c.right}px${c.hint ? `; fits with ${c.hint}` : ""}`).join(" | ");
    const key = r.culprits[0]?.outer ?? out[0]?.selector ?? "page";
    if (out.length && r.clips) add(zoom, "cut-off-by-window", FAILURE, key, `${after}The page hides what sticks out, so there's no scrollbar: ${quote(unique(out.map((i) => i.text || i.selector)))}. ${cause}`);
    else if (text.length) add(zoom, "page-scrolls", FAILURE, key, `${after}The page is ${r.scrollWidth}px wide in a window of ${r.width}px. Out of view: ${quote(unique(text.map((i) => i.text || i.selector)))}. ${cause}`);
    else if (out.length) add(zoom, "page-scrolls-two-way", SHOULD, key, `${after}The page scrolls sideways (${r.scrollWidth}px in ${r.width}px), only because of a table, code or media. ${cause}`);
    else if (!seen && !r.clips && r.scrollWidth > r.width + 1) add(zoom, "page-scrolls-empty", SHOULD, key, `The page scrolls sideways (${r.scrollWidth}px in ${r.width}px), but nothing readable is there. ${cause}`);

    if (zoom !== 100) for (const c of fresh(r.cut).filter((i) => i.type !== "media")) {
      const before = baseCut.has(c.text);
      add(zoom, c.ellipsis ? "truncated" : "cut-off", before ? LEAD : c.ellipsis ? SHOULD : FAILURE, `${c.by}|${c.text}`, `${after}"${c.text.slice(0, 80)}" (${c.selector}) is cut off by ${c.by} (${c.out}px ${c.axis === "x" ? "sideways" : "in height"})${before ? ", at 100% too" : ""}${c.hint ? `; fits with ${c.hint}` : ""}`);
    }
    const broken = fresh(r.broken).filter((w) => !baseBroken.has(w.text));
    if (zoom !== 100 && broken.length) add(zoom, "broken-words", SHOULD, opener ?? "page", `${after}${broken.length} word${broken.length === 1 ? " breaks" : "s break"} in the middle without a hyphen: ${quote(unique(broken.map((w) => w.at)), 8)}. The first is in ${broken[0].selector}`);
    if (zoom !== 100) for (const [n, f] of r.fields.entries()) {
      if (seen?.has(f.selector)) continue;
      const b = baseField.get(f.selector);
      const narrow = f.need > f.room && !(b && b.need > b.room), hint = f.placeholder > 0 && f.placeholder > f.room && !(b && b.placeholder > b.room);
      if (!narrow && !hint) continue;
      const room = Math.max(f.room, await call("roomWithFocus", n));
      if (narrow && f.need > room) add(zoom, "narrow-field", f.sure ? SHOULD : LEAD, f.selector, `${after}"${f.name}" has ${room}px for text; "${f.sample}" needs ${f.need}px${b ? ` (${b.room}px at 100%)` : ""}`);
      if (hint && f.placeholder > room) add(zoom, "placeholder-cut", LEAD, f.selector, `${after}The placeholder of "${f.name}" needs ${f.placeholder}px and has ${room}px`);
    }
    for (const b of r.boxes) {
      if (seen?.has(b.selector)) continue;
      if (b.wide.length) add(zoom, "text-scrolls", FAILURE, b.selector, `${after}Lines of text are wider than their scroll box ${b.selector} (${b.width}px): ${quote(b.wide)}`);
      if (b.caption) add(zoom, "caption-scrolls", SHOULD, b.selector, `${after}The caption runs out of the scroll box: "${b.caption}"`);
      if (!b.kinds.length && !b.wide.length) add(zoom, "scroll-box", LEAD, b.selector, `${after}${b.selector} scrolls sideways (${b.content}px in ${b.width}px) and holds no table, code or media`);
    }
  }
  const judgeHeight = (stuck, opener = null) => {
    if (stuck.covered <= stuck.height / 3) return;
    const names = stuck.names.length ? ` (sticky: ${stuck.names.join(", ")})` : "";
    add(last, "sticky-height", SHOULD, stuck.panel ?? "page", `${opener ? `After pressing "${opener}": ` : ""}${stuck.panel ? `in the open panel ${stuck.panel}` : "on the page"}, ${stuck.covered} of the ${stuck.height}px in height stays covered while you scroll${names}`);
  };

  const sizes = {}, closed = new Map();
  let narrowDone = false;
  for (const zoom of [100, ...zooms]) {
    let r = base;
    if (zoom !== 100) {
      await driver.viewport(sizeAt(zoom));
      await sleep(plan.settleAfter ?? 300);
      if (!narrowDone && zoom >= narrowFrom && spec.narrowActions) {
        narrowDone = true;
        await runActions(spec.narrowActions);
        await sleep(500);
      }
      for (const name of await call("closedStates")) if (!closed.has(name)) closed.set(name, zoom);
      r = await call("look");
      for (const u of await call("unreachable")) if (!baseUnreachable.has(u.selector)) add(zoom, "not-in-tab-order", LEAD, u.selector, `"${u.name}" (${u.selector}) is in view here and not at 100%, and Tab can't reach it`);
    }
    sizes[zoom] = r;
    await judge(zoom, r);
  }
  for (const [name, zoom] of closed) add(zoom, "state-gone", LEAD, name, `"${name}" was opened by the actions and is closed or hidden from ${zoom}%: that state isn't tested there`);

  // The last size is the narrowest: the height, the keyboard, and what disappeared
  const r = sizes[last];
  await page.screenshot({ path: file(`${last}-window`) });
  await page.screenshot({ path: file(last), fullPage: true });
  const stuck = await call("stuck");
  judgeHeight(stuck);
  for (const [n, b] of r.boxes.slice(0, 60).entries()) {
    b.focus = await call("focusBox", n);
    for (let i = 0; b.focus && i < 3; i++) await page.keyboard.press("ArrowRight");
    b.keyboard = false;
    for (let i = 0; b.focus && !b.keyboard && i < 10; i++) {
      b.keyboard = (await call("boxScroll", n)) > 0;
      if (!b.keyboard) await sleep(40);
    }
    if (!b.keyboard) add(last, "scroll-box-keyboard", b.focus === "child" ? LEAD : FAILURE, b.selector, b.focus === "child" ? `The arrow keys didn't scroll ${b.selector} from the control inside it. Does Tab bring everything into view?` : `${b.selector} can't be scrolled with the keyboard`);
  }

  // What's missing, and what every button that opens something shows
  let text = "";
  const names = new Set();
  const learn = (list) => {
    text += ` ${flat(list.filter((i) => i.type === "text").map((i) => i.text).join(" "))}`;
    for (const i of list) if (i.type === "control") names.add(flat(i.text));
  };
  const lost = () => baseContent.filter((i) => !text.includes(flat(i.text)) && !(i.type === "control" && names.has(flat(i.text))));
  learn(await call("content"));
  for (const name of await call("otherButtons")) others.add(name);
  let missing = lost();
  const behind = [], pressed = [];
  const { names: openers, more } = await call("findOpeners", skip, plan.maxOpeners ?? 20);
  const start = page.url();
  const seen = new Set([...[...r.out, ...r.cut, ...r.broken].map(itemKey), ...r.fields.map((f) => f.selector), ...r.boxes.map((b) => b.selector)]);
  for (const [n, name] of openers.entries()) {
    try {
      if (!(await call("press", n))) continue;
      await sleep(400);
      let now = await call("look");
      const fresh = () => [...now.out, ...now.cut].some((i) => !seen.has(itemKey(i)));
      if (fresh()) { await sleep(500); now = await call("look"); } // it may still be sliding open
      pressed.push(name);
      const count = found.size;
      await judge(last, now, name, seen);
      const height = await call("stuck");
      if (height.panel && height.panel !== stuck.panel) judgeHeight(height, name);
      if (found.size > count) await page.screenshot({ path: file(`${last}-open-${n + 1}`), fullPage: true });
      const before = missing.length;
      learn(await call("content"));
      missing = lost();
      if (before > missing.length) behind.push({ name, shows: before - missing.length });
      await call("close", n);
      await page.keyboard.press("Escape");
      await sleep(100);
    } catch (error) {
      add(last, "not-tested", LEAD, "openers", `"${name}" ${page.url() !== start ? `went to ${page.url()}` : `gave an error (${error.message.split("\n")[0]})`}. The ${openers.length - n - 1} buttons after it weren't pressed: add "${name}" to \`skip\` and run again`);
      break;
    }
  }

  // Pieces of one sentence become one line again. A control whose text is already listed isn't repeated.
  const gone = [];
  for (const i of missing) {
    const same = gone.find((g) => g.block === i.block && g.area === i.area);
    if (same && flat(same.text).includes(flat(i.text))) continue;
    if (same && i.type === "control" && flat(i.text).includes(flat(same.text))) same.text = i.text;
    else if (same && i.type === "text" && same.type === "text") same.text += ` ${i.text}`;
    else if (!gone.some((g) => g.area === i.area && flat(g.text) === flat(i.text))) gone.push({ ...i });
  }
  if (gone.length) add(last, "missing", LEAD, "missing", `${gone.length} text${gone.length === 1 ? "" : "s"} or control${gone.length === 1 ? "" : "s"} from 100% can't be seen, also not behind the buttons that were pressed: ${quote(gone.map((g) => g.text), 8)}`);

  // 1.4.10 is about 320 pixels: what only goes wrong in between is a barrier, not a failure
  for (const f of found.values()) if (f.severity === FAILURE && !f.zooms.includes(last)) f.severity = SHOULD;
  const findings = [...found.values()].sort((a, b) => ORDER.indexOf(a.severity) - ORDER.indexOf(b.severity));
  return { name: spec.name, url, findings, pressed, notPressed: more, otherButtons: [...others], behind, missing: gone.map(({ area, text }) => ({ area, text })), stuck, boxes: r.boxes, fields: r.fields, sizes };
}

// Lists per page, where what every page shares is said once
function shared(pages, list, key) {
  const sets = pages.map((p) => new Set(list(p).map(key)));
  const everywhere = (i) => pages.length > 1 && sets.every((s) => s.has(key(i)));
  return [
    ...(pages.length > 1 ? [["every page", list(pages[0]).filter(everywhere)]] : []),
    ...pages.map((p) => [p.name, list(p).filter((i) => !everywhere(i))])
  ].filter(([, items]) => items.length);
}

// --- Run -------------------------------------------------------------------------------------------------------

await fs.mkdir(outDir, { recursive: true });
const result = { browser: driver.name, date: new Date().toISOString().slice(0, 10), zooms, pages: [] };
let failed = 0;
try {
  if (plan.consent) {
    await driver.viewport({ width: 1280, height: 1024 });
    await open(plan.url ?? plan.pages[0].url);
    await runActions(plan.consent);
    await sleep(500);
  }
  console.log(result.browser);
  for (const [i, spec] of plan.pages.entries()) {
    spec.name ??= new URL(spec.url ?? plan.url).pathname.replace(/^\/|\/$/g, "").replace(/[^\w-]+/g, "-") || `page-${i + 1}`;
    let r;
    try {
      r = await checkPage(spec);
    } catch (error) {
      failed++;
      result.pages.push({ name: spec.name, error: error.message });
      console.log(`\n## ${spec.name}\nERROR ${error.message.split("\n")[0]}`);
      continue;
    }
    result.pages.push(r);
    console.log(`\n## ${spec.name}`);
    for (const f of r.findings) if (f.check !== "missing") console.log(`  ${f.severity.toUpperCase()} ${f.check} at ${f.zooms.join(", ")}%: ${f.detail}`);
    if (!r.findings.some((f) => f.check !== "missing")) console.log(`  nothing found${r.missing.length ? ", apart from what's missing (below)" : ""}`);
    const groups = new Map();
    for (const b of r.boxes) {
      const how = b.keyboard === undefined ? "NOT TESTED" : !b.keyboard ? "no" : b.tabindex ? "yes, tabindex" : b.focus === "child" ? "yes, from a control inside" : "yes, the browser makes it focusable";
      const key = `${b.kinds.join(", ") || "no table, code or media"}; keyboard: ${how}`;
      groups.set(key, [...(groups.get(key) ?? []), b.selector]);
    }
    for (const [key, list] of groups) console.log(`  ${list.length} scroll box${list.length === 1 ? "" : "es"} (${key}): ${list.slice(0, 3).join(" | ")}${list.length > 3 ? " | …" : ""}`);
    if (r.pressed.length) console.log(`  pressed at ${zooms.at(-1)}%: ${quote(r.pressed, 20)}${r.notPressed ? `. NOT PRESSED: ${r.notPressed} more that open something, raise maxOpeners or add a state` : ""}`);
    for (const b of r.behind) console.log(`  behind "${b.name}": ${b.shows} texts or controls that are in view at 100%`);
  }
} finally {
  await driver.browser.close();
}
await fs.writeFile(path.join(outDir, "result.json"), JSON.stringify(result, null, 2));
const done = result.pages.filter((p) => !p.error);
const missing = shared(done, (p) => p.missing, (m) => `${m.area}|${m.text}`).map(([name, items]) => [name, Map.groupBy(items, (m) => m.area)]);
if (missing.length) {
  const print = (max) => missing.flatMap(([name, areas]) => [`On ${name}:`, ...[...areas].map(([area, items]) => `  ${area} (${items.length}): ${quote(items.map((m) => m.text), max)}`)]).join("\n");
  console.log(`\n## LEAD missing at ${zooms.at(-1)}%: in view at 100%, and not behind a button that was pressed\n${print(6)}`);
  await fs.writeFile(path.join(outDir, "missing.txt"), `${print(Infinity)}\n`);
}
const buttons = shared(done, (p) => p.otherButtons, (b) => b);
if (buttons.length) console.log(`\n## Buttons that weren't pressed. Do they open something? Then give them a state in the plan\n${buttons.map(([name, items]) => `On ${name}: ${quote(items, 15)}`).join("\n")}`);
console.log(`\n${path.join(outDir, "result.json")}`);
process.exit(failed ? 1 : 0);
