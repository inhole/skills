# Supplementary checklist

Rules that `web-interface-guidelines.md` does not cover or covers without numbers. Use them in the code step (with token values) and the screen step (with measured values). Thresholds come from WCAG 2.2 AA unless marked as advice.

## 1. Contrast (WCAG 1.4.3, 1.4.11)

- Text: 4.5:1. Large text (≥24px, or ≥18.66px at weight ≥700): 3:1. A 16px bold label is *not* large.
- Non-text UI that carries meaning (input borders, icon buttons, selected-tab indicator, progress fill vs track, focus ring vs neighbours): 3:1.
- Disabled controls are exempt. An *enabled* control styled like a disabled one is a state-clarity defect, not an exemption.
- Placeholder text is text: 4.5:1 if it carries information.
- Compute, do not eyeball: `node scripts/contrast.mjs <fg> <bg>` with the token hex. Check every background the token sits on (page, card, grey panel), not only white.
- Semi-transparent text or `opacity` lowers the ratio; blend first.

## 2. Targets and touch (WCAG 2.5.8; advice)

- Interactive targets ≥24×24 CSS px, or spaced so a 24px circle on each does not overlap a neighbour. Inline links inside a sentence are exempt.
- Advice for touch screens: primary actions ≥44×44 and ≥8px apart.
- Text-only buttons ("View", "Edit") often measure ~15–20px high; pad them or set `min-height`.
- Hover-only affordances need a tap/keyboard path.

## 3. Typography (advice)

- Body text ≥16px on phones; nothing that must be read under 12px.
- Body line-height ~1.4–1.6; long lines ≤ ~80 characters.
- Numbers in columns, timers, prices: `font-variant-numeric: tabular-nums`.
- Headings: `text-wrap: balance`; avoid a single orphan word on narrow screens.
- Truncated text (`ellipsis`, `line-clamp`) needs another way to read the whole text (title, expand, detail page).

## 4. Layout at narrow widths

- No horizontal page scroll at 390px (and ideally 320px).
- A horizontal scroller with hidden scrollbar needs a cue: a partly visible next item, edge fade, or arrows. An item cut on the *left* edge at first paint usually means the scroller starts mid-way or the first item is too long.
- Fixed bottom UI (toasts, bars) with `viewport-fit=cover` needs `env(safe-area-inset-bottom)`.
- Sticky headers must not cover focused elements (WCAG 2.4.11).

## 5. State and feedback

- Selected tab, filter, page, open item: keep in the URL so back/reload/share restore it.
- Loading, empty and error states exist for every async block; errors offer retry or the next step, and look the same across the screen.
- Toasts stay long enough to read (≥4s, or pause on hover/focus); important messages are not toast-only.
- One primary (strongest) action per view; secondary actions look secondary.

## 6. CSS cascade defects (found on screenshots, confirmed in code)

- The same selector defined in two blocks merges both: e.g. a text glyph `›` plus a border-and-rotate chevron renders a broken icon. Run `node scripts/css-dupes.mjs <stylesheets>` and look at the "+adds" lines for the screen's stylesheets.
- `!important` chains, z-index stacking that hides menus, `overflow: hidden` on a parent that clips focus rings or dropdowns.

## 7. Locale: English-only rules

Find the page language first: the project file (`ui-polish.local.md`), else `<html lang>` (also `lang` in `metrics.json`). If it is not English (`ko`, `ja`, `zh`, …), **skip these rules entirely**: do not raise them as candidates or list them as false positives. Follow the project's own style guide instead.

English-only rules in `web-interface-guidelines.md` (the file stays unedited upstream text):
- Forms: "Placeholders end with `…`" (the example-pattern half still applies)
- Typography: `…` not `...`; curly quotes; "Loading…" endings
- Content & Copy: Title Case; numerals vs words; second person; `&` over "and"; active-voice examples

## 8. Do not

- Do not recommend a new palette, font, visual style or product "look". The project's design system is the authority; flag deviations *from it*.
- Do not report framework-architecture opinions (server vs client components, state libraries) as UI findings.
