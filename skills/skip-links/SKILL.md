---
name: skip-links
description: Skip link review for any website or web codebase. Presses Tab and Enter in a real browser to test whether each skip link becomes visible, whether its target exists, and where the focus goes next. Finds pages without a skip link, links that stay hidden or sit under a sticky header, targets that are gone, scripts that only scroll, :focus-visible that hides the link, long blocks such as filters that deserve their own skip link, and too many skip links. Fixes them at the source. Use when asked about skip links, "skip to content", "skip navigation", bypass blocks (WCAG 2.4.1), or getting past a menu or filters with a keyboard.
license: MIT
---

# Skip links

Someone who uses only a keyboard passes every link in the menu on every page. A skip link takes them past it in two keys. Headings and landmarks don't help them: Tab doesn't stop there, and only assistive technology can jump to them. The goal: **one skip link to the main content as the first stop, which people can see and which moves the focus. A second one only where a long block stands between people and what they came for.**

**Only pressing the keys proves it.** A skip link that looks right in the code can stay hidden, point to an id that's gone, or scroll without moving the focus. The browser check decides; the code shows where to fix it.

For a question rather than a review ("should the target have `tabindex`?", "`:focus` or `:focus-visible`?"), answer from the references and skip the steps.

## References

- [`references/checks.md`](references/checks.md): every check with its severity, what's a requirement and what's our preference, and what only you can judge.
- [`references/fixes.md`](references/fixes.md): the markup and CSS that work, and the fix per check.
- [`references/testing.md`](references/testing.md): running the scripts, the plan, reading the output, the fallbacks, and the checks by hand.
- `scripts/`: `find-skip-links.mjs` (static inventory), `check-skip-links.mjs` (presses the keys), `skip-links.js` (its in-page part and the word lists). `tests/check.mjs` runs the check on small pages with one known problem each. `<skill>` below is the folder this `SKILL.md` is in.

## Rules

- **Say the mode first.** **Codebase mode**: a repository with the site's code; findings are traced to their source and can be fixed. **URL mode**: a live site without code; audit only.
- **Keep three severities apart.** **Failure**: WCAG A or AA, with the criterion. **Should fix**: the skip link doesn't do its job, or is missing. **Advice**: our preference. A page without a skip link can pass 2.4.1 with headings or landmarks: call it Should fix, and say it's stricter than WCAG.
- **One is the default.** Never propose a skip link per block. A second one needs a reason: people pass a long block on nearly every visit to do what they came for.
- **`tabindex="-1"` on the target is a preference.** What's required is that the next Tab goes on from the target.
- **Judge every finding and every lead.** Keep it or dismiss it with a reason. A table of contents has many links, but it isn't in the way.
- **Audit first, local by default.** Apply fixes when the user asks. Commit, push or publish only when the user asks.

## Steps

### 1. Mode and pages

Decide the mode. Pick one page per template, since a skip link usually lives in a shared layout but its target doesn't: home, an overview, a detail page, a form, search results. Add every layout of its own, each language, and pages with filters or another long block. Tell the user the mode and the pages, and go on; they can correct you.

**Done when** every template that writes a page has a page on the list, or a reason why not.

### 2. Inventory (codebase mode)

Run `node <skill>/scripts/find-skip-links.mjs <repo>` and read every hit in context: the link, each template that writes `<body>`, every target, the CSS.

**Done when** you know which file makes the skip link, and which file makes the target on each template.

### 3. Press the keys

Read `testing.md`. Run `check-skip-links.mjs` on the pages, at the default two sizes (the second is 400% zoom). Fix the plan and run again after a `WARNING` or `ERROR`. Look at the screenshots: `link-*` shows the skip link with focus, `after-*` the page after Enter.

**Done when** every page is tested at both sizes without warnings, and you've looked at the screenshots of each template.

### 4. Judge

Read `checks.md`. Go through every finding and lead, then judge what the script can't: whether the text names the destination, whether the target is where the content starts, whether a long block is really in the way, and whether there are too many skip links.

**Done when** every finding has a severity and a source location (or the reason it has none), and every lead is kept or dismissed.

### 5. Report

Write `reports/accessibility/skip-links-<scope>-<YYYY-MM-DD>.md` in the root of the repository (the current folder in URL mode), in the language the user writes in:

- **Mode and scope**: pages, sizes, browser, date.
- **Result**: a table with one row per page: the skip link, visible, focus after Enter, the next Tab, stops skipped.
- **Findings**: severity, criterion, what happens to someone with a keyboard, the source location, the fix.
- **Dismissed**: with the reason.
- **By hand**: what wasn't tested, from `testing.md`.

A page without findings gets a row in the table, not a compliment. In an audit, stop here and offer the fixes.

**Done when** the report is written.

### 6. Fix (when asked)

Fix at the source with `fixes.md`: the shared layout for the link, each template for its target. Write it the project's way: its CSS, its translation files, every language.

**Done when** every chosen fix is applied.

### 7. Verify

Run the project's tests, types and lint, and the same plan again.

**Done when** the project's checks pass (failures from before the change named as such), each fixed finding is gone, and nothing new appeared.

Reply with the report's path, the mode, the count per severity, the worst findings, and what still needs a check by hand.
