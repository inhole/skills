---
name: ui-polish
description: Make a web UI better, not only review it. Review mode finds accessibility, usability and visual defects from the code (rules with file:line) and from a running URL opened in ego-browser at desktop and phone widths (contrast, target size, overflow, clipping, console errors), re-checks each one and reports by severity. Improve mode then fixes them in code using the project's own design tokens and components (hierarchy, spacing, alignment, type, colour, states, empty/loading/error, responsive, accessibility) and proves the result with before/after captures and a metrics diff. Build mode gives the design bar for a new screen or component. Every mode judges each screen as easy to see and easy to learn (good / OK / bad with screenshot evidence), walks the real task as a first-time user, and always checks six defect types people kept fixing by hand: cut-off numbers, unneeded columns, wrong sort order, off-centre thumbnails, false or confusing status text, inconsistent number formats. Use when asked to review, audit, QA, polish, clean up, tidy, redesign or improve a page, screen, form or component, or when the user says "make this screen look better", "this looks off", "make it nicer", "fix the mobile layout", "화면 좋게 해 줘", "다듬어 줘", "예쁘게 해 줘", "익히기 편한지 봐 줘", "업무 흐름 점검", "잘림·정렬·상태 문구 확인", even if they only say "look over this screen".
---

# UI polish

Paths below are relative to this skill's folder.

## Principles

- People must find the screen **easy to see** and **easy to learn**. Every mode gives each screen a verdict on both (good / OK / bad) with screenshot evidence ([references/usability.md](references/usability.md) §1, §3).
- Zero measured defects does not mean good: a screen with perfect contrast can still be bad to learn.
- Check defect types **D1–D6** on every screen in every mode (usability.md §4) and tag every finding with its type.

## Modes

| Mode | When | Output |
|---|---|---|
| **review** | "review / audit / check / QA", or the user wants findings only | Screen verdicts + findings by severity (steps 1–4) |
| **improve** (default for "make it better / polish / 다듬어 / 예쁘게") | A screen or component exists and the user wants it better | Screen verdicts before → after + code changes + before/after captures + report ([references/improve.md](references/improve.md)) |
| **build** | A new screen or component is being written | Built on existing tokens and components, then checked with review mode ([references/design-quality.md](references/design-quality.md) §Build) |

If the request is ambiguous, default to improve and say so in one line; the plan step (improve §3) is where the user can stop it.

## 0. Scope and project rules (all modes)

- Pin the target: files or a diff, and a URL if the app runs (local or staging only). Ask only if neither can be found.
- Read the project's extension file if it exists, first match wins: `ui-polish.local.md`, `.claude/ui-polish.local.md`, `docs/ui-polish.local.md`, then the older names `ui-review.local.md` in the same places (from the project root). It can add rules, name the design system and tokens, list accepted decisions (treat as false positives), set the page language, URLs, login `--setup` script, widths and paths to skip. Project rules override this skill's advice, never WCAG AA.
- Find the stylesheets and shared components the target screen actually uses; review those too.
- Improve and build: inventory the design system first (design-quality.md §1). Every change reuses what exists.

## 0b. Task walk (when a URL is available, before step 1)

Before the code review, do the screen's main task in ego-browser as a first-time user and record it (usability.md §2): operations, blocked and confused points, confusing words, one mistake test. Each blocked or confused point is a candidate with source `walk`.

## 1. Code review (static)

1. Read [references/web-interface-guidelines.md](references/web-interface-guidelines.md) in full and apply every rule to the target files, except the English-only rules listed in checklist §7 when the page language is not English. Ignore its "Review these files" header and output section; output follows step 4.
2. Apply [references/checklist.md](references/checklist.md): contrast from token hex (`node scripts/contrast.mjs <fg> <bg>`), targets, typography, narrow layout, state in URL, feedback states, locale, motion, navigation, charts.
3. Improve mode also applies [references/design-quality.md](references/design-quality.md) §2 (hierarchy, spacing, alignment, states, copy fit).
4. Run `node scripts/css-dupes.mjs <stylesheets of the screen>` and inspect "+adds" lines: two blocks for one selector merge in the browser.
5. Check D1–D6 in code (usability.md §4: number cells with `nowrap` + `overflow: hidden`, sort comparators, status→label maps, ad-hoc formatters, `object-fit`).
6. Collect candidates with `file:line`. They are not findings yet.

## 2. Screen review (when a URL is available)

The browser is ego-browser (Ego Lite); `capture.mjs` drives it, no Playwright. Follow [references/screen-step.md](references/screen-step.md):

```bash
node scripts/capture.mjs <url> --out <dir> [--setup login-and-navigate.mjs] [--css "<hide dev overlays>"] [--profile <ego profile>]
```

A page behind a login: the session must be in an Ego Lite profile. The default profile is used; pick another with `--profile <id or name>` or `UI_POLISH_EGO_PROFILE` (screen-step.md).

Default widths: 1440×900 and 390×844. Then **open every screenshot and look at it**: rendering breakage (distorted icons, overlaps, cut text) is only found this way. Read `metrics.json` and add each measured problem as a candidate. For a state the script cannot reach, open the page in ego-browser by hand and evaluate `scripts/measure.js` there; see screen-step.md.

Check D1–D6 on every screenshot (zoom into number cells, thumbnails, status badges, sort order, dates) and against the data shown.

If the script exits 3 (ego-browser missing or not reachable) or there is no URL, skip this step and say so in the report. Exit 4 means per-site browser zoom in that Ego profile could not be cancelled: ask the user to reset the site to 100% (⌘0) and run again. Do not install anything without asking.

## 3. Verify every candidate

Per [references/triage.md](references/triage.md): re-check each candidate against the other source (code ↔ screen), mark it confirmed / partial / false-positive with one line of evidence, and rate High / Medium / Low by user impact. Typical false positives: design decisions listed in the project file, exempt elements (disabled, inline links), effects modern browsers no longer have.

## 4. Report (review mode) or continue (improve mode)

Review mode: reply in the user's language, in the order of triage.md Output: scope line, screen verdicts, task walk, one table per severity (`# | Severity | Type | Location | Problem | Rule | Fix | Verdict · evidence`, `Type` D1–D6 or `—` on every row), the D-check line (all six), false positives, what was not checked. If the user wants a shareable report, build the HTML with numbered screenshot marks as described at the end of triage.md (`scripts/report.mjs`). `report.mjs` covers one screen; for several screens in one report, use the `artifact` skill's report kind if installed (an image block takes `marks` copied from `metrics.json` `marks[].boxes`, label = finding id), otherwise one `report.mjs` per screen.

Improve mode: the confirmed findings are the input of [references/improve.md](references/improve.md) §3 (plan; a mockup before any code when the screen changes), then fix, before/after (`capture.mjs` twice + `scripts/metrics-diff.mjs`), regression check, report.

## Design authority

The project's design system is the authority: tokens, components, spacing and type scales that already exist. Improve within it. Do not introduce a new palette, font, icon set or visual style, and do not create a new component when an existing one fits. If the project has no system, use the values the screen already uses most and say so; propose a token only in the plan, never silently.

## Skill feedback

If this skill's guidance is wrong or a script fails or reports a false positive, keep working and append one line to `$SKILL_FEEDBACK_FILE` (default `~/.skill-feedback/inbox.md`; create the folder if missing):
`- YYYY-MM-DD | ui-polish | <file> | symptom | repro | suggested fix`
Generalise: no company or personal details (names, repos, screens, URLs, tokens).
