// Covers personal data before a capture, run in the page after every click and input is done (DOM edits can stall React: SKILL.md).
// ego-browser: await page.evaluate(`(${MASK})(${JSON.stringify(SELECTORS)})`)   e.g. SELECTORS = ["td:nth-child(2)"] (name, phone columns)
// 1. Every text inside the given selectors is covered (names cannot be found by shape: give their column).
// 2. The rest of the page is scanned for mobile and landline numbers (landline only with separators: 02-123-4567), e-mail addresses
//    and hyphenated resident numbers, which are covered too.
// Open shadow roots and same-origin frames are walked too; cross-origin frames cannot be: the ones drawn anywhere in the page,
// below the window too, are counted in `frames` (0×0, display:none and frames pushed above or left of the page are not).
// Covering keeps the layout: the text turns transparent on a grey box (no display:none, no text change).
// Returns { masked, left, frames }. Call it again with [] right after the shot: it covers anything that appeared since, so
// `masked` must be 0 (otherwise that data is in the picture: delete it and shoot again). `left` = matches it could not cover.
(selectors = []) => {
  const MARK = 'data-capture-mask';
  const PAT = /(?<!\d)(?:\+82[-. ]?|0)1[016789][-. ]?\d{3,4}[-. ]?\d{4}(?!\d)|(?<![\d.-])(?:\+82[-. ]?|0)(?:2|[3-6][1-5]|70)[-. ]\d{3,4}[-. ]\d{4}(?!\d)|[\w.+-]+@[\w-]+(?:\.[\w-]+)+|(?<!\d)\d{6}-[1-4]\d{6}(?!\d)/g;
  const BOX = 'color:transparent!important;-webkit-text-fill-color:transparent!important;background:#9aa0a6!important;border-radius:2px;text-shadow:none!important';
  let frames = 0;
  // Below or right of the window still counts (a long capture enlarges the window); only frames pushed above or left of the page do not.
  const drawn = el => { const r = el.getBoundingClientRect(), v = el.ownerDocument.defaultView, s = v.getComputedStyle(el);
    return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && r.bottom + v.scrollY > 0 && r.right + v.scrollX > 0; };
  // Roots to walk: the document, every open shadow root and every same-origin frame, nested.
  const roots = (root, out = []) => {
    out.push(root);
    for (const el of root.querySelectorAll('*')) {
      if (el.shadowRoot) roots(el.shadowRoot, out);
      if (el.tagName === 'IFRAME' || el.tagName === 'FRAME') { let d = null; try { d = el.contentDocument; } catch {} if (d?.body) roots(d.body, out); else if (drawn(el)) frames++; }
    }
    return out;
  };
  const texts = root => {
    const out = [], w = (root.ownerDocument ?? root).createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: t =>
      !t.nodeValue.trim() || t.parentElement?.closest(`[${MARK}],script,style,noscript,template`) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    while (w.nextNode()) out.push(w.currentNode);
    return out;
  };
  const cover = (t, start, end) => {
    const d = t.ownerDocument, r = d.createRange(), s = d.createElement('span');
    r.setStart(t, start); r.setEnd(t, end); s.setAttribute(MARK, ''); s.style.cssText = BOX; r.surroundContents(s);
  };
  const coverField = f => { f.setAttribute(MARK, ''); f.style.cssText += ';' + BOX; };
  const all = roots(document.body);
  const allTexts = () => all.flatMap(texts), fields = () => all.flatMap(r => [...r.querySelectorAll('input,textarea')]).filter(f => !f.hasAttribute(MARK));
  let masked = 0;
  for (const sel of selectors) for (const el of all.flatMap(r => [...r.querySelectorAll(sel)])) {
    for (const t of texts(el)) { cover(t, 0, t.nodeValue.length); masked++; }
    for (const f of el.matches('input,textarea') ? [el] : el.querySelectorAll('input,textarea')) if (!f.hasAttribute(MARK) && f.value) { coverField(f); masked++; }
  }
  for (const t of allTexts()) for (const m of [...t.nodeValue.matchAll(PAT)].reverse()) { cover(t, m.index, m.index + m[0].length); masked++; }
  for (const f of fields()) if (f.value.match(PAT)) { coverField(f); masked++; }
  const left = allTexts().reduce((n, t) => n + (t.nodeValue.match(PAT)?.length ?? 0), 0) + fields().filter(f => f.value.match(PAT)).length;
  return { masked, left, frames };
}
