// The in-page part of check-reflow.mjs. Runs in any browser tool: evaluate this file, then call REFLOW.look().
// It looks at every line of text, every control and every image, and works out what happens to it at the current
// window size: in view, cut off, inside a box that scrolls sideways, or sticking out of the page.
globalThis.REFLOW = (() => {
  const CONTROLS = 'a[href],button,input:not([type="hidden"]),select,textarea,summary,[role="button"],[role="link"]';
  const MEDIA = "img,video,iframe,canvas,embed,object,svg";
  // Content that W3C lets scroll in two directions, or that the team has to judge (code)
  const TWO_WAY = 'table,[role="grid"],[role="treegrid"],pre,svg,canvas,video,iframe,math';
  const SAMPLES = { email: "sanne.vries@example.com", url: "https://www.example.com/", tel: "+31 6 12345678" };
  const clean = (s) => (s ?? "").replace(/\s+/g, " ").trim();
  const css = (el) => getComputedStyle(el);
  const root = () => document.documentElement;
  const parentOf = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host ?? null;
  const shown = (el) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  const clips = (value) => value === "hidden" || value === "clip";
  const scrolls = (value) => value === "auto" || value === "scroll";

  function* elements(from = document.body) {
    yield from;
    for (const child of (from.shadowRoot ?? from).children) if (!/^(SCRIPT|STYLE|TEMPLATE|NOSCRIPT)$/.test(child.tagName)) yield* elements(child);
    if (from.shadowRoot) for (const child of from.children) yield* elements(child);
  }
  function selector(el) {
    const parts = [];
    for (let n = el; n && n !== document.body && parts.length < 4; n = parentOf(n)) {
      if (n.id && !/[:«»]|\d{3}/.test(n.id)) { parts.unshift(`#${CSS.escape(n.id)}`); break; }
      const name = [...n.classList].find((c) => /^[a-z][\w-]*$/i.test(c));
      const same = [...(n.parentElement?.children ?? [])].filter((s) => s.tagName === n.tagName);
      parts.unshift(n.tagName.toLowerCase() + (name ? `.${name}` : "") + (same.length > 1 ? `:nth-of-type(${same.indexOf(n) + 1})` : ""));
    }
    return parts.join(" > ") || el.tagName.toLowerCase();
  }
  const nameOf = (el) => clean(el.getAttribute("aria-label") || el.innerText || el.getAttribute("alt") || el.labels?.[0]?.textContent || el.getAttribute("title") || el.getAttribute("placeholder"));
  // The overflow of html, or of body when html has none, applies to the window
  function windowClips() {
    const html = css(root()).overflowX;
    return clips(html === "visible" ? css(document.body).overflowX : html);
  }
  const visuallyHidden = (s, el) => /inset\((5\d|[6-9]\d|100)%/.test(s.clipPath) || /^rect\((0|1)px, ?(0|1)px/.test(s.clip) || (clips(s.overflowX) && (el.clientWidth <= 2 || el.clientHeight <= 2) && s.display !== "inline");

  // What happens to this rectangle on its way from the element to the window?
  // `self`: the rectangle is the element's own, so its own overflow says nothing about it
  function fate(rect, el, self = false) {
    let { left, right, top, bottom } = rect;
    let box = null, skipping = false, taken = false;
    const width = root().clientWidth;
    for (let n = el; n && n !== root(); n = parentOf(n)) {
      const s = css(n);
      if (visuallyHidden(s, n)) return { kind: "hidden" };
      if (skipping && s.position === "static" && s.transform === "none") continue;
      skipping = false;
      if (!(self && n === el) && n !== document.body && s.display !== "inline" && (s.overflowX !== "visible" || s.overflowY !== "visible")) {
        const b = n.getBoundingClientRect();
        const l = b.left + n.clientLeft, r = l + n.clientWidth, t = b.top + n.clientTop, e = t + n.clientHeight;
        const outX = Math.max(right - r, l - left), outY = Math.max(bottom - e, t - top);
        if (scrolls(s.overflowX)) {
          if (outX > 1) box ??= n;
          left = Math.min(Math.max(left, l), r); right = Math.max(Math.min(right, r), l);
        } else if (clips(s.overflowX) && outX > 2) return { kind: right <= l + 1 || left >= r - 1 ? "gone" : "cut", by: n, out: Math.round(outX), axis: "x" };
        if (scrolls(s.overflowY)) { top = Math.min(Math.max(top, t), e); bottom = Math.max(Math.min(bottom, e), t); }
        else if (clips(s.overflowY) && outY > (bottom - top) / 2) return { kind: bottom <= t + 1 || top >= e - 1 ? "gone" : "cut", by: n, out: Math.round(outY), axis: "y" };
      }
      if (s.position === "fixed") {
        if (right <= 1 || left >= width - 1) return { kind: "hidden" };
        return right > width + 2 || left < -2 ? { kind: "cut", by: null, out: Math.round(Math.max(right - width, -left)), axis: "x" } : { kind: "in", box };
      }
      if (s.position === "absolute") skipping = taken = true;
    }
    if (right <= 1) return { kind: "hidden" };
    if (right > width + 1 || left < -1) {
      // A menu that waits next to the window, not content that was pushed out
      if (taken && left >= width - 1) return { kind: "hidden" };
      return { kind: "out", out: Math.round(Math.max(right - width, -left)), box };
    }
    return { kind: "in", box };
  }

  function linesOf(node) {
    const range = document.createRange();
    range.selectNodeContents(node);
    const lines = [];
    for (const r of range.getClientRects()) {
      if (r.width < 1 || r.height < 1) continue;
      const line = lines.find((l) => Math.abs(l.top - r.top) < 3);
      if (line) { line.left = Math.min(line.left, r.left); line.right = Math.max(line.right, r.right); line.bottom = Math.max(line.bottom, r.bottom); }
      else lines.push({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
    }
    return lines;
  }

  function items() {
    const list = [];
    for (const el of elements()) {
      if (!shown(el)) continue;
      if (!el.closest("svg,select,textarea,option")) for (const node of el.childNodes) {
        if (node.nodeType !== 3 || !/[\p{L}\p{N}]/u.test(node.data)) continue;
        const lines = linesOf(node).map((rect) => ({ rect, ...fate(rect, el) }));
        if (!lines.length) continue;
        const seen = lines.filter((l) => l.kind === "in" || l.kind === "out" || l.kind === "cut");
        const gone = lines.filter((l) => l.kind === "gone");
        const worst = lines.find((l) => l.kind === "cut") ?? (seen.length && gone[0] ? { ...gone[0], kind: "cut" } : null) ?? lines.find((l) => l.kind === "out") ?? lines.find((l) => l.box) ?? lines[0];
        list.push({ type: "text", el, node, text: clean(node.data), ...worst, lines });
      }
      if (el.matches(CONTROLS) || (el.matches(MEDIA) && !el.parentElement?.closest("svg"))) {
        const rect = el.getBoundingClientRect();
        if (rect.width < 2 || rect.height < 2) continue;
        list.push({ type: el.matches(CONTROLS) ? "control" : "media", el, text: nameOf(el).slice(0, 120), rect, lines: [], ...fate(rect, el, true) });
      }
    }
    return list;
  }

  // Elements that stick out of the page, from the outside in: the first that sticks out, and the deepest one that
  // sticks out just as far. Then try one CSS change at a time, to find which one makes it fit.
  const TRIES = [
    ["white-space", "normal", (s) => s.whiteSpace === "nowrap"],
    ["flex-shrink", "1", (s, el) => s.flexShrink === "0" && css(parentOf(el) ?? el).display.endsWith("flex")],
    ["flex-wrap", "wrap", (s) => s.display.endsWith("flex") && s.flexWrap === "nowrap" && s.flexDirection.startsWith("row")],
    ["min-width", "0", (s, el) => el.tagName === "FIELDSET" || /(flex|grid)$/.test(css(parentOf(el) ?? el).display)],
    ["grid-template-columns", "minmax(0, 1fr)", (s) => s.display.endsWith("grid")],
    ["max-width", "100%", () => true],
    ["min-width", "0", (s) => parseFloat(s.minWidth) > 0],
    ["overflow-wrap", "anywhere", () => true]
  ];
  // `places` from the inside out. `wrong` says whether the problem is still there.
  function tryFixes(places, wrong) {
    for (const [property, value, when] of TRIES) for (const n of places) {
      if (!when(css(n), n)) continue;
      const old = [n.style.getPropertyValue(property), n.style.getPropertyPriority(property)];
      n.style.setProperty(property, value, "important");
      const fits = !wrong();
      if (old[0]) n.style.setProperty(property, ...old); else n.style.removeProperty(property);
      if (fits) return `${property}: ${value} on ${selector(n)}`;
    }
    return null;
  }
  function cutHint(i) {
    if (!i.node || i.axis !== "x") return null;
    const places = [];
    for (let n = i.el; n && n !== i.by && n !== document.body && places.length < 12; n = parentOf(n)) places.push(n);
    return tryFixes(places, () => linesOf(i.node).some((rect) => /cut|gone|out/.test(fate(rect, i.el).kind)));
  }
  function culprits() {
    const width = root().clientWidth;
    const sticksOut = (el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.right > width + 1 && shown(el) && fate(r, el, true).kind === "out" ? r.right : 0;
    };
    const found = [];
    for (const el of elements()) {
      if (found.length >= 8) break;
      if (el === document.body || !sticksOut(el) || found.some((f) => f.outer.contains(el))) continue;
      const chain = [el];
      for (let n = el; ;) {
        const next = [...(n.shadowRoot ?? n).children].find((c) => sticksOut(c) >= sticksOut(n) - 1 && sticksOut(c));
        if (!next) break;
        chain.push((n = next));
      }
      found.push({ outer: el, inner: chain.at(-1), chain });
    }
    return found.map(({ outer, inner, chain }) => {
      const right = Math.round(outer.getBoundingClientRect().right);
      const path = [];
      for (let n = parentOf(outer); n && n !== document.body && path.length < 3; n = parentOf(n)) path.push(n);
      const hint = tryFixes([...chain].reverse().slice(0, 12).concat(path), () => chain.some(sticksOut));
      return { outer: selector(outer), inner: selector(inner), tag: inner.tagName.toLowerCase(), right, text: clean(inner.innerText ?? "").slice(0, 60), hint };
    });
  }

  // Not clientWidth: for an input, browsers already leave the padding out of it
  const roomIn = (el) => ["paddingLeft", "paddingRight", "borderLeftWidth", "borderRightWidth"].reduce((width, side) => width - parseFloat(css(el)[side]), el.getBoundingClientRect().width);

  function fields() {
    const pen = document.createElement("canvas").getContext("2d");
    const list = [];
    for (const el of elements()) {
      if (!el.matches('input:not([type]),input[type="text"],input[type="email"],input[type="url"],input[type="tel"],input[type="search"],input[type="password"],textarea,select') || !shown(el)) continue;
      const s = css(el), rect = el.getBoundingClientRect();
      if (rect.width < 4 || fate(rect, el, true).kind === "hidden") continue;
      const room = roomIn(el);
      pen.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
      const measure = (text) => Math.ceil(pen.measureText(text).width + (parseFloat(s.letterSpacing) || 0) * text.length);
      const known = SAMPLES[el.type] ?? SAMPLES[{ email: "email", tel: "tel", url: "url" }[el.autocomplete]];
      const value = el.tagName === "SELECT" ? clean(el.selectedOptions[0]?.text) : el.type === "password" ? "" : el.tagName === "TEXTAREA" ? "" : clean(el.value);
      // What's in the field now, and a longer value: a short word that fits doesn't make the field wide enough
      const longer = el.tagName === "SELECT" ? null : known ?? "a longer value";
      const options = [value && { sample: value, sure: true }, longer && { sample: el.maxLength > 0 ? longer.slice(0, el.maxLength) : longer, sure: Boolean(known) }].filter(Boolean).map((o) => ({ ...o, need: measure(o.sample) }));
      if (!options.length) continue;
      const { sample, sure, need } = options.find((o) => o.need > room) ?? options.at(-1);
      list.push({ selector: selector(el), name: nameOf(el) || el.name || el.type, room: Math.round(room), need, sample, sure, placeholder: el.placeholder && !el.value ? measure(el.placeholder) : 0 });
      el.dataset.reflowField = String(list.length - 1);
    }
    return list;
  }

  // Some fields grow when they get the focus
  async function roomWithFocus(n) {
    const el = document.querySelector(`[data-reflow-field="${n}"]`);
    if (!el) return 0;
    const before = document.activeElement;
    el.focus({ preventScroll: true });
    await new Promise((r) => setTimeout(r, 300));
    const room = Math.round(roomIn(el));
    el.blur();
    if (before && before !== document.body) before.focus({ preventScroll: true });
    return room;
  }

  function boxes(all) {
    const list = [];
    for (const el of elements()) {
      if (el === document.body || !scrolls(css(el).overflowX) || el.scrollWidth <= el.clientWidth + 1 || !shown(el) || el.clientWidth < 3 || el.matches("textarea,select,input")) continue;
      const inside = all.filter((i) => i.type === "text" && el.contains(i.el));
      const kinds = [...new Set([...el.querySelectorAll(TWO_WAY)].map((n) => n.tagName.toLowerCase()))];
      if (el.matches(TWO_WAY)) kinds.unshift(el.tagName.toLowerCase());
      if ([...el.querySelectorAll("img")].some((n) => n.getBoundingClientRect().width > el.clientWidth / 2)) kinds.push("img");
      const own = (i) => i.el.closest('pre,svg,math,[role="math"]');
      const wide = inside.filter((i) => !own(i) && !i.el.closest("caption") && i.lines.some((l) => l.rect.right - l.rect.left > el.clientWidth + 1));
      const edge = el.getBoundingClientRect().right;
      const caption = inside.find((i) => i.el.closest("caption") && i.lines.some((l) => l.rect.right > edge + 1));
      el.dataset.reflowBox = String(list.length);
      list.push({ selector: selector(el), width: el.clientWidth, content: el.scrollWidth, kinds, text: inside.length, wide: wide.slice(0, 5).map((i) => i.text.slice(0, 80)), caption: caption ? clean(caption.el.closest("caption").innerText).slice(0, 80) : null, tabindex: el.hasAttribute("tabindex"), y: scrolls(css(el).overflowY) && el.scrollHeight > el.clientHeight + 1 });
    }
    return list;
  }

  // Ordinary words that go on on the next line without a hyphen. Not URLs, file names and code: those may break
  // anywhere. Not with hyphens: auto either, because the page can't tell whether the browser put a hyphen there.
  function brokenWords(all) {
    const list = [];
    const range = document.createRange();
    for (const i of all) {
      if (i.type !== "text" || i.lines.length < 2 || i.el.closest("pre,code,kbd,samp") || css(i.el).hyphens === "auto") continue;
      for (const m of i.node.data.matchAll(/\S+/g)) {
        const word = m[0].replace(/^[("'“‘«]+|[)"'”’».,:;!?…]+$/gu, "");
        if (word.length < 5 || !/^[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{M}\u00AD'’]+$/u.test(word)) continue;
        const start = m.index + m[0].indexOf(word);
        let line = null;
        for (let n = 0; n < word.length; n++) {
          range.setStart(i.node, start + n);
          range.setEnd(i.node, start + n + 1);
          const r = [...range.getClientRects()].at(-1); // the first can be the hyphen before it
          if (!r || !r.width) continue;
          if (line && r.top > line.bottom - 3) {
            if (word[n - 1] !== "\u00AD") list.push({ text: word, at: `${word.slice(0, n)}|${word.slice(n)}`, selector: selector(i.el) });
            break;
          }
          line = r;
        }
      }
    }
    return list;
  }

  // Two pieces of inline text with room between them on screen, but no space in the code: the line can't break there
  function joins() {
    const list = [];
    const inline = (n) => n && (n.nodeType === 3 || (n.nodeType === 1 && css(n).display === "inline" && shown(n)));
    const rects = (n) => {
      const range = document.createRange();
      range.selectNodeContents(n);
      return [...range.getClientRects()].filter((r) => r.width > 0);
    };
    for (const el of elements()) {
      const p = parentOf(el);
      if (!p || el.closest("pre,svg") || !inline(el) || /(flex|grid)$/.test(css(p).display)) continue;
      // The text before it, and the text after it. Two elements next to each other are checked once, from the second.
      for (const [a, b] of [[el.previousSibling, el], ...(el.nextSibling?.nodeType === 3 ? [[el, el.nextSibling]] : [])]) {
        // After a hyphen, a slash or an opening bracket the browser can break, or nobody expects it to
        if (!inline(a) || !/[\p{L}\p{N}]/u.test(a.textContent) || !/[^\s\-–—/(\["'“‘]$/u.test(a.textContent) || !/^[\p{L}\p{N}(+]/u.test(b.textContent)) continue;
        const left = rects(a).at(-1), right = rects(b)[0];
        if (left && right && Math.abs(left.bottom - right.bottom) < left.height && right.left - left.right > 2) list.push({ selector: selector(el), text: `${clean(a.textContent).slice(-30)}|${clean(b.textContent).slice(0, 30)}` });
      }
    }
    return list;
  }

  // How much of the window's height can't be used for reading while you scroll? With a panel open: inside that panel.
  const inWindow = (r) => r.right > 1 && r.left < root().clientWidth - 1 && r.bottom > 1 && r.top < innerHeight - 1;
  function openPanel() {
    const panels = [...elements()].filter((el) => el.matches('dialog[open],[role="dialog"],[role="alertdialog"]') && shown(el) && inWindow(el.getBoundingClientRect()));
    for (const panel of panels.reverse()) {
      const scrollers = [...elements(panel)].filter((el) => scrolls(css(el).overflowY) && el.scrollHeight > el.clientHeight + 1 && el.clientWidth > panel.clientWidth / 2);
      const main = scrollers.sort((a, b) => b.clientHeight - a.clientHeight)[0];
      if (main) return { panel, main };
    }
    return null;
  }
  function stuck() {
    const height = innerHeight, wide = root().clientWidth;
    const open = openPanel();
    const scroller = open?.main ?? null;
    const start = scroller ? scroller.scrollTop : scrollY;
    const go = (top) => (scroller ?? window).scrollTo({ top, behavior: "instant" });
    go(((scroller ?? root()).scrollHeight - (scroller?.clientHeight ?? height)) / 2);
    let from = 0, to = height;
    if (scroller) {
      const r = scroller.getBoundingClientRect();
      from = Math.max(0, r.top + scroller.clientTop); to = Math.min(height, r.top + scroller.clientTop + scroller.clientHeight);
    }
    const parts = [];
    if (scroller || scrollY > 50) for (const el of elements(scroller ?? document.body)) {
      const s = css(el);
      if (el === scroller || !/fixed|sticky/.test(s.position) || !shown(el) || s.pointerEvents === "none") continue;
      const r = el.getBoundingClientRect();
      const top = Math.max(from, r.top), bottom = Math.min(to, r.bottom);
      const width = Math.min(wide, r.right) - Math.max(0, r.left);
      if (bottom - top < 2 || width < wide / 2) continue;
      if (s.position === "sticky" && !(Math.abs(r.top - from - parseFloat(s.top)) < 2 || Math.abs(to - r.bottom - parseFloat(s.bottom)) < 2)) continue;
      if (!parts.some((p) => p.el.contains(el))) parts.push({ el, top, bottom });
    }
    const covered = new Set(parts.flatMap((p) => Array.from({ length: Math.round(p.bottom - p.top) }, (_, i) => Math.round(p.top) + i))).size;
    const names = parts.map((p) => selector(p.el));
    go(start);
    return { covered: Math.round(covered + height - Math.max(0, to - from)), height, names, panel: open ? selector(open.panel) : null };
  }

  // Controls you can see and click, but not reach with Tab. Widgets that use the arrow keys are left out.
  const WIDGET = '[role="tablist"],[role="menu"],[role="menubar"],[role="listbox"],[role="radiogroup"],[role="toolbar"],[role="tree"],[role="grid"],[role="treegrid"],[role="combobox"]';
  function unreachable() {
    const all = [...elements()].filter((el) => el.matches(CONTROLS) && shown(el) && !el.matches('input[type="radio"],:disabled,[role="tab"],[role="option"],[role^="menuitem"]') && fate(el.getBoundingClientRect(), el, true).kind === "in");
    const off = (el) => el.tabIndex < 0 || el.closest('[aria-hidden="true"]');
    const reached = new Set(all.filter((el) => !off(el)).flatMap((el) => [nameOf(el), el.href].filter(Boolean)));
    return all.filter((el) => off(el) && !el.closest(WIDGET) && !el.closest("[inert]") && !reached.has(nameOf(el)) && !reached.has(el.href)).map((el) => ({ name: nameOf(el).slice(0, 60), selector: selector(el) }));
  }

  // Panels and buttons that are open now, to see later whether a smaller window closes them
  let states = [];
  const isOpen = (el) => shown(el) && (el.getAttribute("aria-expanded") === "true" || (el.matches('dialog[open],[role="dialog"],[role="alertdialog"],details[open]') && inWindow({ ...el.getBoundingClientRect().toJSON(), top: 2, bottom: 3 })));
  const openNow = () => [...elements()].filter((el) => el.matches('[aria-expanded="true"],dialog[open],[role="dialog"],[role="alertdialog"],details[open]') && isOpen(el)).map((el) => ({ el, selector: selector(el), name: el.getAttribute("aria-expanded") ? nameOf(el).slice(0, 60) : "" }));
  const listOpen = () => openNow().map((s) => s.selector);
  const watch = (before) => (states = openNow().filter((s) => !before.includes(s.selector))).length;
  function closedStates() {
    const now = new Set(listOpen());
    return states.filter((s) => !(s.el.isConnected && isOpen(s.el)) && !now.has(s.selector)).map((s) => s.name || s.selector);
  }

  const twoWay = (i) => Boolean(i.type === "media" || i.el.closest(TWO_WAY));
  const plain = (i) => ({ type: i.type, text: i.text.slice(0, 120), selector: selector(i.el), kind: i.kind, out: i.out, twoWay: twoWay(i), width: i.rect ? Math.round(i.rect.right - i.rect.left) : 0, by: i.by ? selector(i.by) : i.by === null ? "the window" : undefined, axis: i.axis, ellipsis: i.by ? css(i.by).textOverflow === "ellipsis" || css(i.by).webkitLineClamp !== "none" : undefined });

  function look() {
    scrollTo({ left: 0, top: 0, behavior: "instant" });
    const all = items();
    const out = all.filter((i) => i.kind === "out");
    const html = root();
    return {
      width: html.clientWidth,
      scrollWidth: html.scrollWidth,
      clips: windowClips(),
      out: out.map(plain),
      culprits: out.length || html.scrollWidth > html.clientWidth + 1 ? culprits() : [],
      cut: all.filter((i) => i.kind === "cut").map((i, n) => ({ ...plain(i), hint: n < 6 ? cutHint(i) : null })),
      fields: fields(),
      boxes: boxes(all),
      joins: joins(),
      broken: brokenWords(all)
    };
  }
  // The part of the page something is in
  const AREA = 'nav,header,footer,main,aside,dialog,form[aria-label],section[aria-label],[role="navigation"],[role="banner"],[role="contentinfo"],[role="main"],[role="complementary"],[role="search"],[role="dialog"],[role="region"]';
  function areaOf(el) {
    const a = el.closest(AREA);
    if (!a) return "page";
    const label = clean(a.getAttribute("aria-label") || (a.getAttribute("aria-labelledby") ?? "").split(" ").map((id) => id && document.getElementById(id)?.textContent).join(" "));
    return (a.getAttribute("role") || a.tagName.toLowerCase()) + (label ? ` "${label.slice(0, 40)}"` : "");
  }
  function blockOf(el) {
    while (el.parentElement && css(el).display.startsWith("inline")) el = el.parentElement;
    return el;
  }
  // What can be seen or used right now, for comparing two sizes
  function content() {
    const all = items().filter((i) => i.kind !== "hidden" && i.kind !== "gone");
    const blocks = new Map(), list = [];
    for (const i of all) {
      if (!i.text || i.type === "media") continue;
      const block = blockOf(i.el);
      if (!blocks.has(block)) blocks.set(block, blocks.size);
      list.push({ type: i.type, text: i.text, block: blocks.get(block), area: areaOf(i.el) });
    }
    return list;
  }

  // Buttons that open something. `skip`: selectors of buttons to leave alone.
  let openers = [];
  const OPENS = '[aria-expanded="false"],summary,[role="tab"]:not([aria-selected="true"]),[aria-haspopup]:not([aria-haspopup="false"]):not([aria-expanded="true"])';
  const skipped = (el, skip) => skip.some((s) => el.closest(s));
  const usable = (el) => shown(el) && !el.matches(":disabled") && fate(el.getBoundingClientRect(), el, true).kind === "in";
  function findOpeners(skip = [], max = 20) {
    openers = [...elements()].filter((el) => el.matches(OPENS) && !el.matches("a[href]:not([role]),input,select") && !el.closest("details[open] > summary") && !skipped(el, skip) && usable(el));
    const more = Math.max(0, openers.length - max);
    openers = openers.slice(0, max);
    return { names: openers.map((el) => nameOf(el).slice(0, 80) || selector(el)), more };
  }
  // Buttons nobody presses: they may open something too, without saying so
  const otherButtons = () => [...new Set([...elements()].filter((el) => el.matches('button,[role="button"]') && !el.matches(OPENS) && !el.matches('[type="submit"][form],form [type="submit"],form button:not([type]),[role="tab"],[aria-expanded]') && usable(el)).map((el) => nameOf(el).slice(0, 60)).filter((name) => /\p{L}/u.test(name)))];
  const opened = (el) => el.getAttribute("aria-expanded") === "true" || (el.tagName === "SUMMARY" && el.parentElement.open);
  const press = (n) => { const ok = openers[n].isConnected; if (ok) openers[n].click(); return ok; };
  const close = (n) => openers[n].isConnected && opened(openers[n]) && openers[n].click();

  const boxAt = (n) => document.querySelector(`[data-reflow-box="${n}"]`);
  function focusBox(n) {
    const el = boxAt(n);
    el.scrollLeft = 0;
    el.scrollIntoView({ block: "center", behavior: "instant" });
    el.focus({ preventScroll: true });
    if (document.activeElement === el) return "itself";
    const child = [...el.querySelectorAll("a[href],button,input,select,textarea,[tabindex]")].find((c) => c.tabIndex >= 0 && shown(c));
    child?.focus({ preventScroll: true });
    return child && document.activeElement === child ? "child" : null;
  }
  const boxScroll = (n) => boxAt(n).scrollLeft;

  return { look, content, stuck, unreachable, listOpen, watch, closedStates, roomWithFocus, findOpeners, otherButtons, press, close, focusBox, boxScroll };
})();
