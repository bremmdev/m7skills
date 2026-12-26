# Testing skip links

`<skill>` is the folder this skill's `SKILL.md` is in.

## The inventory (codebase mode)

```
node <skill>/scripts/find-skip-links.mjs <repo> [--json]
```

Prints the skip links in the code, every file that writes `<body>` and whether it has one, the elements with the target's id, the CSS (with a note at `:focus-visible` and `display: none`), scripts that may take over the click, and the texts in translation files. A target that's "not found" may get its id from a variable.

## Pressing the keys

```
node <skill>/scripts/check-skip-links.mjs <url> [<url> ...] --out <tmp-dir>
node <skill>/scripts/check-skip-links.mjs <plan.json> --out <tmp-dir>
```

Run it from a folder where Playwright (`playwright`, `playwright-core`, `@playwright/test`) or Puppeteer (`puppeteer`, `puppeteer-core`) is installed: the project, or a temporary folder outside the repository. It uses installed Chrome or Edge when there's no downloaded browser. Ask before downloading browsers or adding anything to the project. Start the dev server in the background, and stop it afterwards if you started it. With many pages, split them over two or three runs at the same time, each with its own `<tmp-dir>`.

On each page, at 1280 by 800 and at 320 by 256 (1280 by 1024 at 400% zoom), it:

1. presses Tab until the page ends, and notes every stop;
2. looks at each skip link while it has the focus: size, clipping, position, and what's on top of it;
3. presses Enter on it, then Tab, and compares the stop it lands on with the first stop after the target;
4. moves the focus to it by script after a mouse click, to see if `:focus-visible` keeps it hidden.

A link counts as a skip link when it points to a place on the same page and its text or class says so ("skip", "jump to", "naar de …", "zum Inhalt", "aller au"). In another language with another class name, the script misses it and reports `no-skip-link`: check the first stops in `result.json`.

### The plan

```json
{
  "consent": [{ "click": "#reject-cookies" }],
  "settle": 800,
  "pages": [
    { "name": "home", "url": "https://example.org/" },
    { "name": "results", "url": "https://example.org/search?q=physio" },
    { "name": "menu-open", "url": "https://example.org/", "actions": [{ "click": "#menu" }], "viewports": [{ "width": 390, "height": 844 }] }
  ]
}
```

- `consent`: actions on the first page, once. The browser keeps the choice for the rest. Also test one page without it, and by hand: close the banner with the keyboard and press Tab. The next stop should be the skip link. The script can't tell, because it loads the page again after `consent`.
- `settle` (ms after load, default 500), `settleAfter` (ms after Enter, default 300; raise it for smooth scrolling), `viewports`, `maxTabs` (default 300), `browser` (`{ "channel": "msedge" }`, `{ "executablePath": "…" }`, `"args"`), `driver` (`"puppeteer"`).
- Actions: `click`, `press` (with `times`), `fill` (with `text`), `waitFor`, `wait`, `eval`. After them, Tab starts at the top again. Never put a real password in a plan.

### The output

Each page prints its skip links and findings; `result.json` also has every stop. Screenshots: `<page>-<width>-link-<stop>.png` and `<page>-<width>-after-<stop>.png`.

| Output | Means |
| --- | --- |
| `WARNING Tab ended in a loop` | A dialog or cookie banner keeps the focus: close it in the plan |
| `WARNING … the limit` | A very long page: raise `maxTabs` |
| `n before the content` | Stops before `main`, or before the `h1` when there's no `main` |

It can't look into closed shadow roots or iframes from another origin.

### Without Playwright or Puppeteer

With a browser tool that presses real keys and runs JavaScript: run the contents of `skip-links.js`, press Tab and call `SKIP_LINKS.record()` until it returns `null`, then `SKIP_LINKS.survey()`. For skip link number `n`: `prepare(n)`, press Enter, `afterEnter(n)`, press Tab, `afterTab(n)`. Keys sent as JavaScript events don't move the focus: without real keys, review the code only, and say in the report that nothing was tested.

## By hand

List these in the report when they weren't done:

1. **Firefox and Safari**: Tab, Enter, Tab. In Safari on a Mac, Tab only reaches links when that's turned on in its settings (or with Option+Tab).
2. **A screen reader**, for example NVDA with Firefox or VoiceOver with Safari: after Enter it goes on reading from the target, not from the top or the menu. The focus being in the right place doesn't prove this.
3. **A phone with a keyboard or switch**, when the mobile layout has its own menu.

## The test pages

After changing a script: `node <skill>/tests/check.mjs`, from a folder with Playwright or Puppeteer. It must report 0 pages not as expected.
