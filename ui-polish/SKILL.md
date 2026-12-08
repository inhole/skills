---
name: ui-polish
description: Review a web UI for accessibility, usability and visual defects by reading the code (rules with file:line) and, when a running URL is available, capturing it at desktop and phone widths with Playwright to measure contrast, target size, overflow, clipping and console errors. Every finding is re-checked against code and screenshot before it is reported, by severity, optionally as an HTML report with numbered marks on the screenshots. Use when asked to review, audit or QA a page, screen, component or UI change, check accessibility or contrast, look for layout or mobile problems, or "check my site against best practices", even if the user only says "look over this screen".
---

# UI review

Four steps: code, screen, verify, report. Paths below are relative to this skill's folder.

## 0. Scope and project rules

- Pin the target: files or a diff, and a URL if the app runs (local or staging only). Ask only if neither can be found.
- Read the project's extension file if it exists, first match wins: `ui-review.local.md`, `.claude/ui-review.local.md`, `docs/ui-review.local.md` (from the project root). It can add rules, name the design system and tokens, list accepted decisions (treat as false positives), set the page language, URLs, login `--setup` script, widths and paths to skip. Project rules override this skill's advice, never WCAG AA.
- Find the stylesheets and shared components the target screen actually uses; review those too.

## 1. Code review (static)

1. Read [references/web-interface-guidelines.md](references/web-interface-guidelines.md) in full and apply every rule to the target files, except the English-only rules listed in checklist §7 when the page language is not English. Ignore its "Review these files" header and output section; output follows step 4.
2. Apply [references/checklist.md](references/checklist.md): contrast from token hex (`node scripts/contrast.mjs <fg> <bg>`), targets, typography, narrow layout, state in URL, feedback states, locale.
3. Run `node scripts/css-dupes.mjs <stylesheets of the screen>` and inspect "+adds" lines: two blocks for one selector merge in the browser.
4. Collect candidates with `file:line`. They are not findings yet.

## 2. Screen review (when a URL is available)

Follow [references/screen-step.md](references/screen-step.md):

```bash
node scripts/capture.mjs <url> --out <dir> [--setup login-and-navigate.mjs] [--css "<hide dev overlays>"]
```

Default widths: 1440×900 and 390×844. Then **open every screenshot and look at it**: rendering breakage (distorted icons, overlaps, cut text) is only found this way. Read `metrics.json` and add each measured problem as a candidate. When the page only opens in another browser tool (an existing logged-in session), evaluate `scripts/measure.js` there instead; see screen-step.md.

If the script exits 3 (no Playwright/browser) or there is no URL, skip this step and say so in the report. Do not install dependencies into the user's project without asking.

## 3. Verify every candidate

Per [references/triage.md](references/triage.md): re-check each candidate against the other source (code ↔ screen), mark it confirmed / partial / false-positive with one line of evidence, and rate High / Medium / Low by user impact. Typical false positives: design decisions listed in the project file, exempt elements (disabled, inline links), effects modern browsers no longer have.

## 4. Report

Reply in the user's language. Scope line, then one table per severity (`# | Severity | Location | Problem | Rule | Fix | Verdict · evidence`), then false positives, then what was not checked. If the user wants a shareable report, build the HTML with numbered screenshot marks as described at the end of triage.md (`scripts/report.mjs`). `report.mjs` covers one screen; for several screens in one report, use the `artifact` skill's report kind if installed (an image block takes `marks` copied from `metrics.json` `marks[].boxes`, label = finding id), otherwise one `report.mjs` per screen.

Do not recommend a new palette, font or style; review against the project's own design system.

## Skill feedback

If this skill's guidance is wrong or a script fails or reports a false positive, keep working and append one line to `$SKILL_FEEDBACK_FILE` (default `~/.skill-feedback/inbox.md`; create the folder if missing):
`- YYYY-MM-DD | ui-polish | <file> | symptom | repro | suggested fix`
Generalise: no company or personal details (names, repos, screens, URLs, tokens).
