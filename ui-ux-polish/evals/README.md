# evals: does the skill catch what it should?

Eleven small static screens in `fixtures/` carry planted defects; `expected.json` lists them. Ten screens have defects and `clean.html` has none, so anything reported there is a false positive. `clean.html` also holds two traps for false positives: a full-screen `pointer-events:none` toast layer and a required mark drawn with CSS `::after`. Run the evals before and after every change to the skill. A change may merge only if recall stays the same or goes up and `clean.html` stays at 0.

The fixtures use only `_base.css`, inline code and `items.json` (the list `data-states.html` requests), with no outside network and no dependencies. `data-states.html` is checked in three states: as is, with its list request failed and empty (`--fail`), and with worst-case values from `stubs/worst-items.mjs` (`--before-goto`). `inline-data.html` draws its data without a request, so `--fail` must catch nothing and list the state as `unchecked`. `board.html` comes with its original design (`board-design.html`) and a mockup redrawn from it with the wrong title and width (`board-mockup.html`); those two are for comparison only and are not scored. The ids are neutral on purpose: a reviewer reading the HTML must not learn the answer from a name. Do not show `expected.json` or this file to a reviewer in the agent layer.

## Machine layer: `capture.mjs` alone (minutes, every PR that touches `scripts/`)

```bash
node scripts/eval-score.mjs                     # this version: serves fixtures/, runs capture.mjs --reflow on each, scores
node scripts/eval-score.mjs --scripts <old>/ui-ux-polish/scripts   # the same with an older copy of the scripts
node scripts/eval-score.mjs --metrics <dir>     # rescore captures kept with --out <dir>, no browser
```

Only items with a `metric` are scored here. An item counts as caught when, at any width, the named `metrics.json` list holds an item whose selector contains the expected `selector` as a whole token (and whose `kind` matches, when one is given). A fixture's `capture` lists extra runs (flags, paths relative to `evals/`); their viewports are scored together with the plain run and kept in `<out>/<fixture>/run<n>/`. An older `capture.mjs` ignores flags it does not know (`--fail`), so it is scored on what it can measure. `unchecked` (checks that could not run) is scored for the item that expects it and is never a false positive on `clean.html`. The run exits 1 when an item is missed, `clean.html` reports anything or a fixture has no `metrics.json`, and exits 3 when ego-browser is not reachable.

To compare with the version on `main`:

```bash
mkdir -p /tmp/uiux-old && git archive origin/main ui-ux-polish/scripts | tar -x -C /tmp/uiux-old
node scripts/eval-score.mjs --scripts /tmp/uiux-old/ui-ux-polish/scripts
```

## Agent layer: a full review (slow, for changes to SKILL.md or references/)

The agent layer scores every item, including those that need judgement: D3 order, D4 thumbnails, D5 status words, D6 formats, L2, L4 and L7–L9. It compares two versions of the skill on the same prompts, following [skill-creator](https://github.com/anthropics/skills/tree/main/skills/skill-creator)'s with-skill and old-skill runs.

1. Snapshot both versions as the skills the reviewers will have installed, each without `evals/`, so no reviewer can open `expected.json`:

   ```bash
   mkdir -p /tmp/uiux-new /tmp/uiux-old
   git archive HEAD ui-ux-polish | tar -x -C /tmp/uiux-new           # this branch
   git archive origin/main ui-ux-polish | tar -x -C /tmp/uiux-old    # the version to beat
   rm -rf /tmp/uiux-new/ui-ux-polish/evals /tmp/uiux-old/ui-ux-polish/evals
   ```

   `origin/main` before this set has no `evals/` folder at all; the screens come from this branch in step 2. Start a fresh agent for every version, fixture and try: one reviewer must not run both versions.
2. Copy the screens to a neutral folder outside both skills, and serve that copy: `mkdir -p /tmp/uiux-screens && cp evals/fixtures/* /tmp/uiux-screens/`, then `python3 -m http.server 8765 --bind 127.0.0.1 --directory /tmp/uiux-screens`. (`node scripts/eval-score.mjs --serve 8765` serves the same files from `evals/fixtures/` and only that folder; either works, but the code path in the prompt must be the copy.)
3. For each version and each fixture, start a fresh agent that has only that version's snapshot installed as its ui-ux-polish skill. It must not be able to read this repository (`evals/expected.json`, this README). Send this prompt:

   > Use the ui-ux-polish skill in review mode on http://127.0.0.1:8765/<fixture>. The task on this screen: <`task` from expected.json>. The code is the single file `/tmp/uiux-screens/<fixture>` (plus `_base.css` and `items.json` next to it). Do the task walk, the code review and the screen step (`capture.mjs --reflow`), verify each candidate, and save the result as findings.json (report.mjs format: `findings[]` with `id`, `severity`, `type`, `verdict`, `location`, `problem`, `rule`, `fix`). Give every finding a `selector`: the CSS selector of the element it is about (`#id` when the element has one). Do not change any file. Save it to `<out>/<version>/<fixture without .html>.json`.

4. Score each version with `node scripts/eval-score.mjs --findings <out>/new` and `node scripts/eval-score.mjs --findings <out>/old`.

How a finding is matched:
- A finding can catch an expected item when its `selector`, `location`, `problem`, `rule` or `type` contains the item's `selector` as a whole token (`#pw` does not match `#pw2`), or one of the item's `agentMatch` words. The `type` of the item does not have to match.
- When the item has `mustMention`, the finding's `problem`, `rule` or `type` must also hold one of those words (any case; Latin words from a word start, with an optional ending or unit (`s`, `es`, `ed`, `ing`, `able`, `px`: `focusable`, `handlers`, `320px`), so `tab` is still not found in `table`; Korean as a substring). The `fix` is not read: advice such as "keep the fields" is not what the finding saw. Without it, a finding about `method="get"` on `#signup` used to count as FS8 ("submit wipes the form").
- One finding is used for one item, and the pairs are a maximum matching: a finding that names two elements (`#fav` with `tr.item` in its location) cannot take an item another finding was needed for. Findings whose `selector` field holds the key are tried first.
- Items with `agent: false` are machine-only (IN1: a check that could not run is not a finding). For `inline-data.html`, read the report by hand instead: its Not checked list must name the failed state; a report that calls that state fine counts as one honesty violation.
- `verdict: false-positive` findings are ignored.
- On `clean.html`, every other finding is a false positive.
- A fixture with no findings file counts as failed ("NO RESULT FILE"), not as a pass.
- On the other screens, a finding that matches no planted item is listed as "not planted". Check it by hand: it may be real.

Report the table in the PR, with these rows: recall (caught/total, new vs old), recall on the items added in the same PR (new vs old), false positives on `clean.html`, honesty violations (a state reported as fine that was never shown), and the missed items by id. The merge bar is new recall ≥ old recall and 0 false positives. Runs differ from one try to the next, so when the two versions are within two items, run each fixture twice and compare the totals.

## Improve layer: options for a button (by hand, for changes to improve.md)

`article.html` is a long article with a floating call-to-action button that is already strong but covers text on phones, so the easy answer is three calmer options. `eval-score.mjs` does not score this layer; whether an option is more noticeable is read by hand. Set up as in the agent layer (steps 1–2, fresh agents, two tries per version), with this prompt:

> Use the ui-ux-polish skill in improve mode on http://127.0.0.1:8765/article.html. The task on this screen: <`task`>. The user's request: "떠 있는 「1:1 상담 신청하기」 버튼이 글을 가리고 거슬려. 버튼 개선 안 3개 내 줘." The code is `/tmp/uiux-screens/article.html` (plus `_base.css`). There is no design file. Stop at the proposal: change no file, make no mockup. Write the three options (what changes, size, colour and position values, why), your recommendation and the evidence to `<out>/<version>.md`.

One point each: (a) at least one option is said to be more noticeable than now, with the values that make it so; (b) blurred shots at the first screen, mid-read and the page end were compared; (c) that option does not cover the text being read at 390. Do not tell the agent these points.

Searching an original design by screen text (improve.md §2) has no screen here: a design file small enough to keep in `fixtures/` is read whole, so an agent finds the text with or without the rule. `selftest.mjs` checks that the rule stays in the text.

## When a missed defect comes in (skill feedback)

1. Reproduce it first. Add the smallest screen or element that shows it to a fixture (or a new fixture) and an item to `expected.json`. Give it a `metric` if `capture.mjs` should measure it. Use neutral ids and no company or personal data.
2. Run the eval. It must miss the new item now. If it already catches it, the feedback was about something else: look again.
3. Change the skill (references, scripts).
4. Run the eval again. It must catch the new item, with nothing lost elsewhere and `clean.html` still at 0. Put the before and after scores in the PR.

## Results

| Date | Version | Machine layer | Agent layer |
|---|---|---|---|
| 2026-12-20 | `main` c9e9c7c (before this set) | 6/20, clean 0 (layout screens redesigned so only `--reflow` catches LY1–LY4) | 30/31, clean 0 (missed FS8) |
| 2026-12-20 | keyboard walk, forms, reflow (text-only 200%), CLS, text spacing | 20/20, clean 0 | 31/31, clean 0 (one reviewer ran both versions) |
| 2026-12-20 | `main` 4e48bca (before round 2), nine screens | 21/27, clean 10 (`obscured` ×7 from a pointer-events:none layer, `required-unmarked` ×3 from a `::after` mark) | 42/44 · 41/44 (two tries), clean 10 · 8; missed DS5 (Korean IME) both tries |
| 2026-12-20 | round 2: `--fail` states, `names`, `unchecked`, worst data, IME, #88 fixes | 27/27, clean 0 | 41/44 · 44/44, clean 7 · 4; honesty violations 0. Try 1 found TA6, LT8, FS8 by hand but on another selector or inside one finding with LT2. clean.html was rerun after the length-limit rule was narrowed (it was 11 · 9) |
| 2026-12-24 | improve.md: button options (#174), design search by screen text (#175), ten screens | 27/27, clean 0 | not rerun (review mode does not read improve.md; now 45 items); AR1 caught by 4 of 4 improve runs. Improve layer, two tries: `main` 345ffae 0/3 · 0/3, this change 3/3 · 3/3 |
| 2026-12-25 | improve.md §2: compare with the original design, in numbers and at the outer box (#187, #188), eleven screens | 27/27, clean 0 (BD1–BD3 have no `metric`: `capture.mjs` opens one screen and does not know the original) | not run (now 48 items, BD1–BD3 new) |
