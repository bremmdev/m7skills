# The checks

Every check, what it means, how it's found, and how to judge it. The ids are the ones `links.js` and `scan-links.mjs` report; `checks` in `links.js` holds the severity and criterion of each.

## Severity

| Severity | Means |
| --- | --- |
| **Failure** | Fails WCAG at level A or AA. Always with the criterion, and the failure technique where there is one |
| **Should fix** | The name alone isn't enough. That's the bar of 2.4.9 Link Purpose (Link Only), level AAA: stricter than AA on purpose, because links lists, Tab and voice control show the name without its context. Say so in the report; never call it a WCAG failure |
| **Advice** | Worth doing; nobody fails on it |

A vague name is **Should fix** by default and becomes a **Failure of 2.4.4** when its programmatic context doesn't explain it either: the sentence, paragraph, list item or table cell it's in, or the header cell of that table cell. A heading above the link doesn't count as context for 2.4.4 (it's only in advisory technique H80). Context that isn't related to the link is F63.

## Found by the scan

| Check | Severity | What | Judge |
| --- | --- | --- | --- |
| `no-name` | Failure (2.4.4, 4.1.2; F89 for an image without alt) | The name is empty | Always real. An image that is the link's only content gets an `alt` that says where the link goes |
| `label-not-in-name` | Failure (2.5.3, F96) | The visible text isn't in the name (an `aria-label` or `aria-labelledby` that replaces it) | Real unless the visible text is an image of text or a symbol. Fix by starting the name with the visible text |
| `foreign-language` | Failure (3.1.2) | A name from the word lists in another language than the page or element, without `lang` | Check the 3.1.2 exceptions: proper names, technical terms, and words that are part of the page's language ("Download" in Dutch). Fix by translating, or `lang` on the link |
| `not-focusable` | Failure (2.1.1) | `role="link"` on an element Tab never reaches | Real. Use `<a href>` |
| `vague` | Should fix (2.4.9, F84); Failure of 2.4.4 without context | The whole name is on the vague list | Read the context: Failure or Should fix, see above |
| `same-name-different-destination` | Should fix (2.4.9); Failure of 2.4.4 when the context doesn't tell them apart | One name, several destinations on the same page | Real unless the destinations are the same page in two URLs (a redirect, a tracking parameter): then dismiss with that reason. Two records of the same place in the data (two ids, one address) are a content issue: name it |
| `alt-describes-image` | Should fix (2.4.9; 1.1.1 asks for the image's function) | An image link whose name starts or ends with "Logo", "Afbeelding", "Foto", "Image", "Icon" and so on | Real: "Logo CZ" says what the picture is, not where it goes. "CZ, home" or the destination page's name. Other descriptions of the picture ("Blauw schild met witte letters") only the agent catches |
| `url-as-name` | Should fix (2.4.9) | The name is a URL or a domain | Dismiss when the URL itself is the point (a page about domain names, a printed reference) |
| `missing-space` | Should fix | Visible and hidden text merge into one word in Chromium's name ("Bekijkde") | Real. A space inside the hidden text, or whitespace before it |
| `name-from-title` | Should fix (2.4.9) | The name comes only from `title` | Real. Put text in the link (visually hidden if it must be) or `aria-label` |
| `filler-words` | Should fix | The name starts with "Klik hier om", "Ga naar", "Link naar" and so on. Not checked on links to the same page ("Ga naar inhoud") | Dismiss for a link that is about clicking (a tutorial) |
| `file-not-said` | Should fix | A `download` attribute, a file extension, or a non-HTML `Content-Type` from the destination check, and the name doesn't say file, type or size | Real. Add the type, and the size when it's large: "Polisvoorwaarden (pdf, 2 MB)" |
| `new-window-not-said` | Should fix (3.2.5 AAA, advisory G201) | `target="_blank"` (or another target), and the name doesn't say "nieuw venster", "new tab" and so on. An icon counts when its accessible name says it; "Externe link" says where, not that a window opens | First ask whether it needs a new window at all; if so, say it in the name |
| `describedby-context` | Should fix (2.4.9) | A vague name with the context in `aria-describedby` | Real: the links list shows only the name. Move the context into the name |
| `hidden-text-not-in-name` | Should fix (2.4.9) | A vague name with text inside the link that's hidden with `display`, `visibility` or `hidden` at this viewport | Often a responsive variant: the name is vague at this size. Use visually hidden text instead, or scan the other viewport |
| `labelledby-missing-id` | Should fix (4.1.2 when the name ends up wrong) | `aria-labelledby` points to an id that doesn't exist | Real. Usually ids generated in one component and referenced in another |
| `labelledby-duplicate-id` | Should fix | `aria-labelledby` points to an id that occurs more than once: the browser takes the first, so every card gets the first card's title | Real. Generate unique ids per item |
| `link-as-button` | Should fix (4.1.2; see Button or link) | `href="#"`, `javascript:`, or `role="button"` on a link | Real when it runs script: make it a `<button>`. A link to the top of the page ("Naar boven", `href="#"`) is a link: dismiss |
| `anchor-without-href` | Should fix (2.1.1 when it's clickable) | `<a>` without `href` that looks clickable | Check whether it has a click handler. Then: `<a href>` if it goes somewhere, `<button>` if it acts |
| `visible-not-first` | Advice (2.5.3) | The visible text is in the name, but not at the start | Real, small. Move the visible text to the start |
| `missing-space-other-browsers` | Advice | No whitespace between visible and hidden text, but Chromium adds a space (the hidden element is a block) | Firefox and Safari are unverified (`names.md`). Propose the space; it's safe everywhere |
| `symbols` | Advice | "»", "→", a pipe, or an icon-font character in the name | Real when it's decoration: `aria-hidden` on it, or draw it with CSS |
| `long-name` | Advice | Over 100 characters: a whole card or paragraph became the link | Link the heading instead (see Clickable cards) |
| `adjacent-same-destination` | Advice (H2) | An image link and a text link next to each other, to the same place | Real: one link around both, with `alt=""` on the image |
| `same-destination-different-names` | Advice | One destination, several names on one page | Often fine ("Logo CZ" and "Home"). Name it only when it confuses: two names that suggest two different places |
| `said-only-in-description` | Advice | A file or new window said only in `aria-describedby` | Move it into the name |

## Found by the static inventory

| Lead | Means |
| --- | --- |
| Vague link text in source and translation files | Where a vague name comes from: fix it there, in every language |
| Links named with `aria-label` / `aria-labelledby` | Check 2.5.3 against the rendered names; ids generated per item |
| Visually hidden text | Spaces; and whether visible text would be better |
| New windows, files | Where the `target` and file links are made |
| Links that act as buttons; click handlers that navigate (`button-navigates`, Should fix) | A `<button>` or `<div>` whose click handler changes the URL (`router.push`, `navigate(`, `location.href =`) is a link to the user: it belongs in the links list, can be opened in a new tab, and is announced as a link. See Button or link. The rendered scan can't see these |
| `title` on links | Never the only name |

## Judged by the agent

The word lists only catch the obvious names. Read every unique name in the links list of each page, and every destination.

- **Vague beyond the list**: "Overzicht", "Start hier", "Bekijk de vergoeding" when there are several, a name that only makes sense under its heading. Report as `vague` with the reason.
- **Name and destination don't match** (`name-destination-mismatch`, Should fix; 2.4.4 when the purpose is wrong, not just vague): compare each name with the destination's title and `h1` from the destination check. "Download de app" that goes to a page about the app, a name for a page that redirects to a login.
- **Context for 2.4.4**: for each vague name, read its sentence, paragraph, list item or table cell, and decide Failure or Should fix.
- **The page's language**: names in the language of the page; 3.1.2's exceptions.
- **Repeated links**: judge them once, in the group.
- **Dismiss with a reason**: every scan finding is either kept or dismissed in the report, with the reason. Nothing is left unexplained.

## The word lists

`LINK_TEXT_WORDS` in `scripts/links.js`: vague names, filler words, words that say "file" and "new window", file extensions, and symbols, in Dutch and English. A vague name matches when the whole normalized name (lowercase, punctuation and symbols removed) is on the list. To add a language, add a key with the same shape to `vague` and `filler`, and the words to `file` and `newWindow`; `find-links.mjs` and `scan-links.mjs` read the same lists. Run `tests/check.mjs` afterwards.
