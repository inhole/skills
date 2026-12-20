// Ready-to-shoot check, run in the page: one function expression with no imports, so any browser tool can evaluate it.
// ego-browser: await page.evaluate(`window.__captureReady = ${READY}`);
//              await page.waitForFunction(() => window.__captureReady().ready, undefined, { timeout: 10000 });
// Returns { ready, waiting: [what is not ready yet], broken: [images that failed: counted as loaded, say so in the report] }.
// It does not wait for a layer to appear: after a click, wait for the opened element first (page.waitForSelector).
// Lazy pictures are switched to eager and waited for even below the window (as Argos does), so a long capture needs one run.
// Pictures a script loads on scroll (IntersectionObserver, data-src) are not: for those run it again after enlarging the window.
// A hidden tab draws no frames (the shot hangs): it is reported as `hidden tab`; bring the tab to front (SKILL.md order 0).
() => {
  const waiting = [], broken = [];
  if (document.visibilityState === 'hidden') waiting.push('hidden tab');
  const name = el => el.id ? '#' + el.id : el.tagName.toLowerCase() + (el.classList[0] ? '.' + el.classList[0] : '');
  const seen = el => { const s = getComputedStyle(el), r = el.getBoundingClientRect();
    return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; };
  // 1. Web fonts: until they load, text is drawn in a fallback font with other widths (other wrapping and clipping).
  if (document.fonts && document.fonts.status !== 'loaded') waiting.push('fonts');
  // 2. Pictures, below the window too: lazy ones are made eager first. A failed picture is "loaded" (Argos does the same) but listed.
  for (const img of document.images) {
    if (img.loading === 'lazy') img.loading = 'eager';
    if (img.decoding !== 'sync') img.decoding = 'sync';
    const r = img.getBoundingClientRect();
    if (!img.complete) waiting.push('img ' + (img.currentSrc || img.src).slice(-60));
    else if (!img.naturalWidth && r.width > 0 && r.height > 0) broken.push((img.currentSrc || img.src).slice(-60));
  }
  // 3. Loading states: aria-busy, progress bars without a value (a bar with aria-valuenow is a progress display, not loading), skeletons and spinners in the window.
  for (const el of document.querySelectorAll('[aria-busy=true],[role=progressbar]:not([aria-valuenow]),[class*=skeleton i],[class*=spinner i],[class*=shimmer i]'))
    if (seen(el)) waiting.push('busy ' + name(el));
  // 4. Open layers (dialog, menu, list, tooltip, popover): animations ended and fully opaque, ancestors included (JS fades too).
  for (const el of document.querySelectorAll('[role=dialog],[role=alertdialog],[role=menu],[role=listbox],[role=tooltip],[popover]')) {
    if (!seen(el)) continue;
    if (el.getAnimations({ subtree: true }).some(a => a.playState === 'running')) { waiting.push('animating ' + name(el)); continue; }
    let o = 1; for (let p = el; p && p.nodeType === 1; p = p.parentElement) o *= Number(getComputedStyle(p).opacity);
    // 0 is a closed layer kept in the page (CSS hover tooltip) only once it stays 0 for 200ms: a JS fade starts at 0 on its first frame.
    const zero = (window.__captureZero ??= new WeakMap());
    if (o > 0 && o < 1) { zero.delete(el); waiting.push('opacity ' + name(el)); }
    else if (o === 0) { if (!zero.has(el)) zero.set(el, performance.now()); if (performance.now() - zero.get(el) < 200) waiting.push('opacity 0 ' + name(el)); }
  }
  return { ready: waiting.length === 0, waiting, broken };
}
