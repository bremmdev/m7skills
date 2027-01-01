# The checks

What each finding of `check-reflow.mjs` means, and how to judge it. **Failure** is WCAG A or AA. **Should fix** is a barrier WCAG doesn't clearly forbid. **Lead** is a question for you.

## What WCAG asks

**1.4.10 Reflow (AA)**: at 320 CSS pixels wide, people can read and use everything without scrolling in two directions. That's a window of 1280 pixels at 400% zoom. Content that scrolls sideways by design, such as vertical text, gets 256 pixels in height instead. What follows is from [W3C's explanation](https://www.w3.org/WAI/WCAG22/Understanding/reflow):

- **Exception**: content that needs two directions for its use or meaning. W3C names maps, diagrams, video, games, presentations, data tables, and interfaces where a toolbar has to stay in view.
- **The exception is only for that part.** A heading, search field or pagination that belongs to a table has to fit. So does the text in a single cell.
- **A page may scroll sideways because of a table or video**, as long as all other content fits. W3C passes that and recommends a scroll box of its own.
- **Content may move or go behind a button.** It may not disappear ([F102](https://www.w3.org/WAI/WCAG22/Techniques/failures/F102)). W3C's example is a form whose labels disappear and leave only a placeholder.
- **Cut-off text** is fine when people can open the full text in some way.
- **Panels that scroll sideways**, such as a carousel, pass when each panel fits in 320 pixels.
- **Code** isn't on the list of exceptions. W3C does say the criterion doesn't apply where the meaning of preformatted text would be lost. Treat a scroll box around code as fine.

Also in play: **2.1.1 Keyboard (A)** for a scroll box, **2.4.11 Focus Not Obscured (AA)** for sticky parts, and **1.4.4 Resize Text (AA)** when zoom is blocked.

## Findings

| Check | Severity | What it means, and how to judge it |
| --- | --- | --- |
| `page-scrolls` | Failure, 1.4.10 | Text or a control sticks out of the window. The detail names the outermost element, the one that causes it, and a CSS change that makes it fit. Should fix when it only happens below 400%: 1.4.10 is about 320 pixels |
| `cut-off-by-window` | Failure, 1.4.10 | It sticks out too, but the page has `overflow-x: hidden` or `clip`, so nobody can scroll to it. Worse than a scrollbar |
| `cut-off` | Failure, 1.4.10; Lead when it's the same at 100% | A box with hidden overflow cuts off text. Look at the screenshot: a slide of a carousel or a closed panel can be a false alarm |
| `text-scrolls` | Failure, 1.4.10 | Lines of ordinary text, or of one table cell, are wider than their scroll box |
| `scroll-box-keyboard` | Failure, 2.1.1; Lead with a control inside | Arrow keys don't scroll the box. With links or buttons inside, press Tab through it: if that brings everything into view, dismiss it |
| `page-scrolls-two-way` | Should fix | Only a table, code, image, video or iframe sticks out. Passes 1.4.10 if the content needs two directions. An image that could just shrink doesn't: that's a Failure |
| `page-scrolls-empty` | Should fix | The page scrolls to an empty strip. People go looking for something that isn't there |
| `truncated` | Should fix; Lead when it's the same at 100% | Text ends in "…" and didn't at 100%. Can people open the full text? Then dismiss it. If not, and it's needed: Failure, 1.4.10 |
| `narrow-field` | Should fix when the field has a known kind of value, otherwise Lead | The value doesn't fit in the field, while it did at 100%. WCAG doesn't name this. People can't check what they typed. A quantity or a postcode can be fine |
| `caption-scrolls` | Should fix | You have to scroll the table to read its caption. The caption has no reason to need two directions |
| `sticky-height` | Should fix | More than a third of a window 256 pixels high stays covered while you scroll: by sticky parts of the page, or by the fixed title and buttons of an open panel. Our limit, WCAG has none. A Failure of 2.4.11 when something with the focus is completely behind it |
| `no-space` | Should fix | A margin looks like a space, but the browser sees one long word and can't break the line. It may also end up in the accessible name as one word |
| `broken-words` | Should fix | Ordinary words go on on the next line without a hyphen ("beschrijvinge" and then "n"). WCAG doesn't name this. Usually the column is too narrow because of what's next to it: give the text that room. Is the word wider than the whole window? Then breaking beats sticking out, and a soft hyphen (`&shy;`) shows where. Dismiss names of files and code |
| `missing` | Lead | In view at 100%, not at 400%, and not behind a button the script pressed. Listed at the end of the output per part of the page, in full in `missing.txt`. See below |
| `not-in-tab-order` | Lead | A button or link that's only in view in a smaller window, and Tab can't reach it. Is there another way to do the same with the keyboard? If not: Failure, 2.1.1. Inside `aria-hidden="true"`, a screen reader misses it too |
| `state-gone` | Lead | What the actions opened closes or disappears when the window gets smaller, so that state wasn't tested there: open it with `narrowActions`. For the user it's a barrier when they lose what they were reading or typing: Should fix |
| `not-tested` | Lead | A button went to another page or gave an error, and the ones after it weren't pressed. Add it to `skip` and run again |
| `placeholder-cut` | Lead | Only matters when the placeholder holds a hint that isn't anywhere else. That's a problem of its own |
| `scroll-box` | Lead | Something without a table, code or media scrolls sideways. A carousel whose panels fit passes. A row of tabs or filters: would wrapping work? |

Findings from `find-reflow.mjs` have no severity. They say where to look.

## What only you can judge

**Is `missing` really missing?** Look for the text at 400% in the screenshot and in the code.

- Shortened, with the full text still there for a screen reader ("Pluperf." for "Pluperfect"): fine if the short form is clear. Dismiss it.
- Decoration, or a second copy of something that's still in view: dismiss it.
- Navigation that's in the menu: the script doesn't press a "Menu" button without `aria-expanded`. Give it a state, and check that every item is in it.
- A breadcrumb: dismiss it when every link in it has another route on the page. If not, people lose the way up: Should fix.
- Behind another button without `aria-expanded` or `aria-haspopup`: press it in the plan. It reaches the content, so 1.4.10 passes, but the button doesn't tell a screen reader what it does: mention it.
- A label that's gone, with only a placeholder left: Failure, F102.
- Information or a function that's nowhere else: Failure, 1.4.10.

**Does it need two directions?** Would it lose its meaning if everything were below each other? A data table, a map, a chart: yes. A table used for layout, a row of cards, a toolbar that could wrap: no.

**Does the order still make sense?** At 400% parts move below each other. Tab follows the code, not the screen. After `order`, `row-reverse` or `grid-area`, press Tab and see if the focus jumps back up (1.3.2, 2.4.3).

**Is it usable?** Columns of one word, text on top of other text, a button that's half behind another: the script doesn't see these. The screenshots show them.
