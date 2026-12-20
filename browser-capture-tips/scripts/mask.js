// Covers personal data before a capture, run in the page after every click and input is done (DOM edits can stall React: SKILL.md).
// ego-browser: await page.evaluate(`(${MASK})(${JSON.stringify(SELECTORS)})`)   e.g. SELECTORS = ["td:nth-child(2)"] (name, phone columns)
// 1. Every text inside the given selectors is covered (names cannot be found by shape: give their column).
// 2. The rest of the page is scanned for phone numbers, e-mail addresses and resident numbers, which are covered too.
// Covering keeps the layout: the text turns transparent on a grey box (no display:none, no text change).
// Returns { masked, left }. Run it once more right after the shot: `left` must be 0, otherwise delete the picture and shoot again.
(selectors = []) => {
  const MARK = 'data-capture-mask';
  const PAT = /(?<!\d)01[016789]-?\d{3,4}-?\d{4}(?!\d)|[\w.+-]+@[\w-]+(?:\.[\w-]+)+|(?<!\d)\d{6}-?[1-4]\d{6}(?!\d)/g;
  const BOX = 'color:transparent!important;background:#9aa0a6!important;border-radius:2px;text-shadow:none!important';
  const texts = root => {
    const out = [], w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: t =>
      !t.nodeValue.trim() || t.parentElement.closest(`[${MARK}],script,style,noscript,template`) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    while (w.nextNode()) out.push(w.currentNode);
    return out;
  };
  const cover = (t, start, end) => {
    const r = document.createRange(), s = document.createElement('span');
    r.setStart(t, start); r.setEnd(t, end); s.setAttribute(MARK, ''); s.style.cssText = BOX; r.surroundContents(s);
  };
  const fields = () => [...document.querySelectorAll('input,textarea')].filter(f => !f.hasAttribute(MARK));
  const coverField = f => { f.setAttribute(MARK, ''); f.style.cssText += ';' + BOX; };
  let masked = 0;
  for (const sel of selectors) for (const el of document.querySelectorAll(sel)) {
    for (const t of texts(el)) { cover(t, 0, t.nodeValue.length); masked++; }
    for (const f of el.matches('input,textarea') ? [el] : el.querySelectorAll('input,textarea')) if (!f.hasAttribute(MARK) && f.value) { coverField(f); masked++; }
  }
  for (const t of texts(document.body)) for (const m of [...t.nodeValue.matchAll(PAT)].reverse()) { cover(t, m.index, m.index + m[0].length); masked++; }
  for (const f of fields()) if (f.value.match(PAT)) { coverField(f); masked++; }
  const left = texts(document.body).reduce((n, t) => n + (t.nodeValue.match(PAT)?.length ?? 0), 0) + fields().filter(f => f.value.match(PAT)).length;
  return { masked, left };
}
