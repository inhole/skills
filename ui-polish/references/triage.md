# Verify, rate, report

## Verify every candidate

A candidate becomes a finding only after a second look at a *different* source than the one that raised it:

| Raised by | Confirm with |
|---|---|
| Code rule | The rendered screen (screenshot region or metric), or a concrete user path that hits the line |
| Metric | The code that sets the value (token, class, file:line) |
| Screenshot | The code that causes it (file:line) |

Verdicts:

- **confirmed**: both sources agree.
- **partial**: real but narrower than the rule says (e.g. button name is vague only out of context; a target is small but spaced).
- **false-positive**: the rule does not apply (locale convention, design decision written in the project file (`ui-polish.local.md`), exempt element, no effect in modern browsers). Keep these in a separate list so the user sees what was checked and why it was dropped. English-only rules on a non-English page are not candidates at all (checklist §7).

Write one line of evidence per finding ("computed 2.68:1 on #fff at 16px/700", "Tabs.tsx:84 useState only; reload resets the tab").

## Severity

- **High**: blocks or seriously degrades the main task, or fails WCAG AA on primary content: text contrast <3:1, primary action unreachable/hidden at a supported width, keyboard trap, page error breaking a feature.
- **Medium**: AA failure on secondary content, visibly broken rendering, clipped content without a cue, state lost on back/reload, missing focus indicator, inconsistent error handling.
- **Low**: polish and best practice: tabular numbers, balanced headings, hover states, curly quotes, theme-color.

Rate by user impact on this screen, not by the source rule's own label.

## Output

1. One line on scope: files, URL, widths, what was skipped (e.g. "screen step skipped: ego-browser not reachable").
2. Tables by severity, most severe first:

| # | Severity | Location | Problem | Rule | Fix | Verdict · evidence |
|---|---|---|---|---|---|---|
| F1 | High | `src/app.css:10` | … | WCAG 1.4.3 | … | confirmed · computed 2.68:1 |

   `Location` is `file:line` whenever code is involved; add the selector or screenshot region for screen findings.
3. False positives table.
4. Not checked: what the review could not verify (real devices, screen readers, states not reachable).

### Optional HTML report

1. Write `findings.json` (shape in `scripts/report.mjs` header). Give screen findings a `selector`.
2. `node scripts/capture.mjs <url> --out <dir> --marks findings.json …` (same setup as before) to get boxes.
3. `node scripts/report.mjs findings.json --metrics <dir>/metrics.json --out <dir>/report.html`.

The report links each numbered box on the screenshots to its table row.
