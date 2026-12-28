# Scanning, tracing and testing

`<skill>` is the folder this skill's `SKILL.md` is in.

## 1. Finding pages

```
node <skill>/scripts/scan-texts.mjs --discover https://example.org/ [--max 5]
```

Reads `robots.txt`, the sitemaps and the links on the start page, and groups the pages by their first path segment. Pages that `robots.txt` blocks are left out. Ask the user which sections matter and who each one is for.

## 2. The scan

Run it from a folder where Playwright (`playwright`, `playwright-core`, `@playwright/test`) or Puppeteer (`puppeteer`, `puppeteer-core`) is installed: the project, or a temporary folder outside the repository (`npm i playwright-core` there; it uses installed Chrome or Edge). Ask before downloading browsers or adding anything to the project. Start the dev server when you need it, and stop it afterwards.

```json
{
  "url": "https://example.org/",
  "audience": "general public",
  "crawl": { "max": 100, "include": "example.org/(help|products)/", "exclude": "/news/" },
  "pages": [{ "name": "policy", "url": "https://example.org/policy", "actions": [{ "click": "#show-all" }] }],
  "limits": { "nl": 20, "en": 25 },
  "allow": ["basisverzekering"]
}
```

- **`crawl`**: opens up to `max` pages (default 100), spread over the sections of the site. `include` and `exclude` are regular expressions on the full address. It waits at least 0.3 seconds between pages, or longer when `robots.txt` has a crawl delay. The scan says up front how long it takes: a longer crawl can run in the background.
- **`pages`**: pages to open in any case, with optional `actions` (`click`, `hover`, `focus`, `fill`, `press`, `waitFor`, `wait`, `eval`), `waitFor`, `ready`, `root`, `viewport`, `settle` and `settleAfter`.
- **`limits`**: words per sentence. **`allow`**: words that aren't a problem for this audience.
- **`root`**: the scan's root selector, default `body`. Use `main` when the rest of the page gets in the way.
- **`browser`**: `{ "channel": "msedge" }`, `{ "executablePath": "…" }` or `"args"`.

```
node <skill>/scripts/scan-texts.mjs <plan.json> --out <tmp-dir> --draft <tmp-dir>/draft.md [--title "<scope>"]
```

The terminal shows the proposed pages: the ones that look hardest and, when there are more than ten, two that look easy. `result.json` has every passage with its text, facts and signals, hardest first. The order comes from a weight inside the script. It isn't in the output, because a number would read as a score.

A passage is the text under one heading. Text in closed `details`, accordions and tab panels counts. A term in a sentence that opens an explanation stays in that sentence, and the explanation is a text of its own. Navigation, other buttons, labels and paragraphs that are only a link don't count.

| Output | Means |
| --- | --- |
| `FAILED … HTTP 404` | The sitemap lists a page that's gone: mention it |
| `Not checked: n files` | PDF and Word files: list them in the report |
| `n words in language "fr"` | Only Dutch and English are checked |
| `WARNING … hidden text` | Text no control seems to open. Open it with an action when users can reach it |
| `language: lang says en, the words look nl` | The `lang` attribute may be wrong, which also gives a screen reader the wrong voice (WCAG 3.1.1, 3.1.2). A guess for short texts |

**What the scan can't see**: text in images, PDFs, closed shadow roots and iframes, pages behind a login, and states its actions don't reach.

### Without Playwright or Puppeteer

Run the contents of `scripts/texts.js` in the page with any browser tool, then `plainLanguageScan("body")`. There's no order between pages and no crawl. **When nothing can render**, read the texts in the code and say in the report that the pages weren't checked.

## 3. Tracing to the code (codebase mode)

```
node <skill>/scripts/find-texts.mjs <repo>                               # the files with the most running text
node <skill>/scripts/find-texts.mjs <repo> --in <tmp-dir>/result.json    # where the proposed pages' texts are
```

"Not in the code" usually means the text comes from a CMS.

## 4. With readers

Every report ends with this, for the user to do:

1. Ask a few people from the audience to read the passage, also people who find reading hard.
2. Don't ask whether it's clear. Ask "What do you have to do now?" and "What does this mean for you, in your own words?"
3. A wrong answer is a problem in the text, not in the reader.

W3C explains how to involve people with disabilities: [Involving Users in Evaluating Web Accessibility](https://www.w3.org/WAI/test-evaluate/involving-users/).

## 5. The skill's own tests

`tests/nl.html` and `tests/en.html` have a passage for every signal, and false alarms such as place names and abbreviations. `data-expect` lists the signals a passage should get. After changing `texts.js` or `robots.mjs`:

```
node <skill>/tests/check.mjs
```

It must report 0 not as expected.
