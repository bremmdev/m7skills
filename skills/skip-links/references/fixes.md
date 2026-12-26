# Fixes

## What works

```html
<body>
  <!-- a cookie banner, if there is one -->
  <a class="skip-link" href="#content">Skip to content</a>
  <header>…</header>
  <main>
    <h1 id="content" tabindex="-1">Page title</h1>
```

```css
.skip-link {
  position: absolute;
  inset-block-start: 1rem;
  inset-inline-start: 1rem;
  z-index: 10; /* above a sticky header */
  padding: 0.5rem 1rem;
  background: white;
  color: black;
}

/* Hidden, but Tab still reaches it */
.skip-link:not(:focus) {
  width: 1px;
  height: 1px;
  padding: 0;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

/* Room for the focus indicator. With a sticky header: its height plus some room */
#content {
  scroll-margin-top: 1rem;
}
```

Use the project's own colors, focus style and visually hidden class if it has one that shows on focus. No JavaScript: the browser moves the starting point for Tab when it follows the link.

Before a long block, a plain visible link is enough:

```html
<a href="#results">Go to search results</a>
<form><!-- filters --></form>
<h2 id="results" tabindex="-1">3 results</h2>
```

## Per check

| Check | Fix |
| --- | --- |
| `no-skip-link` | Add it to the shared layout, and the target to every template |
| `hidden-on-focus` | Add the `:focus` rule, or undo what it leaves hidden (`clip`, `clip-path`, size, `left: -9999px`) |
| `not-reachable` | Replace `display: none` or `visibility: hidden` with the CSS above. Remove `tabindex="-1"` or `inert` from the link itself |
| `covered` | A higher `z-index`, in the right stacking context |
| `target-missing`, `duplicate-id` | One element per page with the id. Add a test (below) |
| `focus-not-moved` | Remove the click handler and let the browser follow the link. For smooth scrolling: `scroll-behavior: smooth` in CSS, inside `@media (prefers-reduced-motion: no-preference)` |
| `not-first` | Move the link: right after `<body>`, or right after the cookie banner |
| `in-nav` | Take the `nav` away from around the link |
| `target-covered`, `next-covered`, `indicator-cut-off` | `scroll-margin-top` on the target, or `scroll-padding-top` on `html` for every jump on the page |
| `target-no-indicator` | Give the target the site's focus style. Look for `outline: none` on `main` or `[tabindex="-1"]` |
| `target-without-focus` | `tabindex="-1"` on a small target, a heading |
| `only-focus-visible` | `:focus` instead of `:focus-visible`, on the skip link only. Leave the focus style of the rest of the site alone |
| `vague-text` | Name the destination, in every language |
| `many-skip-links` | Keep the one to the content. Shorten, move or collapse blocks instead |

## In frameworks

- **A client-side router** may handle links to `#…` itself, or turn them into a route (hash routing). Use a plain `<a>`, not the router's link component, and test it.
- **After a navigation without a page load**, Tab goes on from where it was, so the skip link isn't the first stop. That's a question of focus after navigation, outside this skill: mention it.
- **The target is per template**, so it's easy to forget one. Prefer a shared page title component.

## A test that keeps it working

If the project has browser tests, propose one for each template. It fails when the target disappears:

```ts
await page.goto(url);
await page.keyboard.press("Tab");
const skipLink = page.getByRole("link", { name: "Skip to content" });
await expect(skipLink).toBeFocused();
await expect(skipLink).toBeInViewport();
await page.keyboard.press("Enter");
await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
```

`toBeInViewport()` doesn't see `clip-path`, so it can't replace a look at the screenshot.
