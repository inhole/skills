# ui-review

An agent skill that reviews a web UI in four steps:

1. **Code**: rule-based static review with `file:line` (Vercel Web Interface Guidelines plus a checklist for contrast, targets, typography, narrow layouts, state and CSS cascade defects).
2. **Screen**: captures a running URL at 1440 and 390 px with Playwright and measures computed text contrast, target size, horizontal overflow, clipped/truncated content, hidden scrollers, broken images, console and network errors (and axe-core if installed). The agent then looks at every screenshot.
3. **Verify**: every candidate is re-checked against the other source (code ↔ screen) and marked confirmed / partial / false-positive.
4. **Report**: tables by severity, optionally an HTML report with numbered boxes on the screenshots.

Why both: code rules find semantics and state bugs precisely but cannot see rendering; screenshots find broken rendering (e.g. two CSS blocks for one selector merging into a distorted icon) that no rule list catches.

## Install

Copy this folder to your skills directory, for example:

```bash
cp -R ui-review ~/.claude/skills/            # personal, all projects
cp -R ui-review <project>/.claude/skills/    # one project
```

Requirements:

- Node.js 18+ for the scripts (no dependencies of their own).
- Optional, for the screen step: Playwright in the project or globally, plus a browser.
  `npm i -D playwright && npx playwright install chromium` (an installed Google Chrome also works).
  Without it the screen step is skipped and the review says so.
- Optional: `axe-core` in the project adds axe WCAG results to the screen metrics.

## Use

Ask the agent, e.g. "review the checkout page UI" or "ui-review src/pages/Profile.tsx at http://localhost:3000/profile". Scripts can also run alone:

```bash
node scripts/capture.mjs http://localhost:3000/profile --out ui-review-out --setup login.mjs
node scripts/css-dupes.mjs src/styles
node scripts/contrast.mjs '#868686' '#ffffff'
node scripts/report.mjs findings.json --metrics ui-review-out/metrics.json --out ui-review-out/report.html
```

`--setup` takes a module that logs in or navigates:

```js
// login.mjs
export default async (page, { url }) => {
  await page.getByLabel('Email').fill(process.env.TEST_USER);
  await page.getByLabel('Password').fill(process.env.TEST_PASS);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL(url);
};
```

## Project rules

Put `ui-review.local.md` in the project root (or `.claude/` or `docs/`). Free-form markdown; for example:

```markdown
# UI review: project rules
- Design system: tokens in src/styles/tokens.css. Report hard-coded colours outside it.
- Language: Korean. English typography rules (… quotes, Title Case) do not apply.
- Accepted: light theme only (no dark mode findings).
- URL: http://localhost:3000, login with scripts/ui-review-login.mjs, hide `nextjs-portal`.
- Skip: src/legacy/**
```

## Files

| Path | What |
|---|---|
| `SKILL.md` | Agent instructions (the four steps) |
| `references/web-interface-guidelines.md` | Vercel Web Interface Guidelines, verbatim (MIT, see NOTICE) |
| `references/checklist.md` | Supplementary checklist (contrast, targets, typography, layout, state, cascade, locale) |
| `references/screen-step.md` | How to run the capture and read `metrics.json` |
| `references/triage.md` | Verification, severity, output format, HTML report |
| `scripts/capture.mjs` | Playwright capture; runs `measure.js` in the page |
| `scripts/measure.js` | In-page measurements, also usable from other browser tools via `evaluate` |
| `scripts/css-dupes.mjs` | Selectors defined in more than one block |
| `scripts/contrast.mjs` | WCAG contrast ratio |
| `scripts/report.mjs` | HTML report with numbered screenshot marks |
| `scripts/selftest.mjs` | Checks the scripts (`node scripts/selftest.mjs`; the capture part runs only where Playwright resolves) |
| `LICENSE` | MIT License for this skill |
| `NOTICE.md`, `licenses/` | Third-party attribution and license texts |

## Skill feedback

When the skill's guidance is wrong or a script fails, the agent appends one line to `~/.skill-feedback/inbox.md` (override with `SKILL_FEEDBACK_FILE`); see the repository README.

## Credits and licenses

This skill is released under the MIT License ([LICENSE](LICENSE)). See [NOTICE.md](NOTICE.md) for third-party parts. `references/web-interface-guidelines.md` is copied from vercel-labs/web-interface-guidelines (MIT). Ideas, not text, were taken from other public skills listed there.
