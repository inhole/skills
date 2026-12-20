// Freezes CSS motion for a capture, run in the page after it loads (again after each page move). Same values as ui-ux-polish capture.mjs.
// ego-browser: await page.evaluate(`(${FREEZE})()`). Pair it with CDP Emulation.setEmulatedMedia prefers-reduced-motion: reduce.
// JS animations (requestAnimationFrame, animation libraries) are not stopped by CSS: the ready check (ready.js) still waits for them.
// Skip it when the motion itself is what the capture shows (a loading state mock-up).
() => {
  if (document.getElementById('capture-freeze')) return false;
  const s = document.createElement('style');
  s.id = 'capture-freeze';
  s.textContent = '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important;scrollbar-width:none!important}*::-webkit-scrollbar{display:none!important}';
  document.head.append(s);
  return true;
}
