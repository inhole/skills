---
name: ui-ux-polish
description: Make a web screen better in UI (how it looks) and UX (how well people finish their task), not only review it. Use when asked to review, audit, QA, polish, tidy, redesign or improve a page, screen, form or component, or for "UX 검토", "사용성 봐 줘", "쓰기 편하게 해 줘", "흐름 개선", "화면 좋게 해 줘", "다듬어 줘", "예쁘게 해 줘", "익히기 편한지 봐 줘", "업무 흐름 점검", "make this screen look better", "this looks off", "fix the mobile layout", "UX review", even for "look over this screen". Review finds defects from code (file:line) and from a running URL in ego-browser at desktop and phone widths, verifies each and reports by severity; improve fixes them within the project's tokens and components and proves it with before/after captures; build sets the bar for a new screen. Every mode gives each screen an easy-to-see and easy-to-learn verdict, walks the real task as a first-time user and checks six defect types: cut-off numbers, unneeded columns, sort order, thumbnail position, false status text, number formats.
---

# UI/UX polish

Paths below are relative to this skill's folder.

## Principles

- Scope is UI **and** UX: UI is how the screen looks; UX is how well people find their way, get feedback, avoid mistakes and finish the task in few steps (usability.md L1–L11, which cover Nielsen's ten heuristics (§5), task walk, D1–D6).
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
- Read the project's extension file if it exists, first match wins: `ui-ux-polish.local.md`, `.claude/ui-ux-polish.local.md`, `docs/ui-ux-polish.local.md`, then the older names `ui-polish.local.md` and `ui-review.local.md` in the same places (from the project root). It can add rules, name the design system and tokens, list accepted decisions (treat as false positives), set the page language, URLs, login `--setup` script, widths and paths to skip. Project rules override this skill's advice, never WCAG AA.
- Find the stylesheets and shared components the target screen actually uses; review those too.
- If the screen has an original design or the user asks whether it matches one, compare it with the original as in [references/improve.md](references/improve.md) §2 (every mode).
- Improve and build: inventory the design system first (design-quality.md §1). Every change reuses what exists.

## 0b. Task walk (when a URL is available, before step 1)

Before the code review, do the screen's main task in ego-browser as a first-time user and record it (usability.md §2): operations, blocked and confused points, confusing words, a way back or out (L8), one wrong-input submit on forms, a keyboard-only pass on desktop, one mistake test (read the button's code for a confirm before pressing; no confirm = do not press, record it). A register or create task also gets its step count and back-tracks (another screen visited mid-task, input lost) with a way to cut them; judge the flow, not only each screen. Each blocked or confused point and each back-track is a candidate with source `walk`.

## 1. Code review (static)

1. Read [references/web-interface-guidelines.md](references/web-interface-guidelines.md) in full and apply every rule to the target files, except the English-only rules listed in checklist §7 when the page language is not English. Ignore its "Review these files" header and output section; output follows step 4.
2. Apply [references/checklist.md](references/checklist.md): contrast from token hex (`node scripts/contrast.mjs <fg> <bg>`), targets, typography, narrow layout and reflow, state, feedback and keyboard, locale, motion, navigation, charts, forms (§12).
3. Improve mode also applies [references/design-quality.md](references/design-quality.md) §2 (hierarchy, spacing, alignment, states, copy fit). Alignment includes table caption vs header, badge vs text centre, horizontal choices vs the grid above and helper-line indents (§2.2, measured in `metrics.json` `align`).
4. Run `node scripts/css-dupes.mjs <stylesheets of the screen>` and inspect "+adds" lines: two blocks for one selector merge in the browser.
5. Check D1–D6 in code (usability.md §4: number cells with `nowrap` + `overflow: hidden`, sort comparators, status→label maps, ad-hoc formatters, `object-fit`).
6. Collect candidates with `file:line`. They are not findings yet. On forms and search boxes include Enter handlers that ignore IME composition (`event.isComposing`, checklist §12).

## 2. Screen review (when a URL is available)

The browser is ego-browser (Ego Lite); `capture.mjs` drives it, no Playwright. Follow [references/screen-step.md](references/screen-step.md):

```bash
node scripts/capture.mjs <url> --out <dir> --reflow [--fail <main data request>=500 --fail <main data request>=empty] [--setup login-and-navigate.mjs] [--css "<hide dev overlays>"] [--profile <ego profile>]
```

On a screen that loads its data with a request, always add the two `--fail` runs (failed and empty state, every mode), and load it once with realistic worst data through a `--before-goto` stub or the app's fixtures (usability.md §4 Worst data). A `--fail` that caught nothing means the state was not checked (`unchecked`), not that it is fine.

A page behind a login: the session must be in an Ego Lite profile. The default profile is used; pick another with `--profile <id or name>` or `UI_UX_POLISH_EGO_PROFILE` (screen-step.md).

Default widths: 1440×900 and 390×844; `--reflow` adds 320 and, on the first desktop width, a text-only 200% pass (`textZoom`) and a text-spacing pass (`textSpacing`). On desktop widths the script also presses Tab through the page (`focus`), and it records form-field labels (`formFields`), mouse-only controls (`pointerOnly`) and layout shift while loading (`cls`). Then **open every screenshot and look at it**: rendering breakage (distorted icons, overlaps, cut text) is only found this way. Read `metrics.json` and add each measured problem as a candidate (including `align`, `rowActions`, `focus`, `formFields`, `pointerOnly`, `cls`, `textSpacing`, `names` and `failure`; `chromeIssues` are leads to confirm in code). Exit 1 with `"error":"redirected"` means the page sent you to a login page or another origin: do not review that page. A same-origin move (old URL → new URL) is followed and noted as `redirectedFrom` (screen-step.md). For a state the script cannot reach, open the page in ego-browser by hand and evaluate `scripts/measure.js` there; see screen-step.md.

Check D1–D6 on every screenshot (zoom into number cells, thumbnails, status badges, sort order, dates) and against the data shown.

If the script exits 3 (ego-browser missing or not reachable) or there is no URL, skip this step and say so in the report. Exit 4 means per-site browser zoom in that Ego profile could not be cancelled: ask the user to reset the site to 100% (⌘0) and run again. Do not install anything without asking.

## 3. Verify every candidate

Per [references/triage.md](references/triage.md): re-check each candidate against the other source (code ↔ screen), mark it confirmed / partial / false-positive with one line of evidence, and rate High / Medium / Low by user impact (frequency × impact × persistence, triage.md Severity). Typical false positives: design decisions listed in the project file, exempt elements (disabled, inline links), effects modern browsers no longer have.

## 4. Report (review mode) or continue (improve mode)

Review mode: reply in the user's language, in the order of triage.md Output: scope line, screen verdicts, task walk, one table per severity (`# | Severity | Type | Location | Problem | Rule | Fix | Verdict · evidence`, `Type` D1–D6 or `—` on every row), the D-check line (all six), false positives, and Not checked: every check that did not run or state that was not reached, including `metrics.json` `unchecked`, is listed as unknown, never folded into a pass (triage.md Output 7). If the user wants a shareable report, build the HTML with numbered screenshot marks as described at the end of triage.md (`scripts/report.mjs`). `report.mjs` covers one screen; for several screens in one report, use the `artifact` skill's report kind if installed (an image block takes `marks` copied from `metrics.json` `marks[].boxes`, label = finding id), otherwise one `report.mjs` per screen.

Improve mode: the confirmed findings are the input of [references/improve.md](references/improve.md) §3 (plan; a flow, API, permission, data or money change stops at a report proposal; a visible change gets a canvas mockup before any code), then fix, before/after (`capture.mjs` twice + `scripts/metrics-diff.mjs`), regression check, report.

## Design authority

The project's design system is the authority: tokens, components, spacing and type scales that already exist. Improve within it. Do not introduce a new palette, font, icon set or visual style, and do not create a new component when an existing one fits. If the project has no system, use the values the screen already uses most and say so; propose a token only in the plan, never silently.

## 스킬 피드백

아래 중 하나면 작업은 그대로 계속하고, `$SKILL_FEEDBACK_FILE`(없으면 `~/.skill-feedback/inbox.md`, 폴더가 없으면 만듦)에 한 줄을 덧붙인다.
- 버그: 이 스킬의 안내가 틀렸거나 스크립트가 실패·오탐함
- 놓침: 이 스킬로 낸 결과를 사용자가 고치거나 지적했고, 스킬(체크리스트·시험)이 잡았어야 하는 것임(요구 변경·취향 차이는 제외)

`- YYYY-MM-DD | ui-ux-polish | <유형> | <파일> | 증상 | 재현 | 고칠 방향`
유형은 `버그`·`놓침` 중 하나이고, 칸 안에는 `|`를 쓰지 않는다. 놓침이면 파일에 잡았어야 할 참조 파일(없으면 SKILL.md), 증상에 사용자가 고친 것, 재현에 나온 상황, 고칠 방향에 더할 점검 항목을 적는다.
회사·개인 정보(사람·회사·저장소·화면 이름, 주소, 토큰)는 쓰지 않고 일반화해 적는다.

놓침을 고치는 쪽(이 스킬을 고치는 PR)은 [evals/README.md](evals/README.md)의 순서를 따른다: 그 놓침을 재현하는 결함을 `evals/fixtures`와 `evals/expected.json`에 먼저 넣고 지금 스킬이 놓치는 것을 확인한 뒤 고치고, `node scripts/eval-score.mjs`를 다시 돌려 잡는 것과 전후 점수를 PR에 적는다.
