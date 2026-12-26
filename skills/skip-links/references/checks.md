# The checks

What each finding of `check-skip-links.mjs` means, and how to judge it. **Failure** is WCAG A or AA. **Should fix** means the skip link doesn't do its job. **Advice** is a preference. **Lead** is a question for you.

## What WCAG asks

- **2.4.1 Bypass Blocks (A)**: a way past blocks that repeat on several pages. A skip link does it ([G1](https://www.w3.org/WAI/WCAG22/Techniques/general/G1), [G123](https://www.w3.org/WAI/WCAG22/Techniques/general/G123), [G124](https://www.w3.org/WAI/WCAG22/Techniques/general/G124)), but so do landmarks ([ARIA11](https://www.w3.org/WAI/WCAG22/Techniques/aria/ARIA11)) and headings ([H69](https://www.w3.org/WAI/WCAG22/Techniques/html/H69)). A page without a skip link can pass. W3C's [test rule](https://www.w3.org/WAI/standards-guidelines/act/rules/cf77f2/proposed/) says headings only help people who can jump between them, and recommends links because they help everyone.
- **2.4.7 Focus Visible (AA)**: a skip link that has the focus and stays hidden fails.
- **2.4.11 Focus Not Obscured (Minimum) (AA)**: a skip link, or the stop you land on, that's completely under a sticky header or banner fails. Partly covered passes.

## Findings

| Check | Severity | What it means, and how to judge it |
| --- | --- | --- |
| `hidden-on-focus` | Failure, 2.4.7 | Tab reaches the link and nobody sees it. Look at the screenshot: an animation longer than 350 ms is a false alarm |
| `covered` | Failure, 2.4.11 | Something is completely on top of the link |
| `next-covered` | Failure, 2.4.11 | The first stop after the target is completely covered |
| `no-skip-link` | Should fix; Failure of 2.4.1 without landmarks and headings | More than two stops before the content, and no skip link. Stricter than WCAG on purpose. Before you call it a Failure, check that the block repeats on other pages |
| `not-reachable` | Should fix | The link is in the page, but Tab never gets there. Usually `display: none` or `visibility: hidden`, which also takes it out of the accessibility tree. Only at the small size? Then the design may hide it on purpose, because the block it skips is collapsed there: count the stops that are left, and make it Advice or dismiss it |
| `target-missing` | Should fix | No element has the id. Enter does nothing. Also a Failure of 2.4.1 when it's the only way past the block |
| `focus-not-moved` | Should fix | After Enter and Tab the focus isn't on the first stop after the target. Usually a script that calls `preventDefault()` and only scrolls |
| `duplicate-id` | Should fix | The browser takes the first. Which one was meant? |
| `not-first` | Should fix | Other stops come before the skip link to the main content. A cookie banner may: the script leaves out what it recognizes as one, so check the rest yourself |
| `target-covered` | Should fix | Something sticky is on top of the start of the target after Enter. Look at the screenshot: if it only covers empty space, dismiss it; if the first item is still readable, it's Advice |
| `target-no-indicator` | Should fix | The target gets the focus and looks the same as before. On a large target such as `main`, look at the screenshot |
| `partly-covered` | Advice | Passes 2.4.11 |
| `indicator-cut-off` | Advice | The browser scrolls the target to the top edge, so the top of the outline is outside the window |
| `target-without-focus` | Advice | It works, but nothing shows where you are. See Preferences |
| `only-focus-visible` | Advice | The link is hidden when a script or assistive technology moves the focus after a mouse click. No difference for people who press Tab |
| `in-nav` | Advice | A landmark around only the skip link adds noise for screen reader users, and nothing asks for it. W3C's own accessibility site does it, so it's no more than advice |
| `vague-text` | Advice | "Skip" or "Skip navigation" names what you leave, not where you go |
| `skips-little` | Advice | It saves less than two stops, while it's a stop itself. Judge it over all pages: on another page the same link can save twenty |
| `many-skip-links` | Advice | More than two. W3C says [too many is counterproductive](https://www.w3.org/WAI/people-use-web/tools-techniques/navigation/) and gives no number |
| `long-block` | Lead | Eight or more stops in one block, with content after it. See below |
| `not-a-link`, `not-tested` | Lead | A button, a link that changes the page, or a page behind an open dialog: test it by hand, or change the plan |

## Preferences, and what others do

Say in the report that these are preferences.

- **The target: the `h1`, with a fixed `tabindex="-1"`.** The title gets a visible outline, so you see where you are. A heading is small, so people rarely click it by accident. With `tabindex="-1"` on `main`, a click anywhere in the text puts the focus on `main`, and in Chrome and Edge the next Tab goes back to its first link. NL Design System puts it on `main`; GOV.UK adds it with a script and removes it on blur, which avoids that. All of these work: don't replace a working solution.
- **`:focus`, not `:focus-visible`, to reveal the link.** GOV.UK, USWDS and NL Design System use `:focus`.
- **After the cookie banner.** GOV.UK puts the skip link right after it. The Scottish Government puts it before. Both are fine; anything else before it isn't.
- **Hidden until focus, or always visible.** W3C allows both and prefers always visible (G1). For a skip link before a block such as filters, always visible helps more people: with voice control you can only name what you see, and on a phone it saves scrolling.
- **Directly in `body`, before the header.** GOV.UK does this. A [2022 report](https://github.com/alphagov/govuk-design-system/issues/2131) says that with the skip link inside `header`, VoiceOver's shortcut to the start of the page doesn't move the focus. NL Design System [recommends the `header`](https://www.nldesignsystem.nl/wcag/2.4.1/), so people who jump between landmarks don't miss it. Both are fine: never report a skip link in the `header` as a problem. Being the first stop matters more.
- **"Not inside a landmark"** is a warning some automated tools give for skip links. GOV.UK says it doesn't apply to them. Dismiss it.

## What only you can judge

**Is a long block in the way?** The script counts stops, not purpose. Propose a second skip link, right before the block, only when all of these are true:

1. People come for what's after the block.
2. They pass it on nearly every visit, or again after every search or page.
3. The block can't be moved after the content, shortened or collapsed. That's often the better fix.

Filters before results: yes. A table of contents, a list of sources or the results themselves: no, that's what people came for.

**2.4.1 and filters.** The criterion is about blocks on several pages. With filters on one page only, it asks for nothing; the barrier is the same. Call it Should fix.

**Is the target the right place?** It should be where the content of this page starts: after the breadcrumbs, before anything the page is about.

**Does the text say where it goes?** "Skip to content", "Naar de hoofdinhoud", "Go to search results". In the language of the page.
