// The word lists and the in-page part of the skip link check. check-skip-links.mjs runs this file in the page and
// presses the keys; find-skip-links.mjs uses the word lists. It has no imports, so any browser tool that runs page
// JavaScript can run it too: see "Without Playwright or Puppeteer" in references/testing.md.

globalThis.SKIP_LINKS = (() => {
  // A link to a place on the same page counts as a skip link when its text starts like this, or its class or id says so.
  const TEXT = /^\s*(skip\b|jump to\b|go (straight |directly )?to\b|(direct |ga |ga direct |spring |meteen )?naar (de |het )?\S|sla .+ over\b|.+ overslaan$|(direkt |springe |gehe )?zu[mr]? (haupt)?(inhalt|navigation|suche)|(aller|passer|accéder) (au|à)\b|(ir|saltar) (al?|a la)\b|(vai|salta) (al|alla)\b)/i;
  const CLASS = /(^|[\s_-])(skip|skip-?(to|link|links|nav|navigation|content|main)|skiplinks?|skipnav)([\s_-]|$)/i;
  // Texts that name the technique and not the destination
  const VAGUE = /^\s*(skip( (link|links|nav|navigation|menu|this|block))?|(navigatie|navigation|menu) overslaan|(sla )?(de )?navigatie over)\s*$/i;
  const CONSENT = /cookie|consent|onetrust|cybot|gdpr|privacy/i;

  const stops = []; // every element that got focus with Tab, in order

  const clean = (s) => (s ?? "").replace(/\s+/g, " ").trim();
  const nameOf = (el) => clean(el.computedName || el.getAttribute("aria-label") || el.innerText || el.textContent || el.getAttribute("alt") || el.getAttribute("placeholder") || el.getAttribute("title") || el.getAttribute("name")).slice(0, 80);
  function active() {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    return el && el !== document.body && el !== document.documentElement ? el : null;
  }
  // The element itself, or the host in the page's own tree, so positions can be compared
  function light(el) {
    while (el && el.getRootNode() instanceof ShadowRoot) el = el.getRootNode().host;
    return el;
  }
  const inside = (outer, el) => !!outer && !!el && outer.contains(light(el));
  const follows = (el, ref) => !!(ref.compareDocumentPosition(light(el)) & Node.DOCUMENT_POSITION_FOLLOWING);
  function selector(el) {
    if (!el) return null;
    if (el.id) return `#${CSS.escape(el.id)}`;
    const parts = [];
    for (let e = el; e && e.nodeType === 1 && parts.length < 4; e = e.parentElement) {
      if (e.id) { parts.unshift(`#${CSS.escape(e.id)}`); break; }
      const same = e.parentElement ? [...e.parentElement.children].filter((c) => c.localName === e.localName) : [e];
      parts.unshift(e.localName + (same.length > 1 ? `:nth-of-type(${same.indexOf(e) + 1})` : ""));
    }
    return parts.join(" > ");
  }
  const landmark = (el) => {
    const box = light(el)?.closest("nav,[role=navigation],header,[role=banner],footer,[role=contentinfo],aside,[role=complementary],main,[role=main]");
    return box ? { role: box.getAttribute("role") || box.localName, selector: selector(box) } : null;
  };

  function samePage(el) {
    if (el.localName !== "a" || !el.hasAttribute("href")) return null;
    let url;
    try { url = new URL(el.href, document.baseURI); } catch { return null; }
    if (!el.href.includes("#") || url.href.split("#")[0] !== location.href.split("#")[0]) return null;
    return decodeURIComponent(url.hash.slice(1));
  }
  const hasSkipClass = (el) => CLASS.test(`${el.getAttribute("class") ?? ""} ${el.id}`);
  function isSkip(el) {
    const named = TEXT.test(nameOf(el)) || hasSkipClass(el);
    if (samePage(el) !== null) return named;
    // A button or script link that says "skip"
    return (el.localName === "button" || el.getAttribute("role") === "link") && (/^\s*skip\b/i.test(nameOf(el)) || hasSkipClass(el));
  }
  const findTarget = (id) => (id ? document.getElementById(id) ?? document.querySelector(`a[name="${CSS.escape(id)}"]`) : null);

  // --- Can you see it? -----------------------------------------------------------------------------------------

  function clipped(el) {
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (/^inset\((5\d|[6-9]\d|100)(\.\d+)?%/.test(cs.clipPath) || /^(circle|ellipse)\(0/.test(cs.clipPath)) return true;
      const rect = cs.clip?.match(/^rect\(([\d.-]+)px,? ([\d.-]+)px,? ([\d.-]+)px,? ([\d.-]+)px\)/);
      if (rect && /absolute|fixed/.test(cs.position)) {
        const [top, right, bottom, left] = rect.slice(1).map(Number);
        if (right - left < 4 || bottom - top < 4) return true;
      }
    }
    return false;
  }
  // { seen: all | part | none, why, by }
  function look(el) {
    const r = el.getBoundingClientRect();
    if (el.checkVisibility && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return { seen: "none", why: "display, visibility or opacity hides it" };
    if (clipped(el)) return { seen: "none", why: "it's clipped" };
    if (r.width < 4 || r.height < 4) return { seen: "none", why: `it's ${Math.round(r.width)} by ${Math.round(r.height)} pixels` };
    const left = Math.max(r.left, 0), right = Math.min(r.right, innerWidth), top = Math.max(r.top, 0), bottom = Math.min(r.bottom, innerHeight);
    if (right - left < 2 || bottom - top < 2) return { seen: "none", why: "it's outside the window" };
    let free = 0, by = null;
    const root = el.getRootNode();
    for (const x of [0.1, 0.5, 0.9]) for (const y of [0.15, 0.5, 0.85]) {
      const hit = root.elementFromPoint(left + (right - left) * x, top + (bottom - top) * y);
      // The box around an inline link can be larger than the link, so its own parents don't count as covering it
      if (hit && (el.contains(hit) || hit.contains(el))) free++;
      else by ??= selector(hit);
    }
    if (free === 0) return { seen: "none", why: `${by} covers it`, by };
    return free === 9 ? { seen: "all" } : { seen: "part", why: `${by} covers part of it`, by };
  }
  const paint = (el) => {
    const cs = getComputedStyle(el);
    return [cs.outlineStyle === "none" ? "none" : `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor}`, cs.boxShadow, cs.border, cs.backgroundColor, cs.textDecoration, cs.color].join("|");
  };

  // --- The steps ------------------------------------------------------------------------------------------------

  // Call after every Tab. Returns null at the end of the page, or when the focus is back at an earlier stop.
  function record() {
    const el = active();
    if (!el) return null;
    if (stops.includes(el)) return { repeated: stops.indexOf(el) };
    stops.push(el);
    const dialog = light(el).closest("dialog,[role=dialog],[role=alertdialog]");
    let consent = false;
    for (let e = light(el); e && e !== document.body; e = e.parentElement) if (CONSENT.test(`${e.id} ${e.getAttribute("class") ?? ""} ${e.getAttribute("aria-label") ?? ""}`)) consent = true;
    return { n: stops.length - 1, tag: el.localName, name: nameOf(el), href: el.getAttribute("href"), selector: selector(el), landmark: landmark(el), dialog: !!dialog, consent, skip: isSkip(el), look: isSkip(el) ? look(el) : undefined };
  }

  const mainOf = () => document.querySelector("main,[role=main]");
  function leadsToMain(target, name) {
    const main = mainOf(), h1 = document.querySelector("h1");
    if (!target) return /content|inhoud|main|inhalt|contenu/i.test(name);
    if (target === main || target === h1 || inside(target, main) || inside(target, h1)) return true;
    return !!main && inside(main, target) && !stops.some((s) => inside(main, s) && !follows(s, target) && !inside(target, s) && !isSkip(s));
  }

  // Once, after the walk
  function survey() {
    const main = mainOf(), h1 = document.querySelector("h1"), start = main ?? h1;
    const before = start ? stops.filter((s) => !isSkip(s) && !inside(start, s) && !follows(s, start)) : [];
    const unreached = [...document.querySelectorAll("a[href],button")].filter((el) => isSkip(el) && !stops.includes(el)).map((el) => ({ name: clean(el.textContent), selector: selector(el), why: look(el).why ?? "something keeps Tab away from it" }));
    // Blocks in the content with many stops: candidates for a second skip link. 8 is a number to find them, not a norm.
    const content = stops.filter((s) => !start || inside(start, s) || follows(s, start)).filter((s) => !light(s).closest("footer"));
    const boxes = new Map();
    for (const s of content) for (let e = light(s).parentElement; e && e !== document.body && e !== main; e = e.parentElement) if (e.matches("form,fieldset,nav,aside,section,search,ul,ol,table,[role=navigation],[role=search],[role=group],[role=region],[role=toolbar],[role=form]")) boxes.set(e, (boxes.get(e) ?? 0) + 1);
    const large = [...boxes].filter(([e, n]) => n >= 8 && n <= content.length * 0.8 && content.some((s) => !inside(e, s) && follows(s, e)));
    const blocks = large.filter(([e]) => !large.some(([o]) => o !== e && o.contains(e))).map(([e, n]) => ({ selector: selector(e), tag: e.localName, name: clean(e.getAttribute("aria-label") || e.querySelector("h2,h3,h4,legend")?.textContent), stops: n }));
    return { title: document.title, main: selector(main), h1: h1 && clean(h1.textContent), headings: document.querySelectorAll("h1,h2,h3,h4,h5,h6,[role=heading]").length, before: before.length, beforeNames: before.slice(0, 6).map(nameOf), unreached, blocks, stops: stops.length };
  }

  let before = null;
  // Puts the focus on skip link n and returns what it points to
  function prepare(n) {
    const el = stops[n], id = samePage(el), target = findTarget(id);
    scrollTo(0, 0);
    el.focus();
    before = target && paint(target);
    return { id, exists: !!target, target: selector(target), tag: target?.localName, tabindex: target?.getAttribute("tabindex") ?? null, duplicates: id ? document.querySelectorAll(`[id="${CSS.escape(id)}"]`).length : 0, main: leadsToMain(target, `${id} ${nameOf(el)}`) };
  }
  const expectedAfter = (target) => stops.find((s) => light(s) !== target && (inside(target, s) || follows(s, target)));
  function afterEnter(n) {
    const el = stops[n], target = findTarget(samePage(el)), on = active();
    const out = { focus: on ? (on === el ? "link" : on === target ? "target" : selector(on)) : null };
    if (!target) return out;
    const r = target.getBoundingClientRect();
    out.top = Math.round(r.top * 10) / 10;
    // A point at the start of the target: is something fixed on top of it?
    const hit = document.elementFromPoint(Math.max(r.left, 0) + Math.min(r.width / 2, 12), Math.max(r.top, 0) + Math.min(r.height / 2, 12));
    if (r.width && r.height && hit && !target.contains(hit) && !hit.contains(target)) out.coveredBy = selector(hit);
    if (on === target) {
      const cs = getComputedStyle(target);
      out.indicator = paint(target) !== before;
      if (cs.outlineStyle !== "none") {
        const edge = parseFloat(cs.outlineOffset) + (cs.outlineStyle === "auto" ? 1 : parseFloat(cs.outlineWidth));
        out.cutOff = edge > 0 && r.top - edge < -0.5;
      }
    }
    return out;
  }
  function afterTab(n) {
    const el = stops[n], target = findTarget(samePage(el)), on = active(), expected = target && expectedAfter(target);
    const out = { focus: on ? nameOf(on) : null, selector: selector(on), expected: expected ? nameOf(expected) : null, look: on ? look(on) : null };
    // Something that appeared after the walk may come before the expected stop
    out.ok = !!target && (expected ? on === expected || (!!on && on !== el && (inside(target, on) || follows(on, target)) && follows(expected, light(on))) : !on || on !== stops[n + 1]);
    out.saved = expected ? Math.max(stops.indexOf(expected) - n - 1, 0) : null;
    return out;
  }
  // Adds a button that moves the focus to skip link n when it's clicked with the mouse, and says where it is. The
  // click has to land on something that can get the focus: from an empty page, browsers match :focus-visible anyway.
  function mouseButton(n) {
    scrollTo(0, 0);
    const button = document.createElement("button");
    button.style.cssText = "position:fixed;right:8px;bottom:8px;width:24px;height:24px;z-index:2147483647";
    button.addEventListener("click", () => { stops[n].focus(); button.remove(); });
    document.body.append(button);
    const r = button.getBoundingClientRect();
    return { x: r.left + 12, y: r.top + 12 };
  }
  const lookAt = (n) => (active() === stops[n] ? look(stops[n]) : { seen: "unknown" });
  // Tab starts at the top again, also after actions
  function toTop() {
    const mark = document.createElement("span");
    mark.tabIndex = -1;
    document.body.prepend(mark);
    mark.focus({ preventScroll: true });
    mark.remove();
    scrollTo(0, 0);
  }

  return { TEXT, CLASS, VAGUE, record, survey, prepare, afterEnter, afterTab, mouseButton, lookAt, toTop };
})();
