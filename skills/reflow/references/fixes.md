# Fixes

Try them in this order: **let it shrink, let it wrap, give it another layout, and only then let it scroll.** The first two work at every width, without a breakpoint to choose.

## Per cause

| Cause | CSS | Tailwind |
| --- | --- | --- |
| A fixed `width` | `max-width: 37rem; width: 100%` | `w-full max-w-xl` |
| A flex item that doesn't shrink | `min-width: 0` | `min-w-0` |
| `flex: none`, `flex: 0 0 auto` or `flex-shrink: 0` on text | `flex: 0 1 auto; min-width: 0`. Keep it on icons | `shrink min-w-0` instead of `shrink-0` or `flex-none` |
| A grid column of `1fr` that doesn't shrink | `minmax(0, 1fr)` | `grid-cols-[16rem_minmax(0,1fr)]`; `grid-cols-2` already does it |
| `minmax(20rem, 1fr)` | `minmax(min(100%, 20rem), 1fr)` | `grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))]` |
| A `fieldset` that doesn't shrink | `min-width: 0` | `min-w-0` |
| A row that never wraps | `flex-wrap: wrap`, and on the item `flex: 1 1 14rem; min-width: 0` | `flex-wrap`, and `min-w-0 grow basis-56` |
| A long word or URL | `overflow-wrap: break-word`; in a flex item or grid column also `min-width: 0` | `wrap-break-word min-w-0` (v4.1 and later) |
| Words that break in the middle | Less padding and gap, a smaller icon, or the icon above the text. For a word wider than the window: `&shy;`, or `hyphens: auto` next to `overflow-wrap` | `max-sm:gap-2 max-sm:px-4` |
| `white-space: nowrap` on a sentence | Remove it | Remove `whitespace-nowrap` |
| An image, video or iframe | `max-width: 100%; height: auto` (an iframe keeps its height) | `max-w-full h-auto` |
| `100vw` | `100%` | `w-full` |
| A margin instead of a space | A real space in the HTML. In JSX, `{" "}` between two lines | The same |
| A table wider than the page | A scroll box around it, see below | `overflow-x-auto` |

**Why `flex: 1` breaks wrapping**: it asks for 0 pixels. If the item may also shrink to 0, it always fits, so the row never wraps and the field gets narrower and narrower. Give it the width at which it's still usable.

**Why a scroll box doesn't scroll**: the column around it grows along with the table. The fix goes on the column (`minmax(0, 1fr)` or `min-width: 0`), not on the scroll box. Check every ancestor that's a grid, a flex item or a `fieldset`.

## Another layout

When a row that wraps isn't enough:

- **A component that appears at different widths**, such as in a page and in a sidebar: a container query. Put `container-type: inline-size` on an element around the one that changes, because `@container` doesn't apply to the container itself. In Tailwind: `@container` on the parent, `@max-sm:flex-col` on the child.
- **The whole page, or a component that's always about as wide as the window**: a media query.
- **Write the limit in `rem`** and take it from the content: how wide are the field and the button together? Then it follows the font size people set in their browser.
- **Start with one column**, and add columns from a certain width. What you forget then still fits.

## A table in a scroll box

```html
<div class="scroll-box" role="region" aria-labelledby="prices" tabindex="0">
  <table>
    <caption id="prices"><div>Prices for 2027</div></caption>
    …
```

```css
.scroll-box {
  overflow-x: auto;
  container-type: inline-size;
}

/* As wide as the box, not the table, and it stays put while the table scrolls */
.scroll-box caption > div {
  position: sticky;
  left: 0;
  width: fit-content;
  max-width: 100cqi;
}
```

`tabindex="0"` puts the box in the Tab order in every browser. Chromium also does this by itself when nothing inside can get the focus. With `tabindex`, the box needs a role and a name, so a screen reader can say what it is. If the project relies on the browser, mention it as a preference, and put Safari on the list of checks by hand.

Keep headings, search fields and pagination outside the box.

## Sticky parts

Let them scroll along when the window is low:

```css
@media (min-height: 30rem) {
  .site-header { position: sticky; top: 0; }
}
```

## Fixes that only move the problem

- `overflow-x: hidden` on `html`, `body` or a wrapper: the scrollbar goes, and so does the text. It also breaks `position: sticky` inside the wrapper.
- `min-width: 0` on a field without wrapping: nothing sticks out, and nobody can read what they typed.
- `display: none` on a small screen: put it behind a button, or below the rest.
- `text-overflow: ellipsis`: cuts off the part people zoomed in to read.
- `word-break: break-all`: breaks every word anywhere, also the short ones.
- `user-scalable=no` or `maximum-scale=1`: stops people from zooming in on a phone.
