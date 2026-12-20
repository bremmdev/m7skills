---
name: link-text
description: Link text review for any website or web codebase. Lists every link with the name screen readers and voice control get, shows the links list as a screen reader user sees it, checks where each link goes, and finds vague names ("Lees meer", "Read more", "Click here"), the same name for different destinations, aria-label and aria-labelledby that drop or bury the visible text, missing spaces before visually hidden text, image and icon links without a name, URLs as names, files and new windows that aren't announced, and links that act as buttons. Proposes better names and fixes. Use when asked about link text, link names, "read more" or "click here" links, link purpose (WCAG 2.4.4, 2.4.9), label in name (2.5.3) for links, links lists, image links, links that open a new window or download a file, or duplicate link names.
license: MIT
---

# Link text

Screen reader users jump from link to link with Tab or a quick key, or open a links list (NVDA's Elements List, VoiceOver's rotor) that shows every link on the page by its name alone. Voice control users click a link by saying its text. In all of those, the text around the link is gone. Ten times "Lees meer" in a links list says nothing; an `aria-label` that drops the visible text means "klik Lees meer" finds nothing. The goal: every link's name says where it goes or what it does, on its own; it contains what's visible, at the start; and it's short.

**The browser decides the name; the code shows where to fix it.** The names that count are the ones Chromium computes on the rendered page (`element.computedName`): `aria-labelledby`, hidden text and CMS content only show up there. The codebase is for finding where each name comes from, and for what no rendered page shows.

For a question rather than a review ("is aria-label or visually hidden text better here?", "does this pass 2.4.4?"), answer from the references and skip the steps.

## References

- [`references/names.md`](references/names.md): how a link gets its name, where spaces come from, what's visible text, and where links show up without context. Read before judging any name.
- [`references/checks.md`](references/checks.md): every check with its severity and criterion, how it's found, and how to judge it, including what only the agent can judge.
- [`references/fixes.md`](references/fixes.md): the order of fixes (visible text, heading, `aria-labelledby`, hidden text, `aria-label`), the fix per check, and where to make it.
- [`references/testing.md`](references/testing.md): the static inventory, the plan and the rendered scan, finding pages on a live site, the fallbacks, and the checks by hand.
- `scripts/`: `find-links.mjs` (static inventory), `links.js` (the word lists, the checks and the in-page scanner), `scan-links.mjs` (rendered pages, destinations, a draft report). `tests/` holds a test page with every check. `<skill>` below is the folder this `SKILL.md` is in.

## Output

- **One report**: `reports/accessibility/link-text-<scope>-<YYYY-MM-DD>.md` in the root of the repository, or of the current folder in URL mode. Plans, `result.json` and the draft live in the system's temporary directory.
- **Audit first, local by default.** Code fixes are proposals in the report, applied when the user asks. Wording is always a proposal: the writer or content owner decides. Commit, push, or put the report anywhere online only when the user asks.
- **Languages**: the report in the language the user writes to you in; proposed names in the language of the page.

## Rules

- **Say the mode first.** **Codebase mode**: a repository with the site's code; the skill renders it and traces every finding to its source. **URL mode**: a live site without code; audit only, proposals as text. Tell the user which mode you're in, why, and what the other mode would add, in your first reply and at the top of the report.
- **Chromium's name decides.** Static hits and the scan's own computation are leads. Firefox and Safari don't expose their names to scripts: what depends on them goes in the manual checks.
- **Every unique link is judged**, not only the ones the scan flags. The word lists catch the obvious names; read every name in every links list, and every destination. Each link is **Clear** or has findings. Each scan finding is kept or dismissed with a reason.
- **Three severities, never mixed.** **Failure**: WCAG A or AA, with the criterion and failure technique. **Should fix**: the name alone isn't enough, the 2.4.9 bar, stricter than AA on purpose; say so. **Advice**: worth doing. A vague name is a Failure of 2.4.4 only when its sentence, paragraph, list item or table cell doesn't explain it either.
- **Label in name**: a name that doesn't contain the visible text fails 2.5.3; one that contains it, but not at the start, is Advice.
- **Fix in order, at the source**: visible text, the heading as link, `aria-labelledby`, visually hidden text, `aria-label` (`fixes.md`). In the shared component or the translation file, not per page.
- **Repeated links once.** Navigation and footer links that repeat across pages are one group, judged and reported once.

## Steps

### 1. Mode

Decide the mode from what you have: a repository with the site's code, or only a URL. With both, codebase mode, and the URL is where the scan runs. Tell the user the mode, why, and the other mode.

**Done when** the user knows the mode and what the other one would add.

### 2. Survey (codebase mode)

Find the framework and its router link component, the shared components that render links (cards, teasers, navigation, a `Link` wrapper), where link texts come from (code, translation files, a CMS), the visually-hidden class or component, how the site runs (dev server, what it needs, a login) and the test runner.

**Done when** you can say where link texts are written and how to reach each page type in a browser.

### 3. Pages

Propose the pages to scan: one per template, plus the states where links appear (an open menu, loaded cards, a second results page, a mobile viewport when the navigation changes). In codebase mode from the routes; in URL mode with `scan-links.mjs --discover` (`testing.md`). Let the user confirm or change the list.

**Done when** the user has confirmed the pages and states.

### 4. Inventory (codebase mode)

Run `node <skill>/scripts/find-links.mjs <repo>` and read every lead in context.

**Done when** you know which components and files produce the links, and every lead is understood.

### 5. Scan

Read `testing.md`. Write the plan (close a cookie banner with an action), run `scan-links.mjs` with `--draft`, and read the output. Fix the plan and run again when a page warns about inert links, fails, or misses a state.

**Done when** every confirmed page and state is scanned without warnings, and the destinations are checked (or the reason why not is noted).

### 6. Judge

Read `names.md` and `checks.md`. Go through the links list of every page and the repeated group: judge every unique name, every scan finding (keep or dismiss, with the reason), the context of every vague name (Failure or Should fix), and every destination's title and `h1` against the names that lead there. Add findings the lists can't catch. For every finding, propose the fix and, for wording, a name in the page's language.

**Done when** every unique link is Clear or has findings with a severity, a criterion and a proposal, and no scan finding is unexplained.

### 7. Trace (codebase mode)

For every finding, find the file and line it comes from: the component, the template, the translation key. Repeated findings usually come from one place.

**Done when** every finding has a source location, or the reason it has none (CMS content, a third-party script).

### 8. Report

Write the report (below) from the draft. If the user asked for an audit only, stop here with an offer to apply the code fixes.

**Done when** the report is in `reports/accessibility/`.

### 9. Fix (when asked)

Apply the code fixes the user chose, at the source (`fixes.md`), and wording only as the user decided it. Update tests that query links by name.

**Done when** every chosen fix is applied.

### 10. Verify

Run the project's tests, type checks and linters for the changed files. Run the same plan again and compare: every fixed link has its new name in Chromium, and nothing new appeared.

**Done when** tests, types and lint pass (failures that predate the change named as such) and the second scan matches the fixes.

## The report

- **Mode**: which, why, and what the other mode adds. What was scanned: pages and states, the browser and date, destinations checked and skipped.
- **Summary**: the count per severity and per check, and the worst findings in a sentence each. One line on the severities: Should fix is the 2.4.9 bar, stricter than AA on purpose.
- **Repeated on several pages**: the group, once: name, destination, where, findings, proposal.
- **Per page, the links list as a screen reader shows it**: one row per link in page order: number, name, destination, findings, the proposed name, and where it lives. Codebase mode: the file and line. URL mode: the landmark, the nearest heading above it, and a CSS selector.
- **Findings by check**: severity, criterion, every link with it, the reason, the fix.
- **Destinations**: names that don't match where they go, broken links, logins, files.
- **Dismissed**: scan findings that aren't problems, with the reason.
- **By hand**: the steps from `testing.md` for the worst findings and the fixes; what the scan couldn't see.

Reply with the report's path, the mode, the count per severity, the worst findings, and the manual checks.
