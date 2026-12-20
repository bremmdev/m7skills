# Fixing link names

Two kinds of fix: **code** (a missing space, an id, a label that doesn't start with the visible text, a link that should be a button) and **wording** (a vague or wrong name). Code fixes are proposed with the change and applied when the user asks. Wording is always a proposal: whether a name is the right one is for the writer, the designer or the content owner to decide. Propose names in the page's language, whatever language the report is in.

## The order

For a link whose name has to say more, use the first option that can work:

1. **A specific visible text.** "Polisvoorwaarden aanvullende verzekering" instead of "Lees meer". Everyone sees and hears the same, and there's no second text to maintain. The important word first.
2. **The heading as the link.** In a card or teaser: link the heading and drop "Lees meer". Underline it so it still looks like a link. For a card that's clickable as a whole, see Clickable cards.
3. **`aria-labelledby` to visible text.** When the design keeps "Lees meer" next to a heading or other text that tells the links apart: the link first, then that text. It reuses text that's already there, so it changes with it. Needs unique ids per item.

   ```html
   <h3 id="card-12-title">Polisvoorwaarden aanvullende verzekering</h3>
   <a href="/voorwaarden/aanvullend" id="card-12-link" aria-labelledby="card-12-link card-12-title">Lees meer</a>
   ```

4. **Visually hidden text in the link.** When there's no such text: real text in the page, no ARIA. Whitespace between the visible and the hidden text.

   ```html
   <a href="/voorwaarden">Lees meer<span class="sr-only"> over de polisvoorwaarden</span></a>
   ```

5. **`aria-label`.** When only an attribute can be added. The visible text at the start, and built from the same data as the visible text, or it's a second text that drifts.

   ```html
   <a href="/voorwaarden" aria-label="Lees meer over de polisvoorwaarden">Lees meer</a>
   ```

Context in the paragraph ("Lees meer" at the end of a paragraph that describes the destination) passes 2.4.4 but not 2.4.9: only when nothing else is possible, and the report says the links list still shows "Lees meer".

## Per check

| Check | Fix |
| --- | --- |
| `no-name` | Image link: `alt` that says the destination. Icon link: `aria-label`, or visually hidden text. `aria-labelledby` to empty elements: point it to text |
| `label-not-in-name`, `visible-not-first` | Start the name with the visible text: "Lees meer over de polisvoorwaarden", or `aria-labelledby` with the link's own id first |
| `alt-describes-image` | `alt` that names the destination: `alt="CZ, home"`, not `alt="Logo CZ"` |
| `missing-space` | A space at the start of the hidden text, or whitespace before the hidden element |
| `same-name-different-destination` | One of the options above per link, from the data that tells them apart (the title, a date, an address) |
| `file-not-said` | The type, and the size when it's large: "Jaarverslag 2026 (pdf, 4 MB)" |
| `new-window-not-said` | Don't open a new window; or add "(opent in nieuw venster)" / "(opens in a new tab)" to the name, as visible text or hidden text inside the link |
| `describedby-context`, `said-only-in-description` | Move the text into the name |
| `labelledby-missing-id`, `labelledby-duplicate-id` | Generate ids per item (`useId()` in React, an id from the record) in the component that renders both |
| `link-as-button`, `anchor-without-href`, `button-navigates` | Goes somewhere: `<a href>` (with the router's link component). Does something: `<button type="button">`. Then its name follows Button text |
| `symbols` | Wrap the decoration in `<span aria-hidden="true">`, or draw it as an image or mask in CSS (a `background-image` or `mask-image`, never `content` text) |
| `long-name` | Link only the heading; make the rest of the card clickable with a pseudo-element on the link if needed |
| `foreign-language` | Translate it, or `lang` on the link |

## Where to fix

- **In the shared component**, not per page: the card, the teaser, the `Link` wrapper. The static inventory's "Files with the most links" points there.
- **In the source of the text**: the translation file (every language), the CMS template or field. A CMS text can't be fixed in code: the report proposes the text and says where it's edited.
- **Write it the project's way**: its components, its visually-hidden class or component, its id helper, its test style.
- **Tests that query a link by its name** (`getByRole("link", { name: "Lees meer" })`) change with the name.
