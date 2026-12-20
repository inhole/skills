// Turn the keyboard walk capture.mjs records (one measure.js 'focus' result per Tab press) into findings for metrics.json `focus`.
// Pure function, no browser: selftest.mjs checks it with made-up steps.
// reached: 'end' (focus left the page), 'wrapped' (back to the first element), 'trap' (a loop that never comes back to the start, WCAG 2.1.2),
// 'limit' (stopped after --tabs presses), 'none' (nothing took focus).
export function focusFindings(steps, { limit = 40 } = {}) {
  const items = [], order = [];
  const add = (kind, s, extra = {}) => { if (!items.some(i => i.kind === kind && i.selector === s.selector)) items.push({ kind, selector: s.selector, text: s.text, box: s.box, ...extra }); };
  let reached = steps.length ? 'limit' : 'none';
  for (const [k, s] of steps.entries()) {
    if (s === null) { reached = k === 0 ? 'none' : 'end'; break; }
    if (s.again) {
      reached = s.index === 0 ? 'wrapped' : 'trap';
      if (reached === 'trap') add('trap', s, { loop: steps.slice(steps.findIndex(x => x?.index === s.index), k).map(x => x.text || x.selector) });
      break;
    }
    order.push(s.text || s.selector);
    if (s.frame) continue; // focus went into an iframe: its own page, not judged here
    if (!s.indicator) add('no-indicator', s);
    if (s.covered >= 0.5) add('obscured', s, { covered: s.covered });
    if (s.tabIndex > 0) add('positive-tabindex', s, { tabIndex: s.tabIndex });
    // A jump back up within the same column (x ranges overlap): reading order is broken. Sidebar → main content is a new column, not a jump.
    // Compare with the previous element as measured at this press (`prev`), not its stored box: an inner scroller may have moved it.
    const p = steps[k - 1], pb = s.prev ?? p?.box;
    if (p && !p.again && pb && s.box && s.box.y + s.box.h <= pb.y - 8 && s.box.x < pb.x + pb.w && pb.x < s.box.x + s.box.w) add('order', s, { after: p.text || p.selector });
  }
  if (reached === 'limit' && steps.length < limit) reached = 'end';
  return { steps: order.length, reached, sequence: order.slice(0, limit), items };
}
