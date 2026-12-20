// Freezes motion for a capture, run in the page after it loads (again after each page move). Like ui-ux-polish capture.mjs, plus hidden scrollbars.
// ego-browser: await page.evaluate(`(${FREEZE})()`). Pair it with CDP Emulation.setEmulatedMedia prefers-reduced-motion: reduce.
// CSS animations get duration 0 (not `animation:none`, which drops an element that fades in with fill-mode forwards back to opacity 0),
// so they land on their end state; running Web Animations are finished (infinite ones cancelled), as Playwright does.
// requestAnimationFrame code and animations started later are not stopped: the ready check (ready.js) still waits for them.
// Skip it when the motion itself is what the capture shows (a loading state mock-up).
() => {
  if (!document.getElementById('capture-freeze')) {
    const s = document.createElement('style');
    s.id = 'capture-freeze';
    s.textContent = '*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;animation-iteration-count:1!important;transition:none!important;caret-color:transparent!important;scrollbar-width:none!important}*::-webkit-scrollbar{display:none!important}';
    document.head.append(s);
  }
  for (const a of document.getAnimations()) try { a.effect?.getComputedTiming().iterations === Infinity ? a.cancel() : a.finish(); } catch {}
  return true;
}
