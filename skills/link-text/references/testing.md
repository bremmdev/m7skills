# Testing link names

Three levels: the static inventory says where links and their texts come from in the code; the rendered scan gets the names the browser computes, on the pages and in the states users see; real assistive technology and other browsers prove what the scan can't.

`<skill>` is the folder this skill's `SKILL.md` is in.

## 1. The static inventory (codebase mode)

```
node <skill>/scripts/find-links.mjs <repo> [--json]
```

It reads the files git tracks (or walks the folder) and prints the link elements and router link components with their counts, the files with the most links (shared components first), vague text in source and translation files, links named with `aria-label` and `aria-labelledby`, visually hidden text, new windows and files, links that act as buttons, click handlers that navigate, and `title` on links. In Markdown only real links count. Hits in tests and stories are counted, not listed. Each line is a lead: read the code around it.

## 2. The rendered scan

`scripts/scan-links.mjs` opens every page of a plan in Chromium, runs actions (close the cookie banner, open a menu), runs `scripts/links.js` in the page, checks the destinations, and groups links that repeat across pages. Chromium is started with `--enable-blink-features=ComputedAccessibilityInfo`, so every name is Chromium's own (`element.computedName`); the scan also computes the name itself and flags any link where the two differ.

Run it from a folder where Playwright (`playwright`, `playwright-core`, `@playwright/test`) or Puppeteer (`puppeteer`, `puppeteer-core`) is installed: the project, or a temporary folder outside the repository (`npm i playwright-core` there; it uses installed Chrome or Edge, or browsers Playwright downloaded before: match the `playwright-core` version to them). Ask before downloading browsers or adding anything to the project. Start the dev server in the background, wait until it answers, and stop it afterwards if you started it. Pages behind a login need a test account from the user; a plan never holds a real password.

### Finding pages (URL mode)

```
node <skill>/scripts/scan-links.mjs --discover https://example.org/ [--max 5]
```

Reads `robots.txt`, the sitemaps and the start page's links (same origin), and groups the pages by their first path segment. Propose one page per template (home, an overview, a detail page, a search result, a form, an article) plus the states where links appear, and let the user confirm. A site that renders with script shows few links in its HTML: scan the start page to see its templates.

### The plan

```json
{
  "url": "https://example.org/",
  "settle": 1500,
  "viewport": { "width": 1280, "height": 800 },
  "destinations": { "max": 50, "external": false, "render": true },
  "pages": [
    { "name": "home", "actions": [{ "click": "#CybotCookiebotDialogBodyButtonDecline" }, { "wait": 800 }] },
    { "name": "search-results", "url": "https://example.org/search?q=huisarts" },
    { "name": "detail", "url": "https://example.org/provider/123" },
    { "name": "home-mobile-menu", "viewport": { "width": 390, "height": 844 }, "actions": [{ "click": "#menu-button" }] }
  ]
}
```

- **Plan**: `url`, `waitFor` (a selector), `ready` (a JavaScript expression, such as hydration), `viewport`, `root` (the scan's root selector, default `body`), `settle` (ms after load, default 500), `settleAfter` (ms after the actions, default 300), `destinations`, `browser` (`{ "channel": "msedge" }` or `{ "executablePath": "…" }`, plus `"args": ["--no-sandbox"]`, which Puppeteer needs when it runs as root), `driver` (`"puppeteer"` to prefer it).
- **Page**: `name`, and optionally `url`, `waitFor`, `ready`, `root`, `viewport`, `actions`, `settle`, `settleAfter`.
- **Actions**: `{ "click" | "hover" | "focus": selector }`, `{ "fill": selector, "text": "…" }`, `{ "press": "Escape", "times": 1 }`, `{ "waitFor": selector }`, `{ "wait": ms }`, `{ "eval": "js" }`.
- **Destinations**: `max` unique destinations (default 50; 0 turns the check off), the ones with findings first. Same origin only, fetched from the page so cookies apply; `external: true` also fetches other origins, from Node without cookies, only when the user asks. `render: true` opens a destination in the browser when its HTML has no `h1` (a site that renders with script).
- **Cookie banners**: one action on the first page is enough; the browser keeps the cookie for the rest. Cookiebot: `#CybotCookiebotDialogBodyButtonDecline`; OneTrust: `#onetrust-reject-all-handler`; otherwise read the banner's buttons.

```
node <skill>/scripts/scan-links.mjs <plan.json> --out <tmp-dir> --draft <tmp-dir>/draft.md [--title "<scope>"]
```

`<tmp-dir>/result.json` has every link per page: its name (Chromium's) and the scan's own, where the name comes from, the visible, visually hidden and hidden text, the destination and its check, the landmark, the nearest heading, a selector, the findings and flags. `--draft` writes a Markdown draft of the report: the repeated links once, the links list of each page, the findings by check, and the destinations with their title and `h1`. The agent turns it into the report.

The terminal prints each page's links with findings, the counts per check, and the destination summary:

| Output | Means |
| --- | --- |
| `WARNING n links skipped because they're inert: a modal dialog is open` | A cookie banner or dialog is open: close it with an action and scan again |
| `flag This scan computed "…"; Chromium's name is used` | The scan's own computation differs from Chromium's: trust Chromium's. If it happens often, the fallback route (without `computedName`) is unreliable for this site: say so |
| `redirects to …`, `redirects to a login page`, `HTTP 404`, `serves application/pdf` | Destination notes: a moved page, a link that needs a login, a broken link, a file |
| `n over the cap` | Destinations not checked: raise `max` for a second run, or say so in the report |

**What the scan can't see**: closed shadow roots, cross-origin iframes, links drawn in a canvas, states its actions don't reach, buttons that navigate (only the static inventory finds those), and the names Firefox and Safari compute.

### Without Playwright or Puppeteer

Use any browser tool that runs page JavaScript: run the contents of `scripts/links.js` in the page, then `linkTextScan()` (in a tool that takes a function: `() => { <contents of links.js>; return linkTextScan(); }`). The names are then the scan's own computation, not Chromium's (`nameSource` says which): say so in the report. Destinations aren't checked: open the ones that matter by hand, and compare the comparisons across pages yourself.

**When nothing can render**, the report rests on the static inventory, marked as unverified, with the pages to check in a browser listed.

## 3. By hand

The report gives the user these steps for the worst findings and for every fix:

1. **The links list**: NVDA+F7 (Elements List, Links) in Firefox and Chrome; Insert+F7 in JAWS; VO+U, then Links, in Safari. Read the list without the page: does every name say where it goes, and are there duplicates?
2. **Voice control**: Voice access on Windows, Voice Control on macOS or iOS. Say "click" and the visible text of a changed link: is it the only match?
3. **Firefox and Safari names**: select the link and read what the browser computes in the Accessibility panel of Firefox's developer tools, and in the Accessibility section of the Node sidebar in Safari's Web Inspector. Check every `missing-space-other-browsers` finding and every link with visually hidden text.
4. **Other viewports**: when `hidden-text-not-in-name` shows a responsive variant, check the name at that size.

## The test page

`tests/links.html` has one example of every check and links that are fine; `data-expect` lists the findings each link should get, `data-name` the name Chromium computes. After changing `links.js` or the word lists:

```
node <skill>/tests/check.mjs             # Chromium's names
node <skill>/tests/check.mjs --scan-only # the scan's own name computation
```

Both must report 0 links not as expected.
