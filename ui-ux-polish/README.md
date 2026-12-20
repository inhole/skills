# ui-ux-polish

Formerly `ui-polish` and `ui-review`. Project files and environment variables with the old names (`ui-polish.local.md`, `ui-review.local.md`, `UI_POLISH_EGO*`) are still read.

An agent skill that makes a web screen better in both UI (how it looks) and UX (how well people finish their task). Three modes:

- **review**: find and report defects (the four steps below).
- **improve** (default for unclear requests): review, plan the fixes within the project's own tokens and components, edit the code, prove it with before/after captures, `metrics-diff.mjs` and a regression check (`references/improve.md`).
- **build**: the design bar for a new screen or component (`references/design-quality.md`).

Every mode judges each screen as easy to see and easy to learn (good / OK / bad, with screenshot evidence), walks the screen's main task as a first-time user (finding the way, feedback after each action, mistake prevention, number of steps), and checks six defect types that kept needing manual fixes: cut-off numbers, unneeded columns, unexpected sort order, off-centre thumbnails, false or confusing status text, inconsistent number formats (D1–D6, `references/usability.md`). Every finding carries its type.

Review runs in four steps:

1. **Code**: rule-based static review with `file:line` (Vercel Web Interface Guidelines plus a checklist for contrast, targets, typography, narrow layouts, state and CSS cascade defects).
2. **Screen**: opens a running URL in ego-browser (Ego Lite) at 1440 and 390 px (`--reflow` adds 320 and two passes on the desktop width: text alone at 200% and WCAG text spacing) and measures computed text contrast, target size, horizontal overflow, clipped/truncated content, hidden scrollers, broken images, alignment, form-field labels, mouse-only controls, layout shift while loading, a keyboard walk (Tab order, missing focus indicator, focus hidden under fixed bars), text spacing, unnamed and same-name controls from the accessibility tree, Chrome's own issues, console and network errors (and axe-core if installed). `--fail` loads the page again with its data request failed or empty and checks what the screen says and whether retry asks again; checks that could not run are listed as `unchecked`, not passed. The agent then looks at every screenshot, and loads the screen once with realistic worst data (long amounts, 0 rows, every status).
3. **Verify**: every candidate is re-checked against the other source (code ↔ screen) and marked confirmed / partial / false-positive.
4. **Report**: tables by severity and a Not checked list (unknown, never counted as a pass), optionally an HTML report with numbered boxes on the screenshots.

Why both: code rules find semantics and state bugs precisely but cannot see rendering; screenshots find broken rendering (e.g. two CSS blocks for one selector merging into a distorted icon) that no rule list catches.

## Install

Copy this folder to your skills directory, for example:

```bash
cp -R ui-ux-polish ~/.claude/skills/            # personal, all projects
cp -R ui-ux-polish <project>/.claude/skills/    # one project
```

Requirements:

- Node.js 18+ for the scripts (no dependencies of their own).
- For the screen step: ego-browser (Ego Lite and its `ego-browser` CLI, see the ego-browser skill). Without it the screen step is skipped and the review says so. No Playwright.
- Optional: `axe-core` in the project adds axe WCAG results to the screen metrics.

## Use

Ask the agent, e.g. "review the checkout page UI", "polish the profile screen on mobile" or "ui-ux-polish src/pages/Profile.tsx at http://localhost:3000/profile". Scripts can also run alone:

```bash
node scripts/capture.mjs http://localhost:3000/profile --out ui-ux-polish-out/before --setup open-tab.mjs
node scripts/capture.mjs http://localhost:3000/profile --out ui-ux-polish-out/after --setup open-tab.mjs
node scripts/metrics-diff.mjs ui-ux-polish-out/before/metrics.json ui-ux-polish-out/after/metrics.json
node scripts/css-dupes.mjs src/styles
node scripts/contrast.mjs '#868686' '#ffffff'
node scripts/report.mjs findings.json --metrics ui-ux-polish-out/after/metrics.json --out ui-ux-polish-out/after/report.html
```

`--setup` takes a module that brings the page to the state to review. `page` is an ego-browser Page (not Playwright; no `process.env` either, ego runs the script in its own process). Log-ins come from the user's Ego Lite profile.

```js
// open-tab.mjs
export default async page => {
  await page.click("loc=role:tab[name='History']");
  await page.waitForSelector('text=Last 30 days');
};
```

## Project rules

Put `ui-ux-polish.local.md` in the project root (or `.claude/` or `docs/`). Free-form markdown; for example:

```markdown
# UI/UX polish: project rules
- Design system: tokens in src/styles/tokens.css. Report hard-coded colours outside it.
- Language: Korean. English typography rules (… quotes, Title Case) do not apply.
- Accepted: light theme only (no dark mode findings).
- URL: http://localhost:3000, open the tab with scripts/ui-ux-polish-setup.mjs, hide `nextjs-portal`.
- Skip: src/legacy/**
```

## Files

| Path | What |
|---|---|
| `SKILL.md` | Agent instructions (modes, the four review steps) |
| `references/improve.md` | Improve mode: inventory, plan and approval, fix, before/after, regression, report |
| `references/design-quality.md` | What "better" means: design system inventory, quality checklist, common fixes, build mode |
| `references/web-interface-guidelines.md` | Vercel Web Interface Guidelines, verbatim (MIT, see NOTICE) |
| `references/checklist.md` | Supplementary checklist (contrast, targets, typography, layout and reflow, state and keyboard, cascade, locale, motion, navigation, charts, forms) |
| `references/usability.md` | Easy to see / easy to learn (S1–S4, L1–L11), task walk, D1–D6, Nielsen heuristics map |
| `references/screen-step.md` | How to run the capture and read `metrics.json` |
| `references/triage.md` | Verification, severity, output format, HTML report |
| `scripts/capture.mjs` | ego-browser capture; runs `measure.js` in the page |
| `scripts/metrics-diff.mjs` | Before/after `metrics.json` diff: fixed, new, exit 1 if worse |
| `scripts/measure.js` | In-page measurements, also usable from other browser tools via `evaluate` |
| `scripts/focus.mjs` | Keyboard walk steps → `focus` findings |
| `scripts/eval-score.mjs` | Scores the skill against `evals/` (screens with planted defects) |
| `evals/` | Fixture screens, expected findings and how to run the machine and agent layers ([evals/README.md](evals/README.md)) |
| `scripts/css-dupes.mjs` | Selectors defined in more than one block |
| `scripts/contrast.mjs` | WCAG contrast ratio |
| `scripts/report.mjs` | HTML report with numbered screenshot marks |
| `scripts/selftest.mjs` | Checks the scripts (`node scripts/selftest.mjs` without a browser; `--ego` also captures a test page in ego-browser) |
| `LICENSE` | MIT License for this skill |
| `NOTICE.md`, `licenses/` | Third-party attribution and license texts |

## Skill feedback

When the skill's guidance is wrong or a script fails, the agent appends one line to `~/.skill-feedback/inbox.md` (override with `SKILL_FEEDBACK_FILE`); see the repository README. A fix for a missed defect first adds a screen that reproduces it to `evals/`, then reruns `node scripts/eval-score.mjs` after the fix ([evals/README.md](evals/README.md)).

## Credits and licenses

This skill is released under the MIT License ([LICENSE](LICENSE)). See [NOTICE.md](NOTICE.md) for third-party parts. `references/web-interface-guidelines.md` is copied from vercel-labs/web-interface-guidelines (MIT). Ideas, not text, were taken from other public skills listed there.
