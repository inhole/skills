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

Find the page language first: the project file (`ui-ux-polish.local.md`), else `<html lang>` (also `lang` in `metrics.json`). If it is not English (`ko`, `ja`, `zh`, …), **skip these rules entirely**: do not raise them as candidates or list them as false positives. Follow the project's own style guide instead.

English-only rules in `web-interface-guidelines.md` (the file stays unedited upstream text):
- Forms: "Placeholders end with `…`" (the example-pattern half still applies)
- Typography: `…` not `...`; curly quotes; "Loading…" endings
- Content & Copy: Title Case; numerals vs words; second person; `&` over "and"; active-voice examples

## 8. Do not

- Do not recommend a new palette, font, visual style or product "look". The project's design system is the authority; flag deviations *from it*.
- Do not report framework-architecture opinions (server vs client components, state libraries) as UI findings.

## 9. Motion (advice; reduced-motion, transform-only and interruptible are already in web-interface-guidelines.md)

- One shared set of duration/easing tokens; flag one-off values. Ease-out when entering, ease-in when leaving, linear only for constant progress or rotation.
- Exit shorter than enter (about 60–70%). Micro-interactions roughly 150–300 ms; anything over ~500 ms on a frequent action feels slow.
- Animate one or two key elements per view; motion shows cause and effect (where a panel came from, what was added), not decoration.
- Never block input during an animation; a rapid second change cancels the first and lands on the final state (no flicker, no stale state).
- Modals, sheets and menus open from their trigger; forward and back navigation keep a consistent direction.
- List entrances stagger about 30–50 ms per item, or not at all; content replaced in place crossfades.
- Elements fade fully or stay visible: nothing lingers semi-transparent (below ~0.2 opacity) or keeps a hit area while hidden.
- Loading feedback matches the wait: nothing for near-instant actions, spinner or skeleton for short waits, progress for long ones; no flashing indicator under ~300 ms.

## 10. Navigation

- Current location is visibly marked in the nav (weight, colour or indicator, not colour alone) and `aria-current="page"` is set.
- Nav items keep the same place and order on every page; tabs, sidebar and bottom bar are not mixed at the same level.
- Back restores the previous scroll position, filters and input; the stack is never reset or sent home unexpectedly.
- After a client-side route change, focus moves to the main content or page heading.
- Nav items have text labels (icon-only only with a tooltip and `aria-label`); bottom nav has at most 5 items and only top-level destinations.
- Primary flows do not live in modals; every modal or sheet has a visible close and closes on Esc.
- Destructive or account actions (delete, log out) sit apart from normal nav items.
- Hierarchies three or more levels deep show breadcrumbs; core navigation stays reachable from deep pages.
- An unavailable destination is explained (disabled with a reason) rather than silently hidden.

## 11. Charts and data

- Chart type fits the data: trend → line, comparison → bar, share → bar or a pie/donut with five or fewer slices.
- Series are told apart without colour alone (labels, patterns, markers); no red/green-only pairs; marks ≥3:1 against the background, text labels ≥4.5:1.
- Legend is visible next to the chart; axes have units and readable ticks that thin out at narrow widths; small datasets are labelled directly.
- Exact values are reachable on hover, tap and keyboard; interactive points have a usable target size.
- Loading uses a skeleton, empty data says so with a next step, failures show an error with retry: never a blank axis frame.
- Numbers, dates and currency use the page locale's formatting with consistent units and precision.
- A text summary or table alternative is available for screen readers; sortable tables set `aria-sort`.
- At phone width the chart reflows or simplifies (horizontal bars, fewer ticks) instead of overflowing; gridlines stay subtle.
