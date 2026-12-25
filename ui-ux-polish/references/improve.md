# Improve mode: find, plan, fix, prove

Goal: the screen gets visibly and measurably better, within the project's design system, without breaking anything.

## 1. Scope

- Target screen(s) or component(s), URL(s), widths (default 1440 and 390), states to cover (default, empty, loading, error, long content, logged-in role).
- What "better" means to the user if they said it ("too cramped", "mobile is broken"). Their complaint goes first in the plan.
- Out of scope unless asked: copy rewrites (renaming a vague button or fixing a false status label from a finding is in scope as a *large* plan row), new features, data or API changes, other screens.

## 2. Design system inventory

Before changing anything, write a short inventory (5–10 lines, kept in the report) using design-quality.md §1: where tokens live, spacing and type scale, the shared components the screen should use (button, input, card, dialog, empty state, skeleton, toast), and any obvious drift on the target screen (hard-coded hex, one-off margins, a hand-rolled button next to the shared one).

If the screen has an original design file (Figma or similar), compare with that original frame, not with a mockup we redrew from it. To find the frame, search it by the exact text shown on the screen, not only by component name: the same button may sit inside a page section under a generic frame name. When nothing turns up, write what you searched for (texts, names, pages) instead of "not in the design". Then compare section by section, at the frame's width:

- Numbers, not by eye: measure font size, colour and width in both and write the numbers side by side.
- At full size or larger, zoom in on the outer box: all four border edges, all four corners and the background. A shrunken full-page shot hides a missing line, such as an inset-shadow border covered by a child's background.

Any difference is reported with its numbers, never as "matches the design" (「시안대로」, 「맞춤」). If the original cannot be opened or found, say what you compared with instead and do not claim a match either.

## 3. Find and plan

1. Run review steps 0b–3 (task walk, code, screen, verify) plus design-quality.md §2 and the D1–D6 check (usability.md §4) on the target. Only confirmed or partial findings go forward. Note the screen verdicts (usability.md §3): they are the "before" of the report.
2. Write the plan, one row per change, most severe first:

| # | Change | Why (finding / principle) | What the user will see | Files | Size |
|---|---|---|---|---|---|
| P1 | Use `Button` size `md` for the row actions | F3 target 18px < 24px | Bigger tap area, same look | `OrderRow.tsx:42` | small |
| P2 | Amounts in 억/만 with the full value in `title` | F1 D1 amount cut at 390 | Whole amount readable | `AmountCell.tsx:8` | small |

   "Why" may cite a finding, a D type or a verdict item (L2, S4).

3. **Stop at a proposal, always** (with or without a change process): when a row changes the screen flow (a new screen; adding, removing or reordering screens or steps; where a button or menu leads), an API, permissions, stored data or a money calculation, do not edit code. Make the mockup with the `artifact` report kind (problem, walk evidence, proposed flow, what changes where) and hand it over as a proposal; list it under "not fixed: proposal" in the report. A proposed new screen gets its look from the `design-mockup` skill, not this report. A UX fix that only changes how an existing screen looks (a success message, a busy state, a label) goes on through steps 4–5.
4. Approval. If the project has a change process (for example the `spec-driven-dev` skill or a ticket/spec rule), follow it: the plan is the spec's "change" section. Without one:
   - **Ask first** when any row is *large*: a shared component or token changes, layout structure moves, copy changes (names, status labels: D5), a column or field is removed (D2), a sort order changes (D3), a new component is needed, more than one screen changes, or behaviour changes (what a click does, what is shown to whom).
   - *Small* rows (class, spacing, token swap, missing state, `min-height`, wrap rules inside the target screen) may go ahead; list them in the report.
   - Never mix a large row into a batch of small ones to skip the question.
5. Mockup before code. When a row changes what the screen looks like beyond small rows, show a mockup before editing, together with the step 4 question (one question, not two): the `artifact` skill's canvas kind (a board with the current shot plus a `kind: "mockup"` board for after, notes carrying F and D numbers). Rows that need the report kind were stopped at step 3. Without the `artifact` skill, ask with the plan table and the current shots. Small rows alone need no mockup; list them in the report. (Several button options: step 6 first.)
6. Several options for a call-to-action button: at least one makes it **more** noticeable than now; options that only shrink, mute or hide it are not a full set. Compare now and every option on blurred shots at the first screen, mid-read and the page end, at each width: does the button show before everything else?

   ```bash
   # scroll.mjs: export default page => page.evaluate('scrollTo({ top: (document.documentElement.scrollHeight - innerHeight) * 0.5, behavior: "instant" })')
   node scripts/capture.mjs <url> --out <dir>/blur-mid --viewport-only --setup scroll.mjs --css "html{filter:blur(6px)}"
   ```

   `* 0` is the first screen, `* 1` the end; in an app shell scroll the inner box instead. For an option, add its CSS to `--css` or capture its mockup.

   More noticeable comes from the project's own colours, size, weight and position, never from covering: it stays the one primary action of the view (design-quality.md §2.1) and does not hide the text or controls people are using, least of all on a phone.

## 4. Before capture

Capture the current state before editing, with the same widths and states you will capture after (screen-step.md):

```bash
node scripts/capture.mjs <url> --out <dir>/before [--setup …] [--before-goto stub-empty-state.mjs]
```

Run one capture per state that matters (default, empty, error, long content); `--fail <request>=500` and `=empty` give the error and empty states without a stub (screen-step.md), long content needs a `--before-goto` init script or the app's fixtures (usability.md §4 Worst data), so the same state comes back after the fix. A state whose `--fail` caught nothing is not proven either way: say so. If the app is already edited, run the base commit on another port and capture that.

## 5. Fix

- One plan row → one focused edit. Reuse tokens and components from the inventory; delete one-off values instead of adding more.
- Fix the cause, not the symptom: a missing `min-width: 0` rather than a fixed width; the shared component's size prop rather than a local override.
- Every async block you touch gets loading, empty and error states (design-quality.md §2.6).
- Do not change copy meaning, data, routes or analytics hooks, except in an approved plan row (L2 names, D5 status labels).

## 6. After capture and compare

```bash
node scripts/capture.mjs <url> --out <dir>/after …          # same options as before
node scripts/metrics-diff.mjs <dir>/before/metrics.json <dir>/after/metrics.json
```

- `metrics-diff.mjs` lists per width what was fixed and what is new; exit 1 means something got worse (a new problem or a higher count). Explain or fix every NEW line.
- Open each before/after screenshot pair. A fix that measures better but looks worse is not done. With an original design, compare the after screen with it (§2).
- Re-run the task walk with the same task and start conditions: operations before → after, blocked and confused before → after. Give the screen verdicts again.
- Shareable result: the `artifact` skill's report kind if installed (one `pair` block per before/after shot so they sit side by side, one section per plan row; retake any shot the render warns is cut or empty, triage.md "Screenshots in reports"), else the report table below.

## 7. Regression check

- Run the project's lint, type check and tests that cover the touched files. Report failures with output; do not hide them.
- Re-run review steps 1–2 on the touched files: no new candidates introduced by the change.
- Shared component touched: list the other screens that use it and capture at least one of them.

## 8. Report

1. Scope line (screens, widths, states, what was skipped).
2. Design system inventory (short).
3. Screen verdicts before → after (triage.md Output 2) and task walk operations before → after.
4. Changes table: `# | Change | Before → after (number or screenshot) | file:line | Finding`.
5. Metrics delta (`metrics-diff.mjs` output) and the report path if made.
6. Lint / test results.
7. D-check line after the change, then not fixed: findings left for later, with reason (large, needs decision, proposal: flow/API/permissions/data/money, out of scope).
