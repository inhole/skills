// In-page measurements for ui-ux-polish: contrast, target size, overflow, clipping, aria-disabled, broken images, alignment, row actions,
// form fields, mouse-only controls, layout shift, marks.
// Pure DOM, no imports. The file is one function declaration with no trailing semicolon, so any browser tool can run it:
//   evaluate(`(${source})()`)  or with marks  evaluate(`(${source})(${JSON.stringify([{ id: 'F1', selector: '#x' }])})`)
// It returns the per-viewport fields described in references/screen-step.md (everything except console, network, axe, focus, textSpacing, names, chromeIssues, failure and unchecked).
// Keyboard walk (capture.mjs): `(${source})([], 'focus-base')` once before pressing Tab, then `(${source})([], 'focus')` after each Tab.
// capture.mjs also uses `([], 'ax', info)` (elements it marked from the accessibility tree) and `([], 'failure', 'error' | 'empty')` (--fail).
function measure(markList = [], mode, extra) {
  const LIMIT = 40;
  const cx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  cx.canvas.width = cx.canvas.height = 1;
  const cache = new Map();
  // Normalise any CSS colour (rgb, oklch, color(), named) through the canvas.
  const rgba = c => {
    if (cache.has(c)) return cache.get(c);
    cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = cx.getImageData(0, 0, 1, 1).data;
    const v = [r, g, b, a / 255]; cache.set(c, v); return v;
  };
  const over = (top, under) => { const a = top[3]; return [0, 1, 2].map(i => top[i] * a + under[i] * (1 - a)).concat(1); };
  const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const hex = c => '#' + c.slice(0, 3).map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
  const box = el => { const r = el.getBoundingClientRect(); return { x: Math.round(r.left + scrollX), y: Math.round(r.top + scrollY), w: Math.round(r.width), h: Math.round(r.height) }; };
  const sel = el => {
    const parts = [];
    for (let e = el; e && e.nodeType === 1 && e !== document.body && parts.length < 3; e = e.parentElement) {
      if (e.id) { parts.unshift('#' + CSS.escape(e.id)); break; }
      parts.unshift(e.tagName.toLowerCase() + [...e.classList].slice(0, 2).map(c => '.' + CSS.escape(c)).join(''));
    }
    return parts.join(' > ');
  };
  const visible = el => {
    const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false;
    const s = getComputedStyle(el); return s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0;
  };
  const text = el => (el.innerText || el.value || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 60);
  // Controls by accessible name (aria-labelledby → aria-label → text → <label>), value last, so a Radix checkbox is not named "on".
  const ids = el => (el.getAttribute('aria-labelledby') || '').split(/\s+/).map(id => document.getElementById(id)?.innerText || '').join(' ');
  const name = el => (ids(el).trim() || el.getAttribute('aria-label') || el.innerText || [...(el.labels || [])].map(l => l.innerText).join(' ') || el.value || '').trim().replace(/\s+/g, ' ').slice(0, 60);

  // Effective background from DOM ancestors. null = image/gradient underneath (check on the screenshot).
  const background = el => {
    const layers = [];
    for (let e = el; e; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.backgroundImage !== 'none') return null;
      const c = rgba(s.backgroundColor);
      if (c[3] > 0) { layers.push(c); if (c[3] === 1) break; }
    }
    let base = [255, 255, 255, 1];
    for (const c of layers.reverse()) base = c[3] === 1 ? c : over(c, base);
    return base;
  };
  const opacity = el => { let o = 1; for (let e = el; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity); return o; };

  // Keyboard walk (WCAG 2.4.7, 2.4.11, 2.4.3): 'focus-base' stores each focusable element's unfocused look and the fixed/sticky bars;
  // 'focus' describes document.activeElement: is its look (or its parent's, for wrappers that show focus) different, how much a bar covers it.
  const FOCUS_LOOK = ['outlineStyle', 'outlineWidth', 'outlineColor', 'boxShadow', 'borderTopColor', 'borderBottomColor', 'borderBottomWidth', 'backgroundColor', 'color', 'textDecorationLine'];
  const look = e => (e ? FOCUS_LOOK.map(p => getComputedStyle(e)[p]).join('|') : '');
  if (mode === 'focus-base') {
    document.activeElement?.blur?.();
    const base = new WeakMap();
    for (const e of document.querySelectorAll('a[href],button,input,select,textarea,summary,iframe,[tabindex],[contenteditable]')) base.set(e, [look(e), look(e.parentElement)]);
    window.__uiuxFocus = { base, seen: [], bars: [...document.querySelectorAll('body *')].filter(e => /fixed|sticky/.test(getComputedStyle(e).position) && visible(e)) };
    // Always move the starting point to the top: a --setup click on plain text, or autofocus, leaves it mid-page even with nothing focused.
    // The temporary element has tabindex=1 so the next Tab follows the page's own order from the start: positive tabindex first (in
    // document order, as the browser does), then tabindex 0. A tabindex=-1 start would skip the positive ones.
    const start = Object.assign(document.createElement('span'), { tabIndex: 1, id: '__uiux-focus-start' }); document.body.prepend(start); start.focus({ preventScroll: true });
    scrollTo(0, 0);
    return { focusable: document.querySelectorAll('a[href],button:not(:disabled),input:not(:disabled):not([type=hidden]),select:not(:disabled),textarea:not(:disabled),[tabindex]:not([tabindex="-1"])').length };
  }
  if (mode === 'focus') {
    const st = window.__uiuxFocus, el = document.activeElement;
    if (!st || !el || el === document.body || el === document.documentElement || el.id === '__uiux-focus-start') return null;
    let index = st.seen.indexOf(el); const again = index >= 0; if (!again) index = st.seen.push(el) - 1;
    const b = st.base.get(el), r = el.getBoundingClientRect();
    // The previous element measured again now: an inner scroller (app shell) may have scrolled since, so its stored box is stale.
    const prev = st.last && st.last !== el && st.last.isConnected ? box(st.last) : null; st.last = el;
    // Share of 9 points inside the element (in the window) where a fixed or sticky bar is what is drawn on top. elementFromPoint skips
    // pointer-events:none layers (a full-screen toast container) and anything painted below the element (a z-index:-1 background).
    const bars = st.bars.filter(bar => !bar.contains(el) && !el.contains(bar) && visible(bar));
    let points = 0, hidden = 0;
    if (bars.length) for (const fx of [0.1, 0.5, 0.9]) for (const fy of [0.1, 0.5, 0.9]) {
      const x = r.left + r.width * fx, y = r.top + r.height * fy;
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
      points++;
      const top = document.elementFromPoint(x, y);
      if (top && !el.contains(top) && bars.some(bar => bar.contains(top))) hidden++;
    }
    const covered = points ? hidden / points : 0;
    return { index, again, selector: sel(el), text: name(el), box: box(el), prev, tabIndex: el.tabIndex, frame: el.localName === 'iframe',
      indicator: !b || b[0] !== look(el) || b[1] !== look(el.parentElement), covered: Math.round(covered * 100) / 100 };
  }
  if (mode === 'focus-end') { document.activeElement?.blur?.(); document.getElementById('__uiux-focus-start')?.remove(); scrollTo(0, 0); delete window.__uiuxFocus; return null; }

  // Names from the accessibility tree: capture.mjs marks elements with data-uiux-ax="<n>" and passes info[n] = { role, name }.
  // unnamed: a button, link, image or check control with an empty accessible name (WebAIM Million: empty links and buttons).
  // same-name: two or more buttons with the same name, or links with the same name going to different places (WCAG 2.4.4, 2.4.6).
  if (mode === 'ax') {
    const info = extra ?? [], unnamed = [], groups = new Map();
    for (const e of document.querySelectorAll('[data-uiux-ax]')) {
      const n = info[e.getAttribute('data-uiux-ax')]; e.removeAttribute('data-uiux-ax');
      if (!n || !visible(e)) continue;
      if (!n.name) { if (unnamed.length < LIMIT) unnamed.push({ kind: 'unnamed', role: n.role, selector: sel(e), html: e.outerHTML.slice(0, 120), box: box(e) }); continue; }
      const k = n.role + ' ' + n.name; (groups.get(k) ?? groups.set(k, []).get(k)).push(e);
    }
    const same = [];
    for (const [k, els] of groups) {
      const role = k.split(' ')[0], targets = new Set(els.map(e => (role === 'link' && e.href) || e)); // a link's target is its href; each button is its own
      if (els.length >= 2 && targets.size >= 2 && same.length < 20) same.push({ kind: 'same-name', role, name: k.slice(role.length + 1), count: els.length, selector: sel(els[0]), selectors: els.slice(0, 5).map(sel), box: box(els[0]) });
    }
    return [...unnamed, ...same];
  }

  // A data request made to fail (--fail): what the screen shows. 'error' = a 4xx/5xx answer, 'empty' = an empty list, 'data' = other JSON (no judgement).
  // generic-error: the error text is only "an error occurred" (no what, why or next step, usability.md L4/H9); internal-error: a stack,
  // SQL state or exception name on screen; silent-failure: nothing tells the user it failed; empty-silent: an empty list with no line
  // saying it is empty or what fills it (L3). The retry button, if any, gets data-uiux-retry so capture.mjs can press it.
  if (mode === 'failure') {
    const own = e => (e.innerText ?? '').trim().replace(/\s+/g, ' ');
    const shown = [...document.body.querySelectorAll('*')].filter(e => visible(e) && own(e));
    const leaf = re => shown.find(e => re.test(own(e)) && ![...e.children].some(c => visible(c) && re.test(own(c))));
    const ERR = /오류|에러|실패|문제가 발생|불러오지 못|error|failed|went wrong|unavailable/i;
    const GENERIC = /^(?:(?:일시적인\s*)?(?:오류|에러|문제)가\s*발생했습니다|알 수 없는 오류(?:가 발생했습니다)?|요청(?:에|이)\s*실패했습니다|실패했습니다|(?:an?\s+)?(?:unexpected\s+|unknown\s+)?error(?:\s+occurred|\s+has occurred)?|something went wrong)[.!。]?$/i;
    const INTERNAL = /SQLSTATE|\bException\b|Traceback|\bat [\w.$<>]+ \(|ECONNREFUSED|ORA-\d{5}|TypeError|ReferenceError|NullPointer|stack trace|Internal Server Error/i;
    const EMPTY = /없습니다|없어요|비어 ?있|0건|no (?:\w+ )?(?:yet|found|results|items|data)|nothing (?:here|yet|found)|empty/i;
    const issues = [];
    if (extra === 'error') {
      const err = shown.find(e => e.matches('[role=alert],[aria-live]') && ERR.test(own(e))) ?? leaf(ERR);
      const inside = leaf(INTERNAL);
      if (inside) issues.push({ kind: 'internal-error', selector: sel(inside), text: own(inside).slice(0, 80), box: box(inside) });
      if (!err && !inside) issues.push({ kind: 'silent-failure', selector: 'body', text: '' });
      else if (err && GENERIC.test(own(err))) issues.push({ kind: 'generic-error', selector: sel(err), text: own(err).slice(0, 80), box: box(err) });
    } else if (extra === 'empty' && !EMPTY.test(document.body.innerText)) issues.push({ kind: 'empty-silent', selector: 'body', text: '' });
    const RETRY = /다시\s*시도|재시도|다시\s*불러|새로\s*고침|retry|try again|reload|refresh/i;
    const retry = extra !== 'error' ? null : [...document.querySelectorAll('button,a[href],[role=button],input[type=button]')].find(e => visible(e) && RETRY.test(name(e)));
    if (retry) retry.setAttribute('data-uiux-retry', '');
    return { issues, retry: retry ? { selector: sel(retry), text: name(retry) } : null };
  }

  // 1. Text contrast (WCAG 1.4.3). Disabled controls are exempt and skipped.
  const groups = new Map(), unknown = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode: n => n.nodeValue.trim() ? 1 : 2 });
  const seen = new Set();
  for (let n; (n = walker.nextNode());) {
    const el = n.parentElement; if (!el || seen.has(el)) continue; seen.add(el);
    if (!visible(el) || el.closest(':disabled,[aria-disabled="true"],[hidden],script,style,noscript')) continue;
    const s = getComputedStyle(el); const size = parseFloat(s.fontSize); if (!size) continue;
    const bg = background(el);
    if (!bg) { if (unknown.length < 15) unknown.push({ selector: sel(el), text: text(el), box: box(el) }); continue; }
    const fg0 = rgba(s.color); const fg = over([...fg0.slice(0, 3), fg0[3] * opacity(el)], bg);
    const weight = Number(s.fontWeight) || 400;
    const large = size >= 24 || (size >= 18.66 && weight >= 700);
    const need = large ? 3 : 4.5; const r = ratio(fg, bg);
    if (r >= need) continue;
    const key = `${hex(fg)}|${hex(bg)}|${size}|${weight}`;
    const g = groups.get(key) ?? { fg: hex(fg), bg: hex(bg), fontSize: size, fontWeight: weight, ratio: Math.round(r * 100) / 100, need, count: 0, samples: [] };
    g.count++; if (g.samples.length < 3) g.samples.push({ selector: sel(el), text: text(el), box: box(el) });
    groups.set(key, g);
  }
  const contrast = [...groups.values()].sort((a, b) => a.ratio - b.ratio).slice(0, LIMIT);

  // 2. Target size (WCAG 2.5.8 AA = 24x24 unless spaced; 44x44 advisory on narrow screens). Inline links in text are exempt.
  const INTERACTIVE = 'a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=link],[role=tab],[role=checkbox],[role=radio],[role=switch],[role=menuitem],[tabindex]:not([tabindex="-1"])';
  const targets = []; let advisory = 0;
  for (const el of document.querySelectorAll(INTERACTIVE)) {
    if (!visible(el) || el.matches(':disabled')) continue;
    // Visually hidden until focused (sr-only skip link: 1x1 or off screen) is not a target to tap.
    const r = el.getBoundingClientRect();
    if (el !== document.activeElement && (r.width <= 1 || r.height <= 1 || r.right <= 0 || r.bottom + scrollY <= 0)) continue;
    const s = getComputedStyle(el);
    if (el.tagName === 'A' && s.display === 'inline' && (el.parentElement?.innerText.trim().length ?? 0) > (el.innerText.trim().length + 2)) continue;
    const b = box(el);
    if (b.w < 24 || b.h < 24) { if (targets.length < LIMIT) targets.push({ selector: sel(el), text: name(el), box: b }); }
    else if (innerWidth <= 480 && (b.w < 44 || b.h < 44)) advisory++;
  }

  // 3. Horizontal overflow of the page and the outermost elements that cause it.
  const docW = document.documentElement.clientWidth;
  const clipsX = e => { for (let p = e.parentElement; p && p !== document.documentElement; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o !== 'visible') return true; } return false; };
  const offenders = [];
  for (const el of document.body.querySelectorAll('*')) {
    if (offenders.length >= 20) break;
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.right > docW + 1 && !clipsX(el) && !offenders.some(o => o.el.contains(el))) offenders.push({ el, selector: sel(el), right: Math.round(r.right), box: box(el) });
  }

  // 4. Clipped, truncated or hidden-scroll content.
  const clipped = [];
  for (const el of document.body.querySelectorAll('*')) {
    if (clipped.length >= LIMIT) break;
    if (!visible(el)) continue;
    const s = getComputedStyle(el);
    if (el.clientWidth <= 1 || el.clientHeight <= 1) continue; // visually-hidden (sr-only) text is clipped on purpose
    const xOver = el.scrollWidth > el.clientWidth + 1, yOver = el.scrollHeight > el.clientHeight + 1;
    if (!xOver && !yOver) continue;
    const ox = s.overflowX, oy = s.overflowY;
    let kind = null;
    if (s.textOverflow === 'ellipsis' && xOver && ox !== 'visible') kind = 'ellipsis';
    else if (s.webkitLineClamp && s.webkitLineClamp !== 'none' && yOver) kind = 'line-clamp';
    else if (xOver && /auto|scroll/.test(ox)) kind = 'scroll-x';
    else if (xOver && /hidden|clip/.test(ox)) kind = 'clipped-x';
    else if (yOver && /hidden|clip/.test(oy) && el.innerText?.trim()) kind = 'clipped-y';
    else if (xOver && ox === 'visible' && s.whiteSpace.includes('nowrap') && el.innerText?.trim()) kind = 'text-overflows-box';
    if (!kind) continue;
    const item = { kind, selector: sel(el), text: text(el), box: box(el), scroll: [el.scrollWidth, el.clientWidth] };
    if (kind === 'scroll-x') {
      const cr = el.getBoundingClientRect();
      item.scrollbarHidden = s.scrollbarWidth === 'none' || el.offsetHeight - el.clientHeight === 0;
      item.cutChildren = [...el.children].filter(c => { const r = c.getBoundingClientRect(); return r.width > 0 && ((r.left < cr.left - 1 && r.right > cr.left + 1) || (r.right > cr.right + 1 && r.left < cr.right - 1)); }).map(text).slice(0, 4);
    }
    clipped.push(item);
  }

  // aria-disabled controls stay focusable and clickable; skipped by the contrast check, so list them for a state-clarity look.
  const ariaDisabled = [...document.querySelectorAll('button[aria-disabled="true"],a[aria-disabled="true"],[role=button][aria-disabled="true"]')].filter(visible).slice(0, 20).map(el => ({ selector: sel(el), text: name(el), box: box(el) }));
  const brokenImages = [...document.images].filter(i => i.complete && i.naturalWidth === 0 && visible(i)).map(i => ({ src: i.currentSrc || i.src, selector: sel(i), box: box(i) }));

  // 5. Alignment (design-quality.md §2.2), differences over 2 px: table caption vs header text, badge or icon vs the text beside it,
  // horizontal choices vs the grid columns above, helper-line indent across options of one group.
  // Repeated rows give one item per kind + selector with a count; each kind has its own cap so one noisy kind cannot hide the others.
  const TOL = 2, align = [], perKind = {};
  const add = o => {
    const same = align.find(a => a.kind === o.kind && a.selector === o.selector);
    if (same) same.count++;
    else if ((perKind[o.kind] = (perKind[o.kind] ?? 0) + 1) <= 15) align.push({ ...o, count: 1 });
  };
  const words = e => (e.innerText ?? e.textContent ?? '').trim(); // svg children have no innerText
  const firstText = el => { const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: n => n.nodeValue.trim() && visible(n.parentElement) ? 1 : 2 }); return w.nextNode(); };
  const textRect = node => { const t = node?.nodeType === 3 ? node : node && firstText(node); if (!t) return null; const rg = document.createRange(); rg.selectNodeContents(t); return [...rg.getClientRects()].find(r => r.width > 0) ?? null; };
  for (const t of document.querySelectorAll('table')) {
    // Content start of the first header cell: its text, else its first control (a select-all checkbox), else the padding edge.
    const th = t.querySelector('thead th, tr:first-child > th, tr:first-child > td');
    if (!th || !visible(t)) continue;
    const ctl = [...th.querySelectorAll('*')].find(visible);
    const head = textRect(th) ?? ctl?.getBoundingClientRect() ?? { left: th.getBoundingClientRect().left + parseFloat(getComputedStyle(th).paddingLeft) };
    let cap = t.caption && visible(t.caption) ? t.caption : null;
    for (let h = t, i = 0; !cap && h && h !== document.body && i < 4; h = h.parentElement, i++) {
      let p = h.previousElementSibling; while (p && !visible(p)) p = p.previousElementSibling;
      if (p) { cap = p; break; }
    }
    const c = cap && textRect(cap); if (!c) continue;
    const gap = Math.round(th.getBoundingClientRect().top - c.bottom);
    if (gap < 0 || gap > 64) continue; // too far to be this table's caption
    const dx = Math.round(c.left - head.left);
    if (Math.abs(dx) > TOL) add({ kind: 'caption-table', selector: sel(cap), text: text(cap), dx, gap, box: box(cap) });
  }
  for (const el of document.body.querySelectorAll('*')) {
    const b = el.getBoundingClientRect();
    if (b.width < 8 || b.height < 8 || b.width > 48 || b.height > 48 || !visible(el)) continue;
    const s = getComputedStyle(el);
    const badge = el.localName === 'svg' || el.localName === 'img' || (parseFloat(s.borderTopLeftRadius) >= b.height / 2 - 1 && (rgba(s.backgroundColor)[3] > 0 || parseFloat(s.borderTopWidth) > 0) && words(el).length <= 3);
    if (!badge) continue;
    let n = el.nextSibling; while (n && n.nodeType === 3 && !n.nodeValue.trim()) n = n.nextSibling;
    const line = n && (n.nodeType === 3 || (n.nodeType === 1 && visible(n))) && textRect(n);
    if (!line || line.left < b.right - 1 || line.left - b.right > 24) continue; // the text right after it on the same row
    // Text of several lines beside it (avatar + name and email): centre on the whole block, not its first line.
    const nb = n.nodeType === 1 ? n.getBoundingClientRect() : null;
    // An icon may centre on the first line or on the whole block (name + description): either is aligned, report the nearer miss.
    const mid = r => Math.round((r.top + r.bottom) / 2 - (b.top + b.bottom) / 2);
    const dy = nb && nb.height > (line.bottom - line.top) * 1.8 ? [mid(line), mid(nb)].sort((x, y) => Math.abs(x) - Math.abs(y))[0] : mid(line);
    if (Math.abs(dy) > TOL && Math.abs(dy) < b.height) add({ kind: 'badge-text', selector: sel(el), text: text(n.nodeType === 1 ? n : el.parentElement), dy, box: box(el) });
  }
  const RADIO = 'input[type=radio],[role=radio]', choiceGroups = new Map();
  for (const r of document.querySelectorAll(RADIO)) {
    const key = r.name ? 'n:' + r.name : r.closest('[role=radiogroup]') ?? r.parentElement?.parentElement;
    let opt = r; while (opt.parentElement && opt.parentElement !== document.body && opt.parentElement.querySelectorAll(RADIO).length === 1) opt = opt.parentElement;
    if (visible(opt)) (choiceGroups.get(key) ?? choiceGroups.set(key, []).get(key)).push(opt);
  }
  const grid2 = e => visible(e) && getComputedStyle(e).display.includes('grid') && getComputedStyle(e).gridTemplateColumns.split(' ').length >= 2;
  for (const opts of choiceGroups.values()) {
    if (opts.length < 2) continue;
    const rs = opts.map(o => o.getBoundingClientRect());
    if (rs.every(r => Math.abs(r.top - rs[0].top) <= 4)) { // laid out in a row
      let g = null;
      for (let h = opts[0].parentElement, i = 0; !g && h && h !== document.body && i < 4; h = h.parentElement, i++) {
        let p = h.previousElementSibling; while (p && !visible(p)) p = p.previousElementSibling;
        if (p) g = grid2(p) ? p : [...p.querySelectorAll('*')].reverse().find(grid2) ?? null;
      }
      const gr = g?.getBoundingClientRect();
      if (gr && rs[0].top - gr.bottom <= 80) {
        const cols = [...new Set([...g.children].filter(visible).map(c => Math.round(c.getBoundingClientRect().left)))];
        const dx = Math.round(rs[0].left) - cols.reduce((a, c) => Math.abs(c - rs[0].left) < Math.abs(a - rs[0].left) ? c : a, cols[0]);
        if (Math.abs(dx) > TOL) add({ kind: 'choices-grid', selector: sel(opts[0].parentElement), text: text(opts[0]), dx, columns: cols, box: box(opts[0]) });
      }
    }
    const helpers = opts.map(o => {
      const main = textRect(o); if (!main) return null;
      const h = [...o.querySelectorAll('*')].find(e => !e.children.length && visible(e) && words(e) && e.getBoundingClientRect().top >= main.bottom - 1);
      const hr = h && textRect(h); return hr ? { el: h, left: Math.round(hr.left - o.getBoundingClientRect().left) } : null;
    }).filter(Boolean);
    if (helpers.length >= 2) {
      const ls = helpers.map(h => h.left), dx = Math.max(...ls) - Math.min(...ls);
      if (dx > TOL) add({ kind: 'helper-indent', selector: sel(helpers[0].el), text: text(helpers[0].el), dx, indents: ls, box: box(helpers[0].el) });
    }
  }

  // Clickable rows (cursor: pointer) that also hold a button or link: often the same action twice (usability.md D2). Candidates, one per row selector.
  const rowMap = new Map();
  for (const row of document.querySelectorAll('tr,[role=row],li')) {
    if (rowMap.size >= 20) break;
    if (!visible(row) || getComputedStyle(row).cursor !== 'pointer' || getComputedStyle(row.parentElement ?? row).cursor === 'pointer') continue;
    const inner = [...row.querySelectorAll('a[href],button,[role=button],[role=link]')].filter(visible);
    if (!inner.length) continue;
    const ib = inner[0].getBoundingClientRect(), rb = row.getBoundingClientRect();
    if (inner.length === 1 && (words(inner[0]) === words(row) || ib.width * ib.height >= rb.width * rb.height * 0.8)) continue; // the link is the row (menu item, page number)
    const k = sel(row), e = rowMap.get(k);
    if (e) e.rows++; else rowMap.set(k, { selector: k, rows: 1, text: text(row), actions: inner.slice(0, 3).map(name), box: box(inner[0]) });
  }

  // 6. Form fields (checklist.md §12). A visible label is a <label> or aria-labelledby with text, or text right above or before the field.
  // placeholder-only: the hint is the only label (it vanishes on typing; Baymard). label-not-linked: text is there but not tied to the field
  // (WCAG 1.3.1, 4.1.2). no-label: nothing names it. required-unmarked: a required field without the mark the form's other required fields have.
  // auth-autocomplete-off / paste-blocked: password managers and pasting stopped on a login field (WCAG 3.3.8). A lone search box is exempt.
  const FIELD = 'input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=submit]):not([type=button]):not([type=reset]):not([type=image]):not([type=search]):not([type=range]):not([type=color]):not([type=file]),select,textarea';
  const formFields = [], requiredByForm = new Map();
  const near = el => {
    const r = el.getBoundingClientRect();
    for (let h = el, i = 0; h && h !== document.body && i < 3; h = h.parentElement, i++) {
      let p = h.previousElementSibling; while (p && !visible(p)) p = p.previousElementSibling;
      if (!p) continue;
      const q = p.getBoundingClientRect();
      if (p.matches(FIELD) || p.querySelector(FIELD)) return null; // the previous thing is another field: no text of its own
      if (words(p) && q.bottom <= r.top + r.height && r.top - q.bottom <= 48) return words(p);
      return null;
    }
    return null;
  };
  for (const el of document.querySelectorAll(FIELD)) {
    if (formFields.length >= LIMIT) break;
    if (!visible(el) || el.matches(':disabled') || el.closest('[role=search]') || el.getAttribute('role') === 'searchbox') continue;
    const linked = [...(el.labels || [])].map(l => words(l)).join(' ').trim() || ids(el).trim();
    const nearby = linked ? '' : near(el);
    const named = linked || el.getAttribute('aria-label') || el.getAttribute('title');
    const ph = el.getAttribute('placeholder');
    const item = k => formFields.push({ kind: k, selector: sel(el), text: (linked || nearby || ph || el.getAttribute('aria-label') || '').slice(0, 60), box: box(el) });
    if (!linked && !nearby && ph) item('placeholder-only');
    else if (!linked && nearby && !named) item('label-not-linked');
    else if (!named && !nearby && !ph) item('no-label');
    if (el.type === 'password' && el.getAttribute('autocomplete') === 'off') item('auth-autocomplete-off');
    if (/password|one-time-code/.test(el.type + ' ' + (el.getAttribute('autocomplete') || '')) && /preventDefault|return\s+false/.test(el.getAttribute('onpaste') || '')) item('paste-blocked');
    if (el.required || el.getAttribute('aria-required') === 'true') {
      // A mark added in CSS (label::after { content: '*' }) is not in innerText.
      const pseudo = [...(el.labels || [])].flatMap(l => ['::before', '::after'].map(p => getComputedStyle(l, p).content)).filter(c => c && c !== 'none' && c !== 'normal').join(' ');
      const key = el.form ?? document, label = (linked || nearby || '') + ' ' + pseudo;
      (requiredByForm.get(key) ?? requiredByForm.set(key, []).get(key)).push({ el, marked: /[*＊]|필수|required/i.test(label) });
    }
  }
  for (const list of requiredByForm.values())
    if (list.some(x => x.marked)) for (const x of list.filter(x => !x.marked)) formFields.push({ kind: 'required-unmarked', selector: sel(x.el), text: name(x.el), box: box(x.el) });

  // 7. Mouse-only controls (WCAG 2.1.1): cursor: pointer on something that is not focusable and holds nothing focusable (a div with onclick).
  // One item per outermost element; rows that hold a button are rowActions instead.
  const pointerOnly = [];
  for (const el of document.body.querySelectorAll('*')) {
    if (pointerOnly.length >= 20) break;
    if (getComputedStyle(el).cursor !== 'pointer' || getComputedStyle(el.parentElement).cursor === 'pointer' || !visible(el)) continue;
    if (el.closest(INTERACTIVE + ',label,[contenteditable]') || el.querySelector(INTERACTIVE + ',label')) continue;
    pointerOnly.push({ selector: sel(el), text: text(el), box: box(el) });
  }

  // 8. Layout shift while loading (CLS, web.dev): capture.mjs records layout-shift entries from the first paint in window.__uiuxShifts and freezes
  // the list before its own CSS goes in. CLS = the largest session window (shifts under 1 s apart, window up to 5 s). null when run by hand.
  let cls = null;
  if (Array.isArray(window.__uiuxShifts)) {
    const list = window.__uiuxShifts.slice(0, window.__uiuxShiftsEnd ?? Infinity), by = new Map();
    let best = 0, cur = 0, start = -1e9, prev = -1e9;
    for (const s of list) {
      if (s.t - prev > 1000 || s.t - start > 5000) { cur = 0; start = s.t; }
      cur += s.v; prev = s.t; best = Math.max(best, cur);
      for (const n of s.nodes) if (n?.nodeType === 1 && n.isConnected) by.set(n, (by.get(n) ?? 0) + s.v);
    }
    cls = { score: Math.round(best * 1000) / 1000, shifts: list.length,
      sources: [...by].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([n, v]) => ({ selector: sel(n), text: text(n), value: Math.round(v * 1000) / 1000, box: box(n) })) };
  }

  const marks = markList.map(({ id, selector }) => {
    let els = []; try { els = [...document.querySelectorAll(selector)].filter(visible).slice(0, 20); } catch {}
    return { id, selector, box: els[0] ? box(els[0]) : null, boxes: els.map(box) };
  });

  return {
    docWidth: document.documentElement.scrollWidth, docHeight: document.documentElement.scrollHeight,
    lang: document.documentElement.lang || null,
    contrast, contrastUnknown: unknown, targets, targetsAdvisory: advisory,
    overflow: { page: document.documentElement.scrollWidth > docW, offenders: offenders.map(({ el, ...o }) => o) },
    clipped, ariaDisabled, brokenImages, align, rowActions: [...rowMap.values()], formFields, pointerOnly, cls, marks,
  };
}
