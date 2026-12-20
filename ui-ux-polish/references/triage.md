# Verify, rate, report

## Verify every candidate

A candidate becomes a finding only after a second look at a *different* source than the one that raised it:

| Raised by | Confirm with |
|---|---|
| Code rule | The rendered screen (screenshot region or metric), or a concrete user path that hits the line |
| Metric | The code that sets the value (token, class, file:line) |
| Screenshot | The code that causes it (file:line) |
| Task walk (usability.md §2) | The step's screenshot plus the code that causes it (file:line) |
| D1–D6 check (usability.md §4) | The other source as above, plus the data for D2, D3 and D5 (rows, the other screen with the value) |

Verdicts:

- **confirmed**: both sources agree.
- **partial**: real but narrower than the rule says (e.g. button name is vague only out of context; a target is small but spaced).
- **false-positive**: the rule does not apply (locale convention, design decision written in the project file (`ui-ux-polish.local.md`), exempt element, no effect in modern browsers). Keep these in a separate list so the user sees what was checked and why it was dropped. English-only rules on a non-English page are not candidates at all (checklist §7).

Write one line of evidence per finding ("computed 2.68:1 on #fff at 16px/700", "Tabs.tsx:84 useState only; reload resets the tab").

## Severity

- **High**: blocks or seriously degrades the main task, or fails WCAG AA on primary content: text contrast <3:1, primary action unreachable/hidden at a supported width, keyboard trap, page error breaking a feature.
- **Medium**: AA failure on secondary content, visibly broken rendering, clipped content without a cue, state lost on back/reload, missing focus indicator, inconsistent error handling.
- **Low**: polish and best practice: tabular numbers, balanced headings, hover states, curly quotes, theme-color.

Task walk: blocked, an irreversible mistake possible, or an action with no visible result at all (L6) = **High**; no busy state, the target found only after searching (deep, under an unclear menu name) (L5) = **Medium** (not reachable from the menu or the previous screen at all is blocked: High); confused, wrong click, two or more operations over the minimum, a back-track to another screen in a register or create task, a name that differs from other screens = **Medium**; input lost on a back-track (must be typed again) = **High**; better wording, more guidance = **Low**.

D1–D6: the Severity column of usability.md §4 (it is already rated by user impact; use it as is). When a D type and an older rule describe the same defect, keep one finding: `Type` the D number, `Rule` the older rule.

Rate by user impact on this screen, not by the source rule's own label. Weigh three things ([NN/g severity](https://www.nngroup.com/articles/how-to-rate-the-severity-of-usability-problems/)) and write them in the evidence when the level is not obvious: **frequency** (every row, every visit, or a rare case), **impact** (blocks the task, costs a detour, or only slows), **persistence** (users learn around it once, or it bites every time). A problem that blocks, happens on most visits and does not go away with practice is High even if no rule names it; one that is rare, easy to get past and learned once is Low. Example evidence: `confirmed · every visit, blocks submit, every time`.

Failed and empty states (screen-step.md `failure`): `retry-no-request` or `silent-failure` on the main data of the task = **High** (the user cannot recover or does not know it failed); `internal-error` = **Medium** (**High** if it shows queries, keys or personal data); `generic-error` and `empty-silent` = **Medium**.

Names (screen-step.md `names`): an `unnamed` control on the main task = **High** (a screen reader user cannot tell what it does), else **Medium**; `same-name` (several "View" buttons, links with one name and different targets) = **Medium** when the controls are the task's main actions, else **Low**. Chrome's own `chromeIssues` are leads: confirm each in code before it becomes a finding.

Keyboard and forms (screen-step.md `focus`, `formFields`): a control the keyboard cannot reach or a trap on the main task = **High**; focus hidden (`obscured`) or no focus indicator on primary controls, a placeholder-only label, a submit that clears the form = **High** when on the main task, else **Medium**; order jumps, `label-not-linked`, `required-unmarked`, blocked paste or password managers = **Medium**; `cls` over 0.1 = **Medium** (High when it moves a button under the pointer).

## Output

Review and build use this order; improve uses improve.md §8, with verdicts, finding rows and the D-check line in the same formats as here:

1. One line on scope: what was looked at (files, URL, widths, states: default, failed, empty, worst data), the task, and what was skipped (e.g. "screen step skipped: ego-browser not reachable").
2. Screen verdicts (usability.md §3): `Screen | Easy to see | Easy to learn | Overall | Evidence shot | Findings`. Improve shows before → after in each cell.
3. Task walk record (usability.md §2), when done.
4. Tables by severity, most severe first:

| # | Severity | Type | Location | Problem | Rule | Fix | Verdict · evidence |
|---|---|---|---|---|---|---|---|
| F1 | High | D5 | `src/StatusBadge.tsx:12` | Clawback row shows "Paid" | L2 | … | confirmed · amount −50,000, badge "Paid" |
| F2 | Medium | — | `src/app.css:10` | … | WCAG 1.4.3 | … | confirmed · computed 2.68:1 |

   `Type` on **every** row: D1–D6 (usability.md §4) or `—`. `Location` is `file:line` whenever code is involved; add the selector or screenshot region for screen findings. `Rule` holds S1–S4, L1–L11, H1–H10 (usability.md §5), WCAG or checklist rules.
5. D-check line, all six, none left blank: `D1 F3 · D2 none · D3 F4 · D4 none · D5 F1 · D6 not checked (login needed)`.
6. False positives table.
7. Not checked (`unknown`): always present, never empty without saying so ("none"). Every check that did not run is listed with the reason, and is not counted as a pass: `unchecked` in `metrics.json` (axe missing, `--fail` that caught no request, a keyboard walk that never reached the page), states the review could not open (login, server-rendered data, no stub), the worst-data pass if skipped, the IME test on a screen without text input, real devices and screen readers. A scan that found nothing says what it scanned ("names: 0 on 1440, 390, 320"), not "clean".

### Screenshots in reports

- Never cut: for an element shot, `scrollIntoView` the element before the clip; if it is taller than the window, enlarge the window height or take the full page. If the `artifact` render warns `잘린 캡처 의심` (cut capture) or `빈 캡처 의심` (empty capture), take that shot again, unless the flagged area really is blank page. The whole finding must be in the shot (for D1, both ends of the cut cell).
- Before and after side by side: in the `artifact` report kind use one `pair` block (two columns on wide screens, stacked on narrow ones), not two image blocks.

### Optional HTML report

1. Write `findings.json` (shape in `scripts/report.mjs` header): `type` on every finding, `verdict` for the screen, `dchecks` for the D-check line. A register or create task adds `walk` (`steps`, `minimum`, `backtracks`). Give screen findings a `selector`.
2. `node scripts/capture.mjs <url> --out <dir> --marks findings.json …` (same setup as before) to get boxes.
3. `node scripts/report.mjs findings.json --metrics <dir>/metrics.json --out <dir>/report.html`.

The report links each numbered box on the screenshots to its table row.
