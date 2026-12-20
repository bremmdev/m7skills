#!/usr/bin/env node
// Runs scripts/links.js on tests/links.html in Chromium and compares every link's findings with its data-expect.
//
//   node <skill>/tests/check.mjs [--scan-only]
//
// Run it from a folder where Playwright (`playwright`, `playwright-core`, `@playwright/test`) is installed. Exits 1
// when a link gets other findings than expected, and prints the name every link got. With --scan-only, Chromium
// runs without element.computedName, which tests the scan's own name computation (what other browser tools get).

import { createRequire } from "node:module";
import { pathToFileURL, fileURLToPath } from "node:url";
import fs from "node:fs/promises";
import path from "node:path";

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

const source = await fs.readFile(path.join(here, "..", "scripts", "links.js"), "utf8");
const scanOnly = process.argv.includes("--scan-only");
const browser = await chromium.launch({ args: scanOnly ? [] : ["--enable-blink-features=ComputedAccessibilityInfo"] });
const page = await browser.newPage();
await page.goto(pathToFileURL(path.join(here, "links.html")).href);
const result = await page.evaluate((src) => (0, eval)(`${src}\n;linkTextScan()`), source);
await browser.close();

let failed = 0;
for (const link of result.links) {
  const expected = (link.expect ?? "").split(/\s+/).filter(Boolean).sort();
  const actual = link.findings.map((f) => f.check).sort();
  const nameOk = link.expectName === null || link.expectName === link.name;
  const ok = expected.join(" ") === actual.join(" ") && nameOk;
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} #${String(link.id).padEnd(3)} ${JSON.stringify(link.name)} (${link.nameFrom})`);
  if (!nameOk) console.log(`       expected name: ${JSON.stringify(link.expectName)}`);
  if (!ok) {
    console.log(`       expected: ${expected.join(" ") || "Clear"}`);
    console.log(`       actual:   ${actual.join(" ") || "Clear"}`);
    for (const f of link.findings) console.log(`         ${f.check}: ${f.detail}`);
  }
  for (const flag of link.flags) console.log(`       flag: ${flag}`);
}
console.log(`\n${result.links.length} links, ${failed} not as expected. Names from ${result.nameSource}.`);
process.exit(failed ? 1 : 0);
