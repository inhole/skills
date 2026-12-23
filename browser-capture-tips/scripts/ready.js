// Ready-to-shoot check, run in the page: one function expression with no imports, so any browser tool can evaluate it.
// ego-browser: await page.evaluate(`window.__captureReady = ${READY}`);
//              await page.waitForFunction(() => window.__captureReady().ready, undefined, { timeout: 10000 });
// Returns { ready, waiting: [what is not ready yet], broken: [images that failed: counted as loaded, say so in the report],
//           frames: [{ rect: "x,y,w,h" in the window, seen: false when it is another origin: its inside cannot be checked }] }.
// Same-origin frames are checked inside as well, nested ones too. After the shot give the rects to check-shot.mjs --frames.
// It does not wait for a layer to appear: after a click, wait for the opened element first (page.waitForSelector).
// Lazy pictures are switched to eager and waited for even below the window (as Argos does), so a long capture needs one run.
// Pictures a script loads on scroll (IntersectionObserver, data-src) are not: for those run it again after enlarging the window.
// A hidden tab draws no frames (the shot hangs): it is reported as `hidden tab`; bring the tab to front (SKILL.md order 0).
() => {
  const waiting = [], broken = [], frames = [];
  if (document.visibilityState === 'hidden') waiting.push('hidden tab');
  const name = el => el.id ? '#' + el.id : el.tagName.toLowerCase() + (el.classList[0] ? '.' + el.classList[0] : '');
  const seen = el => { const v = el.ownerDocument.defaultView, s = v.getComputedStyle(el), r = el.getBoundingClientRect();
    return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < v.innerHeight && r.right > 0 && r.left < v.innerWidth; };
  // One document; `inFrame` prefixes what is reported, `shown` is false for a frame outside the window (its loading states do not matter yet).
  const look = (doc, inFrame, shown) => {
    const wait = t => waiting.push(inFrame + t);
    // 1. Web fonts: until they load, text is drawn in a fallback font with other widths (other wrapping and clipping).
    if (doc.fonts && doc.fonts.status !== 'loaded') wait('fonts');
    // 2. Pictures, below the window too: lazy ones are made eager first. A failed picture is "loaded" (Argos does the same) but listed.
    for (const img of doc.images) {
      if (img.loading === 'lazy') img.loading = 'eager';
      if (img.decoding !== 'sync') img.decoding = 'sync';
      const r = img.getBoundingClientRect();
      if (!img.complete) wait('img ' + (img.currentSrc || img.src).slice(-60));
      else if (!img.naturalWidth && r.width > 0 && r.height > 0) broken.push(inFrame + (img.currentSrc || img.src).slice(-60));
    }
    // 3. Loading states: aria-busy, progress bars without a value (a bar with aria-valuenow is a progress display, not loading), skeletons and spinners in the window.
    for (const el of doc.querySelectorAll('[aria-busy=true],[role=progressbar]:not([aria-valuenow]),[class*=skeleton i],[class*=spinner i],[class*=shimmer i]'))
      if (shown && seen(el)) wait('busy ' + name(el));
    // 4. Open layers (dialog, menu, list, tooltip, popover): animations ended and fully opaque, ancestors included (JS fades too).
    for (const el of doc.querySelectorAll('[role=dialog],[role=alertdialog],[role=menu],[role=listbox],[role=tooltip],[popover]')) {
      if (!shown || !seen(el)) continue;
      if (el.getAnimations({ subtree: true }).some(a => a.playState === 'running')) { wait('animating ' + name(el)); continue; }
      let o = 1; for (let p = el; p && p.nodeType === 1; p = p.parentElement) o *= Number(getComputedStyle(p).opacity);
      // 0 is a closed layer kept in the page (CSS hover tooltip) only once it stays 0 for 200ms: a JS fade starts at 0 on its first frame.
      const zero = (window.__captureZero ??= new WeakMap());
      if (o > 0 && o < 1) { zero.delete(el); wait('opacity ' + name(el)); }
      else if (o === 0) { if (!zero.has(el)) zero.set(el, performance.now()); if (performance.now() - zero.get(el) < 200) wait('opacity 0 ' + name(el)); }
    }
    // 5. Frames. The page's load event does not cover a frame filled later: an empty blank document is still on its way.
    // shortcut: a frame moving from one page to another looks ready until the new page arrives; wait for that page yourself.
    for (const f of doc.querySelectorAll('iframe,frame')) {
      const r = f.getBoundingClientRect(), v = doc.defaultView;
      if (r.width <= 1 || r.height <= 1 || v.getComputedStyle(f).visibility === 'hidden') continue;
      if (f.loading === 'lazy') f.loading = 'eager';
      let d = null; try { d = f.contentDocument; } catch {}
      if (!inFrame) frames.push({ rect: [r.x, r.y, r.width, r.height].map(Math.round).join(), seen: !!d });
      if (!d) continue;
      const at = `${inFrame}frame ${name(f)}: `, inView = shown && seen(f);
      if (d.readyState !== 'complete' || (d.URL === 'about:blank' && !d.body?.childNodes.length)) { waiting.push(at + 'loading'); continue; }
      // freeze.js works on the top page only, so motion that ends by itself is waited for here (endless and scroll-driven motion is not).
      if (inView && d.getAnimations().some(a => a.playState === 'running' && Number.isFinite(a.effect?.getComputedTiming().endTime) && a.effect.target && seen(a.effect.target))) waiting.push(at + 'animating');
      look(d, at, inView);
    }
  };
  look(document, '', true);
  return { ready: waiting.length === 0, waiting, broken, frames };
}
