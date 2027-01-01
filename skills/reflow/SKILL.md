---
name: reflow
description: Reflow and zoom review for any website or web codebase (WCAG 1.4.10). Opens each page in a real browser at every zoom level up to 400% (320 CSS pixels wide) and finds what sticks out and why, text that's cut off or hidden by overflow, fields too narrow to check what you typed, words that break in the middle, content that disappears on a small screen, scroll boxes with ordinary text or that the keyboard can't scroll, captions that scroll away, sticky headers that fill the window, and labels without a real space before them. Opens menus, panels and forms and checks those too. Searches CSS and Tailwind for the causes and fixes them at the source. Use when asked about reflow, 400% zoom, 320 pixels, horizontal scrolling, responsive layout for people with low vision, or a page that breaks when you zoom in.
license: MIT
---

# Reflow

Someone with low vision zooms in to 400%. A window of 1280 pixels then has 320 CSS pixels left, as wide as a small phone. If a line of text runs out of view, they scroll right and back for every line. The goal: **everything is there and works at 400%, and people only scroll down. Only content that needs two directions, such as a data table or a map, scrolls sideways, in its own box.**

**A page without a horizontal scrollbar isn't proof.** `overflow-x: hidden` removes the scrollbar and cuts off the text. A field can shrink until it shows eight characters. A filter can be gone. The browser check looks at each of these; the code shows where to fix them.

For a question rather than a review ("container query or media query?", "may this table scroll?"), answer from the references and skip the steps.

## References

- [`references/checks.md`](references/checks.md): what WCAG asks and what it allows, every check with its severity, and what only you can judge.
- [`references/fixes.md`](references/fixes.md): the fix per cause, in CSS and Tailwind, and which fixes only move the problem.
- [`references/testing.md`](references/testing.md): running the scripts, the plan, reading the output, the fallbacks, and the checks by hand.
- `scripts/`: `check-reflow.mjs` (the browser check), `reflow.js` (its in-page part), `find-reflow.mjs` (searches the code). `tests/check.mjs` runs both on small pages and files with one known problem each. `<skill>` below is the folder this `SKILL.md` is in.

## Rules

- **Say the mode first.** **Codebase mode**: a repository with the site's code; findings are traced to their source and can be fixed. **URL mode**: a live site without code; audit only.
- **Keep three severities apart.** **Failure**: WCAG A or AA, with the criterion. **Should fix**: a barrier WCAG doesn't clearly forbid. **Lead**: a question for you, which ends up as one of the other two or is dismissed.
- **Judge every finding and every lead.** Keep it or dismiss it with a reason. A logo that drops a word isn't missing information.
- **A hit in the code isn't a problem yet.** `nowrap` on a label of two words is fine. Report only what shows in the browser, or what you can show breaks with realistic content.
- **Never fix it by hiding.** No `overflow-x: hidden` on the page, no `display: none` to make room, no smaller text, no blocked zoom.
- **Audit first, local by default.** Apply fixes when the user asks. Commit, push or publish only when the user asks.

## Steps

### 1. Mode, pages and states

Decide the mode. Pick one page per template, and the ones with the widest content: tables, forms, code, filters, long words, each language. Then add states, because much of a page is only there after a click: the menu open, a dialog open, search results, a form with errors. The script presses buttons that say they open something (`aria-expanded`, `aria-haspopup`, tabs, `summary`), but only at 400%, one at a time, and it can't fill in a form. Its output lists the buttons it didn't press: small feedback and report forms are easy to forget. Tell the user the mode and the list, and go on; they can correct you.

**Done when** every template has a page on the list, and every menu, dialog and form on those pages has a state on it, or a reason why not.

### 2. Search the code (codebase mode)

Run `node <skill>/scripts/find-reflow.mjs <repo>`. Use the hits to add pages to the list: a component with a fixed width needs a page that shows it.

**Done when** every hit is on a page in the list, or you've read it and know why it can't break.

### 3. Check in the browser

Read `testing.md`. Run `check-reflow.mjs` on the list. Fix the plan and run again after an `ERROR`, `not-tested` or `state-gone`, and after you've added a state for each button in "Buttons that weren't pressed" that opens something. Look at the screenshots at 100% and 400% next to each other, one pair per template: text on top of other text, and a layout that's technically fine but unusable, only show there. For an open panel, look at `-400-window.png`: in the full-page picture it's pasted over the top of a long page.

**Done when** every page and state ran without errors, every button that opens something was pressed or has a reason why not, and you've looked at a pair of screenshots per template.

### 4. Judge

Read `checks.md`. Go through every finding and lead, then judge what the script can't: whether content needs two directions, whether missing content is somewhere else, and whether the order on screen still matches the Tab order.

**Done when** every finding has a severity and a source location (or the reason it has none), and every lead is kept or dismissed.

### 5. Report

Write `reports/accessibility/reflow-<scope>-<YYYY-MM-DD>.md` in the root of the repository (the current folder in URL mode), in the language the user writes in:

- **Mode and scope**: pages, states, zoom levels, browser, date.
- **Result**: a table with one row per page: scrolls sideways, cut off, fields, missing, scroll boxes.
- **Findings**: severity, criterion, from which zoom level, what it means for someone who zooms in, the source location, the fix. One finding per cause, with the pages it's on.
- **Dismissed**: with the reason.
- **By hand**: what wasn't tested, from `testing.md`.

A page without findings gets a row in the table, not a compliment. In an audit, stop here and offer the fixes.

**Done when** the report is written.

### 6. Fix (when asked)

Fix the cause with `fixes.md`, in the component that has it, the project's way: its CSS or its utility classes. The `fits with …` in the output is a lead to the cause, not the fix to paste.

**Done when** every chosen fix is applied.

### 7. Verify

Run the project's tests, types and lint, and the same plan again. A fix for one finding can cause another: a field that may shrink becomes too narrow.

**Done when** the project's checks pass (failures from before the change named as such), each fixed finding is gone, nothing new appeared, and the page at 100% looks the same as before.

Reply with the report's path, the mode, the count per severity, the worst findings, and what still needs a check by hand.
