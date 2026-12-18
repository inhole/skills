# What "better" means

Concrete checks for improve and build modes. `checklist.md` holds the WCAG numbers; this file holds design quality. Each item is checkable on code or on a screenshot, so it can become a finding with evidence.

## 1. Design system inventory (do this first)

Search before building or changing anything:

- Tokens: CSS custom properties (`:root { --…}`), `tailwind.config.*` / `@theme`, theme objects (`theme.ts`, `tokens.*`), SCSS variables.
- Scales: spacing (4/8 px steps or the project's), type sizes and weights, radius, shadow, z-index.
- Components: grep the components folder for Button, Input, Select, Card, Dialog/Modal, Tabs, Table, Badge, Toast, EmptyState, Skeleton/Spinner, ErrorState. Note their size/variant props.
- Most-used values on the target screen when there are no tokens.
- Drift: hard-coded hex or px that match a token, one-off components that duplicate a shared one.

## 2. Quality checklist

### 2.1 Hierarchy at a glance
- One clear primary action per view; secondary actions look secondary (variant, not just colour).
- Page title → section titles → body: sizes and weights step down using the type scale, at most 3–4 sizes on one screen.
- The most important number or status is the most visible thing in its block.
- On arrival one next action is visible, and after finishing the next step is (usability.md L3). Every column and field earns its place (D2).

### 2.2 Spacing and alignment
- All gaps come from the spacing scale; related items closer than unrelated ones (group by proximity).
- Same kind of element, same spacing everywhere on the screen (card padding, list row height, form field gap).
- Left edges line up; numbers right-aligned in tables; labels and inputs aligned the same way across a form.
- Measure alignment, do not eyeball it (`metrics.json` `align`, differences over 2 px; on a screen the script cannot reach, compare `getBoundingClientRect()` of the text):
  - **Table caption** ("4 campaigns" above a table): its text starts at the same x as the header text and sits at the same gap above the table as the screen's other captions (`caption-table`, `dx`, `gap`).
  - **Badge or icon beside text** (a numbered step circle and its title, an icon in a button): their vertical centres match (`badge-text`, `dy`).
  - **Horizontal choices** (a row of radios or chips under a two-column form grid): the first option starts at a grid column's x (`choices-grid`, `dx`).
  - **Helper lines under options**: the same indent under every option of the group (`helper-indent`, `dx`).

### 2.3 Typography
- Body ≥16px on phones, nothing to read under 12px, line-height 1.4–1.6, lines ≤ ~80 characters (checklist §3).
- Korean / CJK text: `word-break: keep-all` so words do not split mid-syllable-block; `overflow-wrap: anywhere` (or `break-word`) for long URLs, IDs and emails; `text-wrap: balance` on short headings, `pretty` on paragraphs.
- Truncation (`ellipsis`, `line-clamp`) only with a way to read the full text (title, tooltip, detail page).

### 2.4 Colour and contrast
- Colours come from tokens; meaning (error, success, warning) uses the semantic token, not a raw hue.
- Text 4.5:1, large text and meaningful UI 3:1 (checklist §1). Colour is never the only signal: add icon or text.

### 2.5 Controls and states
- Every button and input has default, hover, focus-visible, active, disabled and (if async) loading states that look distinct.
- Touch targets ≥24px (AA), primary actions ≥44px on phones, ≥8px apart.
- Form errors next to the field, in words, plus a summary for long forms; the submit button does not just stay silently disabled.

### 2.6 Content states
- Every async block: loading (skeleton matching the final layout, not a page-wide spinner), empty (what it is, why empty, the next action), error (what happened, retry or next step).
- Long content: very long name, 0 and 9,999,999 values, a 10-digit amount (D1), more than 10 rounds or steps (catches string sort, D3), portrait and landscape images (D4), missing image, missing optional field ("—", not "null" or blank space).

### 2.7 Responsive
- No horizontal page scroll at 390 (ideally 320). Multi-column layouts stack; tables become cards or scroll inside a container with a cue.
- Fixed bars respect `env(safe-area-inset-bottom)`; sticky headers do not cover focused elements.
- Flex/grid children that hold text get `min-width: 0` so they shrink instead of overflowing.

### 2.8 Accessibility basics
- Semantic elements (`button`, `a`, `label`, headings in order), visible focus ring, icon-only buttons have an accessible name, dialogs trap and return focus.

## 3. Common improvement patterns

| Symptom | Usual cause | Fix |
|---|---|---|
| Screen feels cramped or messy | Random gaps (5, 7, 13px) | Snap to the spacing scale; larger gap between groups than inside them |
| Everything looks equally important | Same size/weight everywhere, several solid buttons | One primary button, others secondary/ghost; step headings down the type scale |
| Mobile page scrolls sideways | Fixed width, long unbroken string, flex child without `min-width: 0` | `max-width: 100%`, `overflow-wrap: anywhere`, `min-width: 0` |
| Korean text breaks mid-word | Default `word-break` | `word-break: keep-all` (keep `overflow-wrap` for long tokens) |
| Small "Edit / Delete" text links in rows | Text-only buttons ~18px high | Shared button `size="sm"` or `min-height: 44px` with padding |
| Blank area while loading | No loading state | Skeleton shaped like the final content |
| "No data" or empty table | No empty state | Shared EmptyState: message + next action |
| Grey text hard to read | Light grey token on grey panel | Next darker text token; check with `contrast.mjs` on every background |
| Hand-made button/input differs from the rest | Local styles instead of shared component | Replace with the shared component and its variant |
| Numbers jump while updating | Proportional digits | `font-variant-numeric: tabular-nums` |

## Build mode: new screen or component

1. Inventory (§1). Compose from existing components; if one almost fits, use a variant or prop it already has. A new shared component or token is a *large* change: plan it and ask.
2. Lay out with the spacing and type scales; one primary action.
3. Write all states up front: loading, empty, error, disabled, long content, phone width.
4. Mockup first: a new screen gets its options from the `design-mockup` skill; once one is picked, its handoff (implementation bar) is the input of this build. If the screen also changes an API, stored data, permissions or a money calculation, that change gets an `artifact` report spec. A visible change to an existing screen uses the canvas kind (improve.md §3 step 5).
5. Run review mode (steps 1–3, task walk on the screen's main task, D1–D6) on the result and give the screen verdicts before calling it done.
