// Covers personal data before a capture, run in the page after every click and input is done (DOM edits can stall React: SKILL.md).
// ego-browser: await page.evaluate(`(${MASK})(${JSON.stringify(SELECTORS)}, ${JSON.stringify(KEEP)})`)
//   SELECTORS = boxes outside tables that show a person, e.g. ["[role=dialog] p", ".member-card"]
//   KEEP = texts that may stay there, e.g. ["공개", "/\\d{4}-\\d{2}-\\d{2}/"]
// 1. Everything in a table but its column headers, dd, and everything inside the given selectors are covered unless the whole text is in
//    KEEP: a name has no shape to look for, so what may stay is listed instead. "/…/" in KEEP is a regular expression that must match the whole text.
//    Field values, the shown option of a select and the alt text of a broken picture count as text.
// 2. The rest of the page is scanned for mobile and landline numbers (landline only with separators: 02-123-4567), e-mail addresses
//    and hyphenated resident numbers, which are covered too (in kept texts as well).
// Not covered: text drawn by CSS (::before), placeholders, canvas, what a loaded picture shows, closed shadow roots, a column header, a name
// outside tables that no selector gives.
// Open shadow roots and same-origin frames are walked too, inside a cell or a selected box as well; cross-origin frames cannot be: the ones
// drawn anywhere in the page, below the window too, are counted in `frames` (0×0, display:none and frames pushed above or left of the page are not).
// Covering keeps the layout: the text turns transparent on a grey box (no display:none, no text change).
// Returns { masked, left, missing, frames }. Call it again with no arguments right after the shot: it uses the same SELECTORS and KEEP
// (remembered in the page) and covers anything that appeared or was drawn again since, so `masked` must be 0 (otherwise that data is in the
// picture: delete it and shoot again). `left` = matches it could not cover. `missing` = selectors that match nothing: a typo, or the screen
// changed, so 0 would say nothing. After a reload or at another address there is nothing to compare with: that second call throws.
(selectors, keep = []) => {
  if (selectors) window.__captureMask = { selectors, keep, at: location.href };
  else if (window.__captureMask?.at !== location.href) throw new Error('mask: the page was reloaded or moved after it was covered (or never covered): delete the picture, cover and shoot again');
  else ({ selectors, keep } = window.__captureMask);
  // All of a table but its column headers: thead, or without one a first row of th only.
  const CELLS = 'td:not(thead td),th:not(thead th,table:not(:has(> thead)) > tbody:first-of-type > tr:first-child:not(:has(> td)) > th),caption,[role=cell],[role=gridcell],[role=rowheader],dd';
  const kept = s => { const v = s.trim().replace(/\s+/g, ' '); return keep.some(k => (/^\/.+\/$/.test(k) ? new RegExp(`^(?:${k.slice(1, -1)})$`).test(v) : k === v)); };
  const FIELDS = 'input,textarea,select,img';
  // The text a field or a broken picture draws; checkboxes and the like draw none.
  const shown = f => f.tagName === 'IMG' ? (f.complete && !f.naturalWidth ? f.alt : '')
    : f.tagName === 'SELECT' ? [...(f.multiple || f.size > 1 ? f.options : f.selectedOptions)].map(o => o.text).join(' ')
    : /^(checkbox|radio|hidden)$/.test(f.type) ? '' : f.value;
  const MARK = 'data-capture-mask';
  const PAT = /(?<!\d)(?:\+82[-. \u00a0\u2011]?|0)1[016789][-. \u00a0\u2011]?\d{3,4}[-. \u00a0\u2011]?\d{4}(?!\d)|(?<![\d.-])(?:\+82[-. \u00a0\u2011]?|0)(?:2|[3-6][1-5]|70)[-. \u00a0\u2011]\d{3,4}[-. \u00a0\u2011]\d{4}(?!\d)|[\w.+-]+@[\w-]+(?:\.[\w-]+)+|(?<!\d)\d{6}[-\u2011][1-4]\d{6}(?!\d)/g;
  const BOX = 'color:transparent!important;-webkit-text-fill-color:transparent!important;background:#9aa0a6!important;border-radius:2px;text-shadow:none!important';
  const frames = new Set();
  // Below or right of the window still counts (a long capture enlarges the window); only frames pushed above or left of the page do not.
  const drawn = el => { const r = el.getBoundingClientRect(), v = el.ownerDocument.defaultView, s = v.getComputedStyle(el);
    return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && r.bottom + v.scrollY > 0 && r.right + v.scrollX > 0; };
  // Roots to walk from an element: itself, every open shadow root and every same-origin frame in it, nested.
  const roots = (root, out = []) => {
    out.push(root);
    for (const el of [root, ...root.querySelectorAll('*')]) {
      if (el.shadowRoot) roots(el.shadowRoot, out);
      if (el.tagName === 'IFRAME' || el.tagName === 'FRAME') { let d = null; try { d = el.contentDocument; } catch {} if (d?.body) roots(d.body, out); else if (drawn(el)) frames.add(el); }
    }
    return out;
  };
  const texts = root => {
    const out = [], w = (root.ownerDocument ?? root).createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: t =>
      !t.nodeValue.trim() || t.parentElement?.closest(`[${MARK}],script,style,noscript,template,select,textarea`) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    while (w.nextNode()) out.push(w.currentNode);
    return out;
  };
  const cover = (t, start, end) => {
    const d = t.ownerDocument, r = d.createRange(), s = d.createElement('span');
    r.setStart(t, start); r.setEnd(t, end); s.setAttribute(MARK, ''); s.style.cssText = BOX; r.surroundContents(s);
  };
  const coverField = f => { f.setAttribute(MARK, ''); f.style.cssText += ';' + BOX; };
  const all = roots(document.body);
  const allTexts = () => all.flatMap(texts), fields = () => all.flatMap(r => [...r.querySelectorAll(FIELDS)]).filter(f => !f.hasAttribute(MARK));
  let masked = 0;
  const found = sel => all.flatMap(r => [...r.querySelectorAll(sel)]), missing = selectors.filter(sel => !found(sel).length);
  for (const sel of [CELLS, ...selectors]) for (const el of found(sel).flatMap(e => roots(e))) {
    for (const t of texts(el)) if (!kept(t.nodeValue)) { cover(t, 0, t.nodeValue.length); masked++; }
    for (const f of el.matches?.(FIELDS) ? [el] : el.querySelectorAll(FIELDS)) if (!f.hasAttribute(MARK) && shown(f).trim() && !kept(shown(f))) { coverField(f); masked++; }
  }
  for (const t of allTexts()) for (const m of [...t.nodeValue.matchAll(PAT)].reverse()) { cover(t, m.index, m.index + m[0].length); masked++; }
  for (const f of fields()) if (shown(f).match(PAT)) { coverField(f); masked++; }
  const left = allTexts().reduce((n, t) => n + (t.nodeValue.match(PAT)?.length ?? 0), 0) + fields().filter(f => shown(f).match(PAT)).length;
  return { masked, left, missing, frames: frames.size };
}
