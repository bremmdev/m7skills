# How a link gets its name

What assistive technology gets from a link is its accessible name, not the text around it. Read this before judging any name.

## The order

The browser takes the first of these that gives text, and stops ([AccName 1.2](https://www.w3.org/TR/accname-1.2/), [HTML-AAM](https://www.w3.org/TR/html-aam-1.0/)):

1. **`aria-labelledby`**: the text of the elements it points to, in the order of the ids, joined with spaces. Hidden elements count when they're pointed to directly. The link can point to itself: `aria-labelledby="link-1 title-1"` gives "Lees meer Polisvoorwaarden".
2. **`aria-label`**: replaces everything inside the link.
3. **The content**: text, the `alt` of images, the `title` of an `svg`, the `aria-label` of elements inside, CSS `::before` and `::after` content (icon fonts end up here). Elements hidden from everyone (`display: none`, `visibility: hidden`, `hidden`, `aria-hidden="true"`) don't count. Visually hidden text (`sr-only`) does.
4. **`title`**: the last fallback. Not every screen reader user hears it as the name, and touch and keyboard users never see it.

`aria-describedby` is not part of the name. Screen readers read the description on focus, but the links list shows only the name.

## Spaces

Chromium joins the text of pure `display: inline` elements without a space, and puts a space around every other element: blocks, `inline-block`, `inline-flex`, flex and grid items, `position: absolute` elements, `br`, images and `svg`. Tested in Chromium 153.0.8010.12 on 2026-12-20 (the "Spaces" links in `tests/links.html`):

| Markup | Chromium's name |
| --- | --- |
| `<span>Brillen</span><span>lenzen</span>` | "Brillenlenzen" |
| `Zorg<span style="display:inline-block">kosten</span>` | "Zorg kosten" |
| `Lees verder<span class="sr-only">over de vergoedingen</span>` (sr-only is `position: absolute`) | "Lees verder over de vergoedingen" |
| `Bekijk<span style="clip-path: inset(50%)">de vergoedingen</span>` (inline) | "Bekijkde vergoedingen" |
| `Eerste regel<br>tweede regel` | "Eerste regel tweede regel" |

Firefox and Safari don't expose their computed name to page scripts or to Playwright, so the scan can't check them. Whether they add a space before an absolutely positioned `sr-only` span is unverified: the fix (a space inside the hidden text, or whitespace before it) is safe in every browser, so propose it anyway.

## Visible text

Voice control users say what they see ("klik Lees meer"). The visible text is the link's text without what's visually hidden, spaced the same way as the name. [2.5.3 Label in Name](https://www.w3.org/WAI/WCAG22/Understanding/label-in-name.html) requires the name to contain it, and the W3C explanation recommends putting it first.

Icon links have no visible text; 2.5.3 doesn't apply to them, and the name has to come from `alt`, `aria-label` or an `svg` `title`.

## Where links show up without their context

- **Links lists**: NVDA's Elements List (NVDA+F7), JAWS's links list (Insert+F7), VoiceOver's rotor (VO+U). One line per link, the name only.
- **Tab and quick keys**: K (NVDA, JAWS) jumps from link to link; the name is read, the paragraph isn't.
- **Voice control**: Windows Voice access and Voice Control on macOS and iOS put numbers on every item with the spoken name. Ten "Lees meer" links means ten numbers to choose from.
- **Magnification**: at high zoom, the heading that explains a "Lees meer" is often off screen.

## Modal dialogs and inert content

An open modal dialog (`dialog.showModal()`, a cookie banner usually) makes everything outside it inert: Chromium gives those links no name, and screen readers can't reach them. That's correct for that state, but not the state to judge link text in. `links.js` skips links outside an open modal dialog and inside `[inert]`, and warns. Close the dialog with an action in the plan (decline or accept the cookies) and scan again.

## Sources

- W3C, [Accessible Name and Description Computation 1.2](https://www.w3.org/TR/accname-1.2/) (Working Draft, 2026-12-16): the order, and name from content.
- W3C, [HTML Accessibility API Mappings 1.0](https://www.w3.org/TR/html-aam-1.0/) (Working Draft, 2026-12-16): the `a` element, with `title` last.
- W3C, [Understanding 2.4.4 Link Purpose (In Context)](https://www.w3.org/WAI/WCAG22/Understanding/link-purpose-in-context.html), [2.4.9 Link Purpose (Link Only)](https://www.w3.org/WAI/WCAG22/Understanding/link-purpose-link-only.html) and [2.5.3 Label in Name](https://www.w3.org/WAI/WCAG22/Understanding/label-in-name.html) (updated 2026-10-04).
- NV Access, [NVDA 2026.3.2 User Guide](https://download.nvaccess.org/documentation/userGuide.html): the Elements List (read 2026-12-19).
- Microsoft, [Use voice to interact with items on the screen](https://support.microsoft.com/en-us/accessibility/windows/voice-access/use-voice-to-interact-with-items-on-the-screen): Voice access numbers items with the same name (read 2026-12-19).
- Own test: `tests/links.html` with `tests/check.mjs`, Chromium 153.0.8010.12 (Playwright 1.63.0), 2026-12-20: the spacing table above.
