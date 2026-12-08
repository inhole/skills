# Improve mode: find, plan, fix, prove

Goal: the screen gets visibly and measurably better, within the project's design system, without breaking anything.

## 1. Scope

- Target screen(s) or component(s), URL(s), widths (default 1440 and 390), states to cover (default, empty, loading, error, long content, logged-in role).
- What "better" means to the user if they said it ("too cramped", "mobile is broken"). Their complaint goes first in the plan.
- Out of scope unless asked: copy rewrites, new features, data or API changes, other screens.

## 2. Design system inventory

Before changing anything, write a short inventory (5–10 lines, kept in the report) using design-quality.md §1: where tokens live, spacing and type scale, the shared components the screen should use (button, input, card, dialog, empty state, skeleton, toast), and any obvious drift on the target screen (hard-coded hex, one-off margins, a hand-rolled button next to the shared one).

## 3. Find and plan

1. Run review steps 1–3 (code, screen, verify) plus design-quality.md §2 on the target. Only confirmed or partial findings go forward.
2. Write the plan, one row per change, most severe first:

| # | Change | Why (finding / principle) | What the user will see | Files | Size |
|---|---|---|---|---|---|
| P1 | Use `Button` size `md` for the row actions | F3 target 18px < 24px | Bigger tap area, same look | `OrderRow.tsx:42` | small |

3. Approval. If the project has a change process (for example the `spec-driven-dev` skill or a ticket/spec rule), follow it: the plan is the spec's "change" section. Without one:
   - **Ask first** when any row is *large*: a shared component or token changes, layout structure moves, copy changes, a new component is needed, more than one screen changes, or behaviour changes (what a click does, what is shown to whom).
   - *Small* rows (class, spacing, token swap, missing state, `min-height`, wrap rules inside the target screen) may go ahead; list them in the report.
   - Never mix a large row into a batch of small ones to skip the question.

## 4. Before capture

Capture the current state before editing, with the same widths and states you will capture after (screen-step.md):

```bash
node scripts/capture.mjs <url> --out <dir>/before [--setup …] [--before-goto stub-empty-state.mjs]
```

Run one capture per state that matters (default, empty, error, long content); stub data with a `--before-goto` init script or the app's fixtures so the same state comes back after the fix. If the app is already edited, run the base commit on another port and capture that.

## 5. Fix

- One plan row → one focused edit. Reuse tokens and components from the inventory; delete one-off values instead of adding more.
- Fix the cause, not the symptom: a missing `min-width: 0` rather than a fixed width; the shared component's size prop rather than a local override.
- Every async block you touch gets loading, empty and error states (design-quality.md §2.6).
- Do not change copy meaning, data, routes or analytics hooks.

## 6. After capture and compare

```bash
node scripts/capture.mjs <url> --out <dir>/after …          # same options as before
node scripts/metrics-diff.mjs <dir>/before/metrics.json <dir>/after/metrics.json
```

- `metrics-diff.mjs` lists per width what was fixed and what is new; exit 1 means something got worse (a new problem or a higher count). Explain or fix every NEW line.
- Open each before/after screenshot pair. A fix that measures better but looks worse is not done.
- Shareable result: the `artifact` skill's report kind if installed (image blocks with the before and after shots, one section per plan row), else the report table below.

## 7. Regression check

- Run the project's lint, type check and tests that cover the touched files. Report failures with output; do not hide them.
- Re-run review steps 1–2 on the touched files: no new candidates introduced by the change.
- Shared component touched: list the other screens that use it and capture at least one of them.

## 8. Report

1. Scope line (screens, widths, states, what was skipped).
2. Design system inventory (short).
3. Changes table: `# | Change | Before → after (number or screenshot) | file:line | Finding`.
4. Metrics delta (`metrics-diff.mjs` output) and the report path if made.
5. Lint / test results.
6. Not fixed: findings left for later, with reason (large, needs decision, out of scope).
