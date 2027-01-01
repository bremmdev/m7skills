# Testing reflow

`<skill>` is the folder this skill's `SKILL.md` is in.

## Searching the code (codebase mode)

```
node <skill>/scripts/find-reflow.mjs <repo> [--json]
```

Searches CSS, `<style>` blocks and Tailwind classes. It leaves out rules that only apply from a certain width (`min-width`, `md:`), because they don't reach a narrow window. It misses styles in JavaScript objects, class names put together from parts, and a `flex: 1` whose selector doesn't start with that of its row. Everything it prints is a lead.

## In the browser

```
node <skill>/scripts/check-reflow.mjs <url> [<url> ...] --out <tmp-dir>
node <skill>/scripts/check-reflow.mjs <plan.json> --out <tmp-dir>
```

Run it from a folder where Playwright (`playwright`, `playwright-core`, `@playwright/test`) or Puppeteer (`puppeteer`, `puppeteer-core`) is installed: the project, or a temporary folder outside the repository. It uses installed Chrome or Edge when there's no downloaded browser. Ask before downloading browsers or adding anything to the project. Start the dev server in the background, and stop it afterwards if you started it. With many pages, split them over two or three runs at the same time, each with its own `<tmp-dir>`.

On each page it:

1. opens the page at 1280 by 1024, runs the actions, and notes every text, control and field;
2. makes the window smaller without loading the page again, as zooming does, to the size at 125, 150, 175, 200, 250, 300 and 400%, and looks at every line of text at each size;
3. at 400% (320 by 256), measures what stays covered while you scroll, on the page or in an open panel, and presses the right arrow key in every scroll box;
4. presses every button with `aria-expanded="false"` or `aria-haspopup`, every tab and every `summary`, one at a time, looks at the page again after each, and closes it;
5. compares the content with 100%, and counts what's behind those buttons as still there.

Step 4 clicks on the site. It only opens things and never sends a form, but a button can do more than it says. On a live site, read the names of the buttons first, and put the ones that could change something in `skip`.

### The plan

```json
{
  "consent": [{ "click": "#reject-cookies" }],
  "settle": 1500,
  "pages": [
    { "name": "home", "url": "https://example.org/" },
    { "name": "menu-open", "url": "https://example.org/", "actions": [{ "click": "#menu" }] },
    { "name": "form-errors", "url": "https://example.org/contact", "actions": [{ "fill": "#email", "text": "sanne.vries@example.com" }, { "click": "form button" }, { "wait": 500 }] },
    { "name": "small-menu", "url": "https://example.org/", "narrowActions": [{ "click": "#hamburger" }] }
  ]
}
```

- `consent`: actions on the first page, once. The browser keeps the choice for the rest.
- `settle` (ms after load, default 800; raise it for a page that fetches its content), `settleAfter` (ms after each new size, default 300), `zooms` (default as above; the last one has to be the highest), `browser` (`{ "channel": "msedge" }`, `{ "executablePath": "…" }`, `"args"`), `driver` (`"puppeteer"`).
- Actions: `click`, `press` (with `times`), `fill` (with `text`), `waitFor`, `wait`, `eval`. `actions` run at 100%. Selectors are those of the driver: with Playwright `button:has-text('Filter')` works too.
- `narrowActions`: actions for what only exists in a smaller window, such as a menu button. They run at 400%, or from the zoom level in `narrowFrom` (`"narrowFrom": 150`).
- `skip`: selectors of buttons step 4 leaves alone, for the whole plan or one page. `maxOpeners` (default 20): how many buttons it presses per page.
- To test the cookie banner itself, make a second plan without `consent`.
- Never put a real password in a plan.

### The output

Each page prints its findings, with the zoom levels they appear at, its scroll boxes, and what's behind which button. `result.json` also has everything per zoom level. `missing.txt` lists everything that's missing. Screenshots: `<page>-100.png` and `<page>-400.png` (the whole page), `<page>-400-window.png` (only the window), and `<page>-400-open-<n>.png` when pressing a button gave a finding. Is something half visible in them? Then it was still fading in: raise `settle`.

| Output | Means |
| --- | --- |
| `A (because of B) ends at 412px` | A is the first element that sticks out, B the deepest one that sticks out just as far. Start at B |
| `fits with min-width: 0 on …` | The script tried a few changes, and this one alone made it fit. It points at the cause. It can also cause a new problem, such as a field that's too narrow |
| `keyboard: yes, the browser makes it focusable` | It works in Chromium without `tabindex`. Check Safari by hand |
| `After pressing "Report": …` | The problem is only there when that button is open |
| `NOT PRESSED: 12 more` | There are more buttons than `maxOpeners`. Cards in a list that are all the same: leave it. Otherwise raise it |
| `behind "Menu": 6 texts or controls` | Hidden at 400%, and that button shows them |
| `On every page` | What all pages in this run share, such as the navigation. Judge it once |

A field is measured with its own value and with a longer one, also with the focus in it, because some fields grow then: an email address for `type="email"`, 14 characters for plain text.

The browser runs without a visible window and has no scrollbar that takes up room. With a real window, 400% zoom on Windows leaves about 316 pixels in Chrome and Edge. Something that fits with 3 pixels to spare can still stick out there.

It can't look into closed shadow roots or iframes.

### Without Playwright or Puppeteer

With a browser tool that can set the window size and run JavaScript: run the contents of `reflow.js`, then `REFLOW.look()` at 1280 by 1024 and at 320 by 256, and compare `out`, `cut`, `fields`, `boxes`, `joins` and `broken`. Open each menu and panel and run `REFLOW.look()` again. `REFLOW.content()` at both sizes shows what's missing, `REFLOW.stuck()` the sticky parts, `REFLOW.unreachable()` what Tab can't reach. Without a browser, review the code only, and say in the report that nothing was tested.

## By hand

List these in the report when they weren't done:

1. **Real zoom** in Chrome or Edge and in Firefox: a window of 1280 pixels, 400%. A narrow window isn't exactly the same: the scrollbar takes up room, and fonts get rounded differently.
2. **Safari**: whether the keyboard reaches each scroll box without `tabindex`.
3. **Menus and dialogs at 400%**: open, scroll to the end, close.
4. **Each field with a long value**, and a form with errors.
5. **Tab through the page at 400%**: the focus stays in view and follows the order on screen.
6. **A larger font size in the browser**, at 100% zoom: layouts with limits in `px` don't follow it.

## The test pages

After changing a script: `node <skill>/tests/check.mjs`, from a folder with Playwright or Puppeteer. It must report 0 not as expected.
