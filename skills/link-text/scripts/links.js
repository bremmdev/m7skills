// Link text: the word lists, the checks, and an in-page scanner that lists every link on a page with the name
// assistive technology gets, its destination, where it sits, and the findings for it.
//
//   In a page: run this file's contents, then call linkTextScan() or linkTextScan("main").
//   scan-links.mjs does that for every page in its plan, and adds the destination checks.
//   In Node: find-links.mjs and scan-links.mjs run this file with node:vm for the word lists and the checks.
//
// The name is Chromium's own when the page runs in Chromium started with
// --enable-blink-features=ComputedAccessibilityInfo (scan-links.mjs does that): element.computedName. Everywhere
// else it's this scanner's computation, which follows the accessible name computation for links (aria-labelledby,
// aria-label, content, title) but is not a browser's. Findings are leads for the agent to judge, not verdicts.

var LINK_TEXT_WORDS = {
  // Whole names that say nothing about the destination. Matched against the normalized name (lowercase, no
  // punctuation or symbols): "Lees meer »" matches "lees meer", "Lees meer over de polis" doesn't.
  vague: {
    nl: ["lees meer", "meer lezen", "lees verder", "verder lezen", "lees hier", "lees de rest", "lees het artikel",
      "meer", "meer info", "meer informatie", "informatie", "info", "hier", "klik hier", "klik", "hier klikken",
      "link", "deze link", "details", "bekijk", "bekijken", "bekijk meer", "bekijk hier", "bekijk details",
      "bekijk alles", "alles bekijken", "toon meer", "ga", "ga verder", "verder", "download", "downloaden",
      "website", "pagina", "deze pagina", "ontdek", "ontdek meer", "start hier", "overzicht", "open", "openen",
      "naar artikel", "naar de pagina", "lees volledige review", "volledig artikel"],
    en: ["read more", "more", "more info", "more information", "information", "info", "here", "click here", "click",
      "link", "this link", "details", "view", "view more", "view details", "view all", "see more", "see details",
      "see all", "show more", "learn more", "find out more", "discover", "discover more", "explore", "go",
      "continue", "continue reading", "download", "website", "page", "this page", "start here", "overview", "open",
      "read the article", "full story", "read full review", "more details"]
  },
  // Words at the start of a name that only say "this is a link". Not checked on in-page links ("Ga naar inhoud").
  filler: {
    nl: ["klik hier om", "klik hier voor", "klik hier", "klik op", "klik", "hier klikken", "link naar", "ga naar",
      "bekijk hier", "lees hier", "hier vind je", "hier lees je", "doorgaan naar"],
    en: ["click here to", "click here for", "click here", "click to", "click", "link to", "go to", "navigate to",
      "read here", "here you can"]
  },
  // A name that contains one of these says it's a file
  file: ["pdf", "doc", "docx", "word", "xls", "xlsx", "excel", "ppt", "pptx", "powerpoint", "odt", "ods", "odp",
    "csv", "zip", "rar", "7z", "txt", "rtf", "epub", "mp3", "mp4", "ics", "vcf", "exe", "msi", "dmg", "apk",
    "bestand", "file", "download", "downloaden", "document"],
  fileSize: /\d+([.,]\d+)?\s?(kb|mb|gb|kib|mib|bytes?)\b/i,
  // A name that contains one of these says it opens a new window or tab
  newWindow: ["nieuw venster", "nieuw tabblad", "nieuwe tab", "nieuwe tabblad", "ander venster", "ander tabblad",
    "opent in", "new window", "new tab", "opens in", "opens a new"],
  // Links to these extensions download or open a file
  fileExtensions: ["pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "odt", "ods", "odp", "csv", "zip", "rar", "7z",
    "gz", "tar", "txt", "rtf", "epub", "mobi", "mp3", "wav", "mp4", "mov", "avi", "webm", "ics", "vcf", "exe", "msi",
    "dmg", "pkg", "apk", "json", "xml"],
  // An image link whose name starts with one of these describes the picture, not where the link goes
  imageWords: ["logo", "afbeelding", "plaatje", "foto", "icoon", "pictogram", "image", "picture", "photo", "icon", "graphic"],
  // Characters a screen reader reads out ("right-pointing double angle quotation mark") or skips
  symbols: /[»«›‹→←↑↓↗↘⟶⟵➔➜➝➞▸▶►▹▻◂◀◄|•·⇒⇢]|[\uE000-\uF8FF]/g
};

// Severity: Failure (WCAG A or AA), Should fix (the name alone isn't enough: the 2.4.9 bar, stricter than AA on
// purpose), Advice (worth doing, nobody fails on it). `where` says who finds it: the in-page scan, the destination
// check in scan-links.mjs, or the agent.
var LINK_TEXT_CHECKS = {
  "no-name": { severity: "Failure", criterion: "2.4.4, 4.1.2 (F89 when the link holds only an image)", title: "No name" },
  "label-not-in-name": { severity: "Failure", criterion: "2.5.3 (F96)", title: "Visible text not in the name" },
  "foreign-language": { severity: "Failure", criterion: "3.1.2", title: "Name in another language without lang" },
  "not-focusable": { severity: "Failure", criterion: "2.1.1", title: "role=link that keyboard users can't reach" },
  "vague": { severity: "Should fix", criterion: "2.4.9 (F84); also 2.4.4 when the sentence, paragraph, list item or table cell doesn't explain it", title: "Vague name" },
  "same-name-different-destination": { severity: "Should fix", criterion: "2.4.9; also 2.4.4 when the context doesn't tell them apart", title: "Same name, different destination" },
  "url-as-name": { severity: "Should fix", criterion: "2.4.9", title: "URL as the name" },
  "alt-describes-image": { severity: "Should fix", criterion: "2.4.9; 1.1.1 asks for the image's function", title: "Image link named after the picture" },
  "missing-space": { severity: "Should fix", criterion: "2.5.3 when the visible words merge", title: "Words stuck together" },
  "name-from-title": { severity: "Should fix", criterion: "2.4.9", title: "Name only from title" },
  "filler-words": { severity: "Should fix", criterion: "none: the role already says it's a link", title: "Filler words" },
  "file-not-said": { severity: "Should fix", criterion: "none: the link should say what it does", title: "Opens a file without saying so" },
  "new-window-not-said": { severity: "Should fix", criterion: "3.2.5 (AAA, advisory technique G201)", title: "Opens a new window without saying so" },
  "describedby-context": { severity: "Should fix", criterion: "2.4.9", title: "Context only in aria-describedby" },
  "hidden-text-not-in-name": { severity: "Should fix", criterion: "2.4.9", title: "Hidden text that never reaches the name" },
  "labelledby-missing-id": { severity: "Should fix", criterion: "4.1.2 when the name ends up empty or wrong", title: "aria-labelledby points to a missing id" },
  "labelledby-duplicate-id": { severity: "Should fix", criterion: "4.1.2 when the name ends up wrong", title: "aria-labelledby points to a duplicate id" },
  "link-as-button": { severity: "Should fix", criterion: "4.1.2 (see Button or link)", title: "A link that acts as a button" },
  "anchor-without-href": { severity: "Should fix", criterion: "2.1.1 when it's clickable (see Button or link)", title: "<a> without href" },
  "button-navigates": { severity: "Should fix", criterion: "4.1.2 (see Button or link)", title: "Navigates, but isn't a link" },
  "name-destination-mismatch": { severity: "Should fix", criterion: "2.4.4", title: "Name doesn't match the destination" },
  "visible-not-first": { severity: "Advice", criterion: "2.5.3 (the W3C explanation recommends the visible text first)", title: "Visible text not at the start of the name" },
  "missing-space-other-browsers": { severity: "Advice", criterion: "none", title: "No space before hidden text" },
  "symbols": { severity: "Advice", criterion: "none", title: "Symbols in the name" },
  "long-name": { severity: "Advice", criterion: "none (see Clickable cards)", title: "Very long name" },
  "adjacent-same-destination": { severity: "Advice", criterion: "H2", title: "Image link and text link side by side" },
  "same-destination-different-names": { severity: "Advice", criterion: "none: WCAG doesn't ask for it", title: "Same destination, different names" },
  "said-only-in-description": { severity: "Advice", criterion: "none", title: "File or new window said only in aria-describedby" }
};

var LINK_TEXT_SEVERITIES = ["Failure", "Should fix", "Advice"];

// Lowercase, symbols and punctuation out, whitespace collapsed: "Lees meer »" and "lees  meer" are the same name
function normalizeName(name) {
  return String(name || "")
    .replace(LINK_TEXT_WORDS.symbols, " ")
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[\p{P}\p{S}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function phraseIndex(lists) {
  const index = new Map();
  for (const [lang, phrases] of Object.entries(lists)) {
    for (const phrase of phrases) {
      if (!index.has(phrase)) index.set(phrase, new Set());
      index.get(phrase).add(lang);
    }
  }
  return index;
}
var LINK_TEXT_VAGUE = phraseIndex(LINK_TEXT_WORDS.vague);
var LINK_TEXT_FILLER = phraseIndex(LINK_TEXT_WORDS.filler);

// The languages a vague name belongs to ("link" and "info" are both), or null
function vagueMatch(name) {
  const langs = LINK_TEXT_VAGUE.get(normalizeName(name));
  return langs ? [...langs] : null;
}

// The filler phrase a name starts with, when more follows it
function fillerMatch(name) {
  const norm = normalizeName(name);
  const phrases = [...LINK_TEXT_FILLER.keys()].sort((a, b) => b.length - a.length);
  for (const phrase of phrases) {
    if (norm.startsWith(phrase + " ")) return { phrase, langs: [...LINK_TEXT_FILLER.get(phrase)] };
  }
  return null;
}

function containsWords(haystack, needle) {
  return (" " + haystack + " ").includes(" " + needle + " ");
}

function saysFile(text) {
  const norm = normalizeName(text);
  return LINK_TEXT_WORDS.file.some((w) => containsWords(norm, w)) || LINK_TEXT_WORDS.fileSize.test(text || "");
}

function saysNewWindow(text) {
  const norm = normalizeName(text);
  return LINK_TEXT_WORDS.newWindow.some((w) => containsWords(norm, w));
}

function looksLikeUrl(name) {
  const n = String(name || "").trim();
  if (/\s/.test(n)) return false;
  return /^(https?:\/\/|www\.)\S+$/i.test(n) || /^[\w-]+(\.[\w-]+)*\.[a-z]{2,}(\/\S*)?$/i.test(n);
}

function fileExtension(url) {
  try {
    const m = /\.([a-z0-9]{1,5})$/i.exec(new URL(url).pathname);
    return m && LINK_TEXT_WORDS.fileExtensions.includes(m[1].toLowerCase()) ? m[1].toLowerCase() : null;
  } catch (e) {
    return null;
  }
}

// One key per destination: host lowercased, trailing slash and index files dropped, query and fragment kept
function destinationKey(url) {
  try {
    const u = new URL(url);
    if (!/^https?:|^file:/.test(u.protocol)) return u.href;
    let p = u.pathname.replace(/\/index\.(html?|php|aspx?)$/i, "/");
    if (p.length > 1) p = p.replace(/\/+$/, "");
    return u.protocol + "//" + u.host.toLowerCase() + p + u.search + u.hash;
  } catch (e) {
    return String(url);
  }
}

function addFinding(link, check, detail) {
  const info = LINK_TEXT_CHECKS[check];
  if (link.findings.some((f) => f.check === check)) return;
  link.findings.push({ check, severity: info.severity, detail });
}

// The checks that compare links with each other on one page. scan-links.mjs runs them again once it knows where
// redirects end, with keyOf returning the final destination.
function groupChecks(links, keyOf) {
  for (const link of links) {
    link.findings = link.findings.filter((f) => !["same-name-different-destination", "same-destination-different-names", "adjacent-same-destination"].includes(f.check));
  }
  const real = links.filter((l) => l.kind === "link" && l.name && l.url);
  const byName = new Map();
  const byDestination = new Map();
  for (const link of real) {
    const name = normalizeName(link.name);
    const key = keyOf(link);
    if (!byName.has(name)) byName.set(name, new Map());
    byName.get(name).set(key, (byName.get(name).get(key) || []).concat(link));
    if (!byDestination.has(key)) byDestination.set(key, new Map());
    byDestination.get(key).set(name, (byDestination.get(key).get(name) || []).concat(link));
  }
  for (const [, destinations] of byName) {
    if (destinations.size < 2) continue;
    const all = [...destinations.values()].flat();
    for (const link of all) {
      addFinding(link, "same-name-different-destination", `${all.length} links with this name go to ${destinations.size} different destinations: ${[...destinations.keys()].slice(0, 4).join(", ")}${destinations.size > 4 ? ", …" : ""}`);
    }
  }
  for (const [, names] of byDestination) {
    if (names.size < 2) continue;
    const quoted = [...names.values()].map((group) => `"${group[0].name}"`);
    for (const link of [...names.values()].flat()) {
      addFinding(link, "same-destination-different-names", `This destination is linked as ${quoted.slice(0, 4).join(", ")}${quoted.length > 4 ? ", …" : ""}`);
    }
  }
  // An image link and a text link in a row to the same place, close together in the DOM (technique H2)
  const imageOnly = (l) => l.images > 0 && !l.visibleText;
  for (let i = 0; i + 1 < real.length; i++) {
    const a = real[i];
    const b = real[i + 1];
    if (keyOf(a) !== keyOf(b) || !a.next || a.next.id !== b.id || a.next.depth > 2) continue;
    if (!imageOnly(a) && !imageOnly(b)) continue;
    addFinding(a, "adjacent-same-destination", `#${b.id} right after it goes to the same place ("${b.name}"): two Tab stops and two entries in the links list. Put both in one link`);
  }
}

// --- The in-page scanner -------------------------------------------------------------------------------------

function linkTextScan(rootSelector, options) {
  options = options || {};
  const root = rootSelector ? document.querySelector(rootSelector) : document.body;
  if (!root) return { error: "Root element " + rootSelector + " not found" };

  const pageLang = (document.documentElement.lang || "").toLowerCase().split("-")[0];

  // Every element, open shadow roots included
  const all = [];
  (function walk(node) {
    for (const el of node.querySelectorAll("*")) {
      all.push(el);
      if (el.shadowRoot) walk(el.shadowRoot);
    }
  })(root);

  const style = (el) => getComputedStyle(el);
  const byId = (el, id) => {
    const scope = el.getRootNode();
    return scope.getElementById ? scope.getElementById(id) : document.getElementById(id);
  };
  const countId = (el, id) => {
    const scope = el.getRootNode();
    return (scope.querySelectorAll ? scope : document).querySelectorAll("[id=\"" + CSS.escape(id) + "\"]").length;
  };

  // Hidden from everyone: not in the accessibility tree
  function hidden(el) {
    if (!(el instanceof Element)) return false;
    if (el.hidden || el.getAttribute("aria-hidden") === "true") return true;
    const s = style(el);
    return s.display === "none" || s.visibility === "hidden" || s.visibility === "collapse";
  }
  function hiddenInTree(el, stop) {
    for (let n = el; n && n !== stop; n = n.parentElement) if (hidden(n)) return true;
    return stop ? hidden(stop) : false;
  }
  // Hidden only visually: still in the name (sr-only, visually-hidden, off-screen, text-indent tricks)
  function visuallyHidden(el) {
    if (!(el instanceof Element)) return false;
    const s = style(el);
    if (/inset\(\s*(50|100)%/.test(s.clipPath || "")) return true;
    if (/rect\(\s*(0|1)px,?\s*(0|1)px,?\s*(0|1)px,?\s*(0|1)px\s*\)/.test(s.clip || "")) return true;
    const r = el.getBoundingClientRect();
    if (r.width <= 1 && r.height <= 1 && s.overflow !== "visible") return true;
    if ((s.position === "absolute" || s.position === "fixed") && (r.right + scrollX < 0 || r.bottom + scrollY < 0 || r.left + scrollX > 20000)) return true;
    if (parseFloat(s.textIndent) < -999 && s.overflow !== "visible") return true;
    if (parseFloat(s.fontSize) === 0) return true;
    return false;
  }
  function visuallyHiddenIn(node, link) {
    for (let n = node.nodeType === 1 ? node : node.parentElement; n && n !== link; n = n.parentElement) {
      if (visuallyHidden(n)) return true;
    }
    return false;
  }
  // Chromium joins the text of pure inline elements without a space ("<span>A</span><span>B</span>" is "AB"), and
  // puts a space around everything else: blocks, inline-block, inline-flex, br, images and svg.
  // Tested in Chromium 153: the "Spaces" links in tests/links.html.
  const REPLACED = new Set(["br", "img", "svg", "input", "video", "audio", "iframe", "canvas", "object", "embed", "select", "textarea", "button"]);
  function inline(el) {
    if (REPLACED.has(el.localName)) return false;
    const d = style(el).display;
    return d === "inline" || d === "contents";
  }
  function pseudo(el, which) {
    const c = getComputedStyle(el, which).content;
    if (!c || c === "none" || c === "normal") return "";
    const m = /^"(.*)"$/.exec(c);
    return m ? m[1] : "";
  }

  // The accessible name computation, for links: aria-labelledby, aria-label, native alt and title text, content,
  // title. Returns { name, from }.
  function nameOf(el, ctx) {
    ctx = ctx || {};
    const visited = ctx.visited || new Set();
    if (visited.has(el)) return { name: "", from: "none" };
    visited.add(el);
    const sub = (child, extra) => nameOf(child, Object.assign({ visited, inContent: true, referenced: ctx.referenced, hiddenOk: ctx.hiddenOk }, extra || {}));

    if (el.nodeType === 3) return { name: el.textContent, from: "content" };
    if (el.nodeType !== 1) return { name: "", from: "none" };
    if (!ctx.hiddenOk && hidden(el)) return { name: "", from: "none" };

    if (!ctx.inLabelledby && el.hasAttribute("aria-labelledby")) {
      const ids = el.getAttribute("aria-labelledby").trim().split(/\s+/).filter(Boolean);
      const parts = ids.map((id) => byId(el, id)).filter(Boolean)
        .map((ref) => nameOf(ref, { visited: new Set(), inLabelledby: true, referenced: true, hiddenOk: hidden(ref) }).name.trim());
      const joined = parts.filter(Boolean).join(" ");
      if (joined) return { name: joined, from: "aria-labelledby" };
    }
    const label = (el.getAttribute("aria-label") || "").trim();
    if (label) return { name: label, from: "aria-label" };

    const tag = el.localName;
    const role = el.getAttribute("role");
    if (role === "presentation" || role === "none") {
      if (tag === "img") return { name: "", from: "none" };
    }
    if (tag === "img" || tag === "area" || (tag === "input" && el.type === "image")) {
      if (el.hasAttribute("alt")) return { name: el.getAttribute("alt"), from: "alt" };
      return { name: el.getAttribute("title") || "", from: el.getAttribute("title") ? "title" : "none" };
    }
    if (tag === "svg") {
      const t = [...el.children].find((c) => c.localName === "title");
      if (t && t.textContent.trim()) return { name: t.textContent, from: "svg title" };
      return { name: "", from: "none" };
    }

    let text = pseudo(el, "::before");
    for (const child of el.shadowRoot ? el.shadowRoot.childNodes : el.childNodes) {
      if (child.nodeType === 3) {
        text += child.textContent;
      } else if (child.nodeType === 1) {
        if (["script", "style", "template", "noscript"].includes(child.localName)) continue;
        const part = sub(child).name;
        text += inline(child) ? part : " " + part + " ";
      }
    }
    text += pseudo(el, "::after");
    if (text.trim()) return { name: text, from: "content" };
    const title = (el.getAttribute("title") || "").trim();
    if (title) return { name: title, from: "title" };
    // Whitespace counts inside the content: "<span>Nota</span><span> </span><span>declareren</span>"
    return { name: ctx.inContent ? text : "", from: "none" };
  }

  // The text a sighted user sees, spaced the way the name is: what voice control users say (2.5.3)
  function visibleTextOf(el, link) {
    let text = "";
    for (const child of el.shadowRoot ? el.shadowRoot.childNodes : el.childNodes) {
      if (child.nodeType === 3) {
        text += child.textContent;
      } else if (child.nodeType === 1) {
        if (["script", "style", "template", "noscript"].includes(child.localName)) continue;
        if (hidden(child) || visuallyHidden(child)) continue;
        const part = REPLACED.has(child.localName) ? "" : visibleTextOf(child, link);
        text += inline(child) ? part : " " + part + " ";
      }
    }
    return text;
  }
  const clean = (s) => String(s || "").replace(/\s+/g, " ").trim();

  // Text a sighted user sees in the link, in order, with what's hidden visually and what's hidden from everyone
  function textParts(link) {
    const parts = [];
    const walker = document.createTreeWalker(link, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!parent || ["script", "style", "template", "noscript"].includes(parent.localName)) continue;
      let isHidden = false;
      for (let n = parent; n && n !== link; n = n.parentElement) if (hidden(n)) isHidden = true;
      const state = isHidden ? "hidden" : visuallyHiddenIn(node, link) ? "visually-hidden" : "visible";
      parts.push({ text: node.textContent, state, node });
    }
    return parts;
  }

  function landmarkOf(el) {
    for (let n = el.parentElement; n; n = n.parentElement) {
      const role = n.getAttribute("role");
      const tag = n.localName;
      const named = n.getAttribute("aria-label") || (n.getAttribute("aria-labelledby") ? clean(nameOf(n).name) : "");
      const sectioning = (x) => x.parentElement && x.parentElement.closest("article, aside, main, nav, section");
      let landmark = null;
      if (["navigation", "main", "banner", "contentinfo", "complementary", "search", "region", "form"].includes(role)) landmark = role;
      else if (tag === "nav") landmark = "navigation";
      else if (tag === "main") landmark = "main";
      else if (tag === "aside") landmark = "complementary";
      else if (tag === "header" && !sectioning(n)) landmark = "banner";
      else if (tag === "footer" && !sectioning(n)) landmark = "contentinfo";
      else if (tag === "search") landmark = "search";
      else if ((tag === "section" || tag === "form") && named) landmark = tag === "form" ? "form" : "region";
      if (landmark) return named ? landmark + " \"" + clean(named) + "\"" : landmark;
    }
    return null;
  }

  // An open modal dialog (a cookie banner, usually) makes everything outside it inert: no names, no links list.
  // Those links are skipped and the page gets a warning, since the plan should close the dialog first.
  const warnings = [];
  let modal = null;
  try {
    modal = document.querySelector("dialog:modal");
  } catch (e) {}
  let inertCount = 0;

  const headings = all.filter((el) => (/^h[1-6]$/.test(el.localName) || el.getAttribute("role") === "heading") && !hiddenInTree(el) && !(modal && !modal.contains(el)));
  function headingOf(el) {
    let found = null;
    for (const h of headings) {
      if (h.contains(el) || (h.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)) found = h;
      else break;
    }
    if (!found) return null;
    const level = /^h([1-6])$/.exec(found.localName);
    return { level: level ? Number(level[1]) : Number(found.getAttribute("aria-level") || 2), text: clean(found.textContent).slice(0, 100) };
  }

  function selectorOf(el) {
    const parts = [];
    for (let n = el; n && n.nodeType === 1 && parts.length < 5; n = n.parentElement) {
      if (n.id && countId(n, n.id) === 1) {
        parts.unshift("#" + CSS.escape(n.id));
        break;
      }
      let s = n.localName;
      const parent = n.parentElement;
      if (parent) {
        const same = [...parent.children].filter((c) => c.localName === n.localName);
        if (same.length > 1) s += ":nth-of-type(" + (same.indexOf(n) + 1) + ")";
      }
      parts.unshift(s);
      if (n === document.body) break;
    }
    return parts.join(" > ");
  }

  function depthBetween(a, b) {
    const up = new Map();
    let d = 0;
    for (let n = a; n; n = n.parentElement) up.set(n, d++);
    d = 0;
    for (let n = b; n; n = n.parentElement, d++) {
      if (up.has(n)) return Math.max(up.get(n), d);
    }
    return 99;
  }

  // Which elements count: links (a and area with href, role=link), and links that act as buttons or aren't links
  const candidates = all.filter((el) => el.matches("a, area[href], [role=link]"));
  const links = [];
  let order = 0;
  for (const el of candidates) {
    if (hiddenInTree(el)) continue;
    if ((modal && !modal.contains(el)) || el.closest("[inert]")) {
      inertCount++;
      continue;
    }
    if (el.localName !== "area" && el.getClientRects().length === 0 && style(el).display !== "contents") continue;
    const role = el.getAttribute("role");
    const href = el.getAttribute("href");
    let kind = "link";
    if (el.localName === "a" && href === null && role !== "link") {
      const clickable = el.hasAttribute("onclick") || el.hasAttribute("tabindex") || style(el).cursor === "pointer";
      if (!clickable) continue;
      kind = "anchor-without-href";
    } else if (role && role !== "link") {
      if (role !== "button") continue;
      kind = "link-as-button";
    } else if (href !== null && (/^\s*javascript:/i.test(href) || href.trim() === "#")) {
      kind = "link-as-button";
    }

    const scan = nameOf(el);
    const scanName = clean(scan.name);
    const chromiumName = typeof el.computedName === "string" ? clean(el.computedName) : null;
    const name = chromiumName !== null ? chromiumName : scanName;
    const parts = el.localName === "area" ? [] : textParts(el);
    const visible = el.localName === "area" ? "" : clean(visibleTextOf(el, el));
    const visuallyHiddenText = clean(parts.filter((p) => p.state === "visually-hidden").map((p) => p.text).join(" "));
    const hiddenText = clean(parts.filter((p) => p.state === "hidden").map((p) => p.text).join(" "));
    const images = [...el.querySelectorAll("img, svg, [role=img], input[type=image]")].filter((i) => !hiddenInTree(i, el));
    const description = el.hasAttribute("aria-describedby")
      ? clean(el.getAttribute("aria-describedby").trim().split(/\s+/).map((id) => byId(el, id)).filter(Boolean).map((d) => nameOf(d, { inLabelledby: true, referenced: true, hiddenOk: true, visited: new Set() }).name).join(" "))
      : "";
    const target = (el.getAttribute("target") || "").trim();
    const linkLang = ((el.closest("[lang]") || document.documentElement).getAttribute("lang") || "").toLowerCase().split("-")[0];

    const link = {
      id: links.length + 1,
      order: order++,
      kind,
      tag: el.localName,
      role: role || null,
      href,
      url: el.href && typeof el.href === "string" ? el.href : null,
      target: target || null,
      download: el.hasAttribute("download") ? el.getAttribute("download") || true : null,
      name,
      nameFrom: scan.from,
      scanName,
      chromiumName,
      visibleText: visible,
      visuallyHiddenText,
      hiddenText,
      images: images.length,
      description: description || null,
      lang: linkLang || null,
      landmark: landmarkOf(el),
      heading: headingOf(el),
      selector: selectorOf(el),
      offscreen: visuallyHidden(el),
      expect: el.getAttribute("data-expect"),
      expectName: el.getAttribute("data-name"),
      findings: [],
      flags: []
    };
    link.element = el;
    links.push(link);

    if (chromiumName !== null && normalizeName(chromiumName) !== normalizeName(scanName)) {
      link.flags.push("This scan computed \"" + scanName + "\"; Chromium's name is used");
    }
  }

  for (const link of links) {
    const el = link.element;
    const norm = normalizeName(link.name);
    const inPage = link.url && link.href && link.href.trim().startsWith("#");
    const mail = link.url && /^(mailto|tel|sms):/i.test(link.url);

    if (link.kind === "link-as-button") {
      addFinding(link, "link-as-button", link.role === "button" ? "<a> with role=button: it acts as a button, so make it a <button>" : "href=\"" + link.href + "\" goes nowhere: if it runs script, make it a <button>; if it goes somewhere, give it that href");
    }
    if (link.kind === "anchor-without-href") {
      addFinding(link, "anchor-without-href", "Looks clickable (" + (el.hasAttribute("onclick") ? "onclick" : el.hasAttribute("tabindex") ? "tabindex" : "pointer cursor") + "), but an <a> without href is neither a link nor a button. Give it the href, or make it a <button>");
    }
    if (link.role === "link" && el.localName !== "a" && el.localName !== "area" && !el.hasAttribute("tabindex") && !el.isContentEditable) {
      addFinding(link, "not-focusable", "role=link on <" + el.localName + "> without tabindex: Tab never reaches it. Use <a href>");
    }

    if (!norm) {
      addFinding(link, "no-name", link.images && !link.visibleText
        ? "Only an image, and it has no text alternative: give the image an alt that says where the link goes (F89)"
        : link.nameFrom === "aria-labelledby" ? "aria-labelledby points to elements without text" : "The link has no text at all");
    }

    // aria-labelledby ids
    if (el.hasAttribute("aria-labelledby")) {
      const ids = el.getAttribute("aria-labelledby").trim().split(/\s+/).filter(Boolean);
      const missing = ids.filter((id) => countId(el, id) === 0);
      const duplicate = ids.filter((id) => countId(el, id) > 1);
      if (missing.length) addFinding(link, "labelledby-missing-id", "No element with id " + missing.map((i) => "\"" + i + "\"").join(", ") + (link.nameFrom === "aria-labelledby" ? "" : ": the name falls back to " + link.nameFrom));
      if (duplicate.length) addFinding(link, "labelledby-duplicate-id", "id " + duplicate.map((i) => "\"" + i + "\"").join(", ") + " occurs more than once: the browser takes the first, which may belong to another card");
    }

    if (!norm) continue;

    // Vague, and in which language
    const vague = vagueMatch(link.name);
    if (vague) {
      addFinding(link, "vague", "\"" + link.name + "\" doesn't say where the link goes without the text around it");
      const ownLang = link.lang || pageLang;
      if (ownLang && !vague.includes(ownLang)) {
        addFinding(link, "foreign-language", "\"" + link.name + "\" is " + vague.join("/") + ", the " + (link.lang && link.lang !== pageLang ? "element's" : "page's") + " lang is \"" + ownLang + "\": screen readers read it with the wrong pronunciation. Translate it, or mark it with lang");
      }
      if (link.description) addFinding(link, "describedby-context", "The context \"" + link.description.slice(0, 80) + "\" is in aria-describedby: screen readers read it on focus, but the links list shows only \"" + link.name + "\"");
      if (link.hiddenText) addFinding(link, "hidden-text-not-in-name", "\"" + link.hiddenText.slice(0, 80) + "\" is in the link but hidden with display, visibility or hidden at this viewport, so it isn't in the name. If it's a responsive variant, the name is vague at this size");
    } else {
      const filler = fillerMatch(link.name);
      if (filler && !inPage) {
        addFinding(link, "filler-words", "Starts with \"" + filler.phrase + "\": the role already says it's a link, and the important word moves back");
        const ownLang = link.lang || pageLang;
        if (ownLang && !filler.langs.includes(ownLang)) addFinding(link, "foreign-language", "\"" + filler.phrase + "\" is " + filler.langs.join("/") + ", the page's lang is \"" + ownLang + "\"");
      }
    }

    if (link.images && !link.visibleText && LINK_TEXT_WORDS.imageWords.some((w) => norm === w || norm.startsWith(w + " ") || norm.endsWith(" " + w))) {
      addFinding(link, "alt-describes-image", "\"" + link.name + "\" describes the picture. Name where the link goes: \"<organization>, home\", or the page's name");
    }
    if (looksLikeUrl(link.name) && !mail) addFinding(link, "url-as-name", "The name is a URL: screen readers read it character by character, and it says less than a few words would");
    if (link.nameFrom === "title") addFinding(link, "name-from-title", "The name comes only from title, the browser's last fallback: put the text in the link");

    // Visible text and the name: 2.5.3 when the name is more than what's visible
    const visibleNorm = normalizeName(link.visibleText);
    const nameDiffers = visibleNorm && visibleNorm !== norm;

    // Missing space between visible and visually hidden text
    const parts = textParts(el).filter((p) => p.state !== "hidden" && p.text.length);
    let glued = null;
    for (let i = 0; i + 1 < parts.length; i++) {
      const a = parts[i];
      const b = parts[i + 1];
      if (a.state === b.state) continue;
      if (/\S$/.test(a.text) && /^\S/.test(b.text)) {
        const left = /(\S+)$/.exec(a.text)[1];
        const right = /^(\S+)/.exec(b.text)[1];
        glued = { left, right, word: left + right };
        break;
      }
    }
    if (glued) {
      if (normalizeName(link.name).includes(normalizeName(glued.word))) {
        addFinding(link, "missing-space", "The name reads \"" + glued.word + "\"" + (link.chromiumName !== null ? " in Chromium" : " in this scan") + ": put a space between \"" + glued.left + "\" and the hidden \"" + glued.right + "\"");
      } else {
        addFinding(link, "missing-space-other-browsers", "No space between \"" + glued.left + "\" and the hidden \"" + glued.right + "\". " + (link.chromiumName !== null ? "Chromium adds one because the hidden element is a block; check Firefox and Safari" : "Check the name in a browser") + ", or add the space");
      }
    }

    if (nameDiffers && !(glued && normalizeName(link.name).includes(normalizeName(glued.word)))) {
      if (!containsWords(norm, visibleNorm)) {
        addFinding(link, "label-not-in-name", "Visible \"" + link.visibleText + "\", name \"" + link.name + "\": voice control users who say what they see don't reach it. Start the name with the visible text");
      } else if (!norm.startsWith(visibleNorm)) {
        addFinding(link, "visible-not-first", "Visible \"" + link.visibleText + "\" is in the name \"" + link.name + "\", but not at the start");
      }
    }

    // Files and new windows
    const ext = link.url ? fileExtension(link.url) : null;
    if (link.download || ext) {
      const what = link.download ? "has the download attribute" : "links to a ." + ext + " file";
      if (!saysFile(link.name)) {
        if (link.description && saysFile(link.description)) addFinding(link, "said-only-in-description", "It " + what + "; only aria-describedby says so, which the links list doesn't show");
        else addFinding(link, "file-not-said", "It " + what + ", but the name doesn't say so: add the file type" + (ext ? " (" + ext + ")" : "") + " to the name");
      }
    }
    if (link.target && !["_self", "_top", "_parent"].includes(link.target.toLowerCase())) {
      if (!saysNewWindow(link.name)) {
        if (link.description && saysNewWindow(link.description)) addFinding(link, "said-only-in-description", "target=\"" + link.target + "\"; only aria-describedby says it opens a new window, which the links list doesn't show");
        else addFinding(link, "new-window-not-said", "target=\"" + link.target + "\" opens a new window or tab, and the name doesn't say so. Say so in the name, or don't open a new window");
      }
    }

    const symbols = link.name.match(LINK_TEXT_WORDS.symbols);
    if (symbols) addFinding(link, "symbols", "The name contains " + [...new Set(symbols)].map((c) => c.charCodeAt(0) >= 0xe000 && c.charCodeAt(0) <= 0xf8ff ? "an icon-font character (U+" + c.charCodeAt(0).toString(16).toUpperCase() + ")" : "\"" + c + "\"").join(", ") + ": hide decorative characters from the name with aria-hidden, or draw them with CSS");
    if (link.name.length > 100) addFinding(link, "long-name", link.name.length + " characters: the whole block became the name. Link only the heading, or name the link with it");
  }

  // How far apart in the DOM each link and the next one are, for the side-by-side check
  for (let i = 0; i + 1 < links.length; i++) {
    links[i].next = { id: links[i + 1].id, depth: depthBetween(links[i].element, links[i + 1].element) };
  }
  groupChecks(links, (l) => destinationKey(l.url));

  for (const link of links) delete link.element;
  if (inertCount) {
    warnings.push(inertCount + " links skipped because they're inert" + (modal ? ": a modal dialog is open (" + selectorOf(modal) + "). Close it with an action in the plan (a cookie banner: decline or accept), then scan again" : " (inside [inert])"));
  }
  return {
    warnings,
    url: location.href,
    title: document.title,
    lang: document.documentElement.lang || null,
    root: rootSelector || "body",
    nameSource: links.some((l) => l.chromiumName !== null) ? "Chromium (element.computedName)" : "this scan's computation",
    links
  };
}

var LINK_TEXT = {
  WORDS: LINK_TEXT_WORDS,
  CHECKS: LINK_TEXT_CHECKS,
  SEVERITIES: LINK_TEXT_SEVERITIES,
  normalizeName,
  vagueMatch,
  fillerMatch,
  saysFile,
  saysNewWindow,
  looksLikeUrl,
  fileExtension,
  destinationKey,
  addFinding,
  groupChecks
};
